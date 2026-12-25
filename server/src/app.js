import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { commitmentOf, commitsTo, NAME_RE, POOL_ERRORS, proofPrefix, proofScore } from '../../shared/pool-proof.mjs';
import { checkName, createHiddenNames, foldName, loadNameLists, prepareNameLists } from './names.js';
import { isRound } from './bitcoinTip.js';
import { blockHash, HEADER_HEX_LENGTH, MAX_BRANCH_LENGTH, MAX_COINBASE_HEX_LENGTH, sha256d } from './blockProof.js';

// The fixed genesis block of proofofwork.fyi (shared/genesis.json, written by
// shared/mine-genesis.mjs). Every proof names its hash: the work was done for this chain.
// The image places shared/ beside the server's directory, as in the repository.
export const GENESIS = JSON.parse(readFileSync(new URL('../../shared/genesis.json', import.meta.url), 'utf8'));

export const PROOF_ZEROS = 1;
export const MIN_SHARE_ZEROS = 1;
export const MAX_SHARE_ZEROS = 8;
export const MAX_BODY_BYTES = 2048;
export const LEADERBOARD_SIZE = 20;
// The most rounds a miner profile lists.
export const MINER_ROUNDS = 200;
export const HISTORY_ROUNDS = 20;
// Keeps the database well inside its filesystem, whatever a script sends (ADR 0003).
export const MAX_BLOCKS = 20_000;
// `miner` leaves room for a class behind one address. The leaderboard has no limit: it is
// answered from memory until a row changes.
export const RATE_LIMITS = Object.freeze({ challenge: 30, share: 120, history: 30, miner: 60 });
const RATE_WINDOW_MS = 60 * 1000;
const HEX_RE = /^[0-9a-f]+$/;
const HASH_RE = /^[0-9a-f]{64}$/;

// Bound log cardinality even for unknown paths, extensions and arbitrary methods.
const API_PATHS = new Set(['/api/health', '/api/challenge', '/api/shares', '/api/leaderboard', '/api/rounds', '/api/miner']);
const LOG_METHODS = new Set(['GET', 'POST', 'OPTIONS', 'HEAD']);

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.map': 'application/json; charset=utf-8',
};

export function sha256hex(input) {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

export function leadingHexZeros(hex) {
  let count = 0;
  while (count < hex.length && hex[count] === '0') count += 1;
  return count;
}

// An answer's `code` (POOL_ERRORS) lets a client decide without reading the `error` text.
class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    if (code) this.code = code;
  }
}

function createRateLimiter(now) {
  const buckets = new Map();
  let lastSweep = now();

  function sweep(t) {
    if (t - lastSweep < RATE_WINDOW_MS) return;
    lastSweep = t;
    for (const [key, entry] of buckets) {
      if (t - entry.last >= RATE_WINDOW_MS) buckets.delete(key);
    }
  }

  return function take(kind, clientKey) {
    const t = now();
    sweep(t);
    const capacity = RATE_LIMITS[kind];
    const key = `${kind}\u0000${clientKey}`;
    let entry = buckets.get(key);
    if (!entry) {
      entry = { tokens: capacity, last: t };
      buckets.set(key, entry);
    } else {
      const elapsed = Math.max(0, t - entry.last);
      entry.tokens = Math.min(capacity, entry.tokens + (elapsed * capacity) / RATE_WINDOW_MS);
      entry.last = t;
    }
    if (entry.tokens < 1) return false;
    entry.tokens -= 1;
    return true;
  };
}

function clientKeyOf(req) {
  const header = req.headers['cf-connecting-ip'];
  if (typeof header === 'string' && header.length > 0) return header;
  return req.socket?.remoteAddress ?? 'unknown';
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > limit) {
      reject(new HttpError(413, 'body too large'));
      return;
    }
    const chunks = [];
    let size = 0;
    let done = false;
    req.on('data', (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > limit) {
        done = true;
        reject(new HttpError(413, 'body too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', (err) => {
      if (done) return;
      done = true;
      reject(err);
    });
  });
}

function parseShare(raw) {
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'invalid JSON');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'invalid body');
  const { name, round, header, coinbase, branch } = body;
  if (typeof name !== 'string' || !NAME_RE.test(name)) throw new HttpError(400, 'invalid name', POOL_ERRORS.invalidName);
  if (!round || typeof round !== 'object' || Array.isArray(round)) throw new HttpError(400, 'invalid round');
  const { height, hash } = round;
  if (!isRound({ height, hash })) throw new HttpError(400, 'invalid round');
  if (typeof header !== 'string' || header.length !== HEADER_HEX_LENGTH || !HEX_RE.test(header)) throw new HttpError(400, 'invalid header');
  if (typeof coinbase !== 'string' || coinbase.length > MAX_COINBASE_HEX_LENGTH || coinbase.length % 2 !== 0 || !HEX_RE.test(coinbase)) {
    throw new HttpError(400, 'invalid coinbase');
  }
  if (!Array.isArray(branch) || branch.length > MAX_BRANCH_LENGTH || !branch.every((node) => typeof node === 'string' && HASH_RE.test(node))) {
    throw new HttpError(400, 'invalid branch');
  }
  return { name, round: { height, hash }, proof: { header, coinbase, branch } };
}

export function createApp({
  db,
  // The Bitcoin rounds: { round() → newest {height, hash} | null, windowStart() → oldest accepted
  // height | null, windowHashes() → hashes by height, accepts({height, hash}) → boolean } (bitcoinTip.js).
  tip,
  now = Date.now,
  allowedOrigins = ['https://proofofwork.fyi'],
  staticDir,
  log,
  shareZeros = PROOF_ZEROS,
  maxBlocks = MAX_BLOCKS,
  genesisHash = GENESIS.hash,
  // Folded blocked/reserved/allowed name lists; defaults to the term files in server/data/.
  nameLists,
  // The git tree ids of the running src/ and of the shared/ it imports (gitTreeId in
  // sourceTree.js), reported by /api/health.
  source,
  shared,
} = {}) {
  if (!db) throw new Error('createApp: db is required');
  if (!tip || ['round', 'accepts', 'windowStart', 'windowHashes'].some(method => typeof tip[method] !== 'function')) {
    throw new Error('createApp: tip is required');
  }
  if (typeof genesisHash !== 'string' || !/^[0-9a-f]{64}$/.test(genesisHash)) throw new Error('createApp: genesisHash is required');
  if (!Number.isInteger(shareZeros) || shareZeros < MIN_SHARE_ZEROS || shareZeros > MAX_SHARE_ZEROS) {
    throw new Error(`createApp: shareZeros must be an integer from ${MIN_SHARE_ZEROS} to ${MAX_SHARE_ZEROS}`);
  }
  const origins = new Set(allowedOrigins);
  const takeToken = createRateLimiter(now);
  const staticRoot = staticDir ? path.resolve(staticDir) : null;
  const names = nameLists ? prepareNameLists(nameLists) : loadNameLists();

  // The best block of each name per round, with the number of blocks sent: every block
  // counts, and a miner left running adds nothing but a counter. The earlier `shares` and `proofs` tables stay
  // untouched in old databases; nothing reads them any more.
  db.exec(`
    CREATE TABLE IF NOT EXISTS blocks (
      genesis_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      round_height INTEGER NOT NULL,
      round_hash TEXT NOT NULL,
      header TEXT NOT NULL,
      coinbase TEXT NOT NULL,
      branch TEXT NOT NULL,
      hash TEXT NOT NULL,
      zeros INTEGER NOT NULL,
      proofs INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      UNIQUE (genesis_hash, name, round_height, round_hash)
    );
    CREATE INDEX IF NOT EXISTS blocks_window ON blocks (genesis_hash, round_height);
  `);
  // Synchronous only: keep a multi-query read on one snapshot, or commit a new row and
  // its eviction together. SQLite may already have rolled back after an I/O error.
  function transaction(run) {
    db.exec('BEGIN');
    try {
      const result = run();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
  }

  const hiddenNames = createHiddenNames(db);
  // Lets the leaderboard compare stored names with hidden_names.folded in SQL.
  db.function('fold_name', { deterministic: true }, (name) => foldName(name));
  // Keeps the rows of `blocks` whose name is not hidden; every public read uses it.
  const NOT_HIDDEN = 'NOT EXISTS (SELECT 1 FROM hidden_names h WHERE h.folded = fold_name(blocks.name))';
  const selectBlock = db.prepare(
    'SELECT hash FROM blocks WHERE genesis_hash = ? AND name = ? AND round_height = ? AND round_hash = ?',
  );
  const insertBlock = db.prepare(
    `INSERT INTO blocks (genesis_hash, name, round_height, round_hash, header, coinbase, branch, hash, zeros, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const replaceBest = db.prepare(
    `UPDATE blocks SET header = ?, coinbase = ?, branch = ?, hash = ?, zeros = ?, created_at = ?, proofs = proofs + 1
     WHERE genesis_hash = ? AND name = ? AND round_height = ? AND round_hash = ?`,
  );
  const countBlock = db.prepare(
    'UPDATE blocks SET proofs = proofs + 1 WHERE genesis_hash = ? AND name = ? AND round_height = ? AND round_hash = ?',
  );
  const countBlocks = db.prepare('SELECT COUNT(*) AS total, COALESCE(SUM(round_height < ?), 0) AS finished FROM blocks');
  const dropWorst = db.prepare(`
    DELETE FROM blocks WHERE rowid = (
      SELECT rowid FROM blocks WHERE (round_height < ?1) = ?2 ORDER BY hash DESC, created_at DESC LIMIT 1
    )
  `);
  // A board keeps its best: past the limit the worst hash goes. Half the room belongs to
  // finished rounds and half to the window, so neither list can push the other out: a
  // flood of new blocks cannot reach the all-time leaders, nor old ones the last day's.
  function trimBlocks() {
    const from = tip.windowStart();
    const { total, finished } = countBlocks.get(from);
    if (total > maxBlocks) dropWorst.run(from, finished > maxBlocks / 2 ? 1 : 0);
  }
  // Best block per name: the smallest hash, which means the most leading zeros and,
  // among equal zeros, the higher difficulty. Fixed-length lowercase hex sorts by value.
  // A reorganisation can replace a round at the same height. Match the tracker's exact
  // window in both rankings and totals; NULL includes every retained round.
  const IN_SCOPE = `(?2 IS NULL OR (round_height, round_hash) IN (
    SELECT CAST(key AS INTEGER), value FROM json_each(?2)
  ))`;
  // Rank only the keys and counters. Visibility is per name, so check it once
  // per winner before the cut and fetch proof bytes only for the displayed rows.
  const selectBest = db.prepare(`
    WITH ranked AS (
      SELECT rowid AS id, name, hash, created_at,
        ROW_NUMBER() OVER by_name AS rn, SUM(proofs) OVER by_name AS total
      FROM blocks WHERE genesis_hash = ?1 AND ${IN_SCOPE}
      WINDOW by_name AS (PARTITION BY name ORDER BY hash, created_at
        ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)
    ), leaders AS (
      SELECT id, total FROM ranked AS blocks
      WHERE rn = 1 AND ${NOT_HIDDEN}
      ORDER BY hash, created_at, name LIMIT ${LEADERBOARD_SIZE}
    )
    SELECT name, round_height, round_hash, header, coinbase, branch, hash, zeros, total, created_at
    FROM leaders JOIN blocks ON blocks.rowid = leaders.id
    ORDER BY hash, created_at, name
  `);
  // Each visible name with a better block is ahead exactly once, regardless of
  // its number of rounds. No personal best in scope means no place.
  const selectRank = db.prepare(`
    WITH mine AS (
      SELECT hash, created_at, name FROM blocks
      WHERE genesis_hash = ?1 AND name = ?3 AND ${IN_SCOPE}
      ORDER BY hash, created_at LIMIT 1
    ),
    ahead AS (
      SELECT DISTINCT name FROM blocks
      WHERE genesis_hash = ?1 AND ${IN_SCOPE}
        AND (hash, created_at, name) < (SELECT hash, created_at, name FROM mine)
    )
    SELECT 1 + (SELECT COUNT(*) FROM ahead AS blocks WHERE ${NOT_HIDDEN}) AS place FROM mine
  `);
  // Look up this name first. Count only visible peers in each displayed round,
  // including the miner itself, in the same order as the finished-round history.
  const selectMinerBlocks = db.prepare(`
    SELECT mine.*, (
      SELECT COUNT(*) FROM blocks
      WHERE genesis_hash = ?1 AND round_height = mine.round_height AND round_hash = mine.round_hash
        AND (hash, created_at, name) <= (mine.hash, mine.created_at, mine.name)
        AND ${NOT_HIDDEN}
    ) AS place
    FROM blocks mine WHERE mine.genesis_hash = ?1 AND mine.name = ?2
    ORDER BY mine.round_height DESC, mine.round_hash ASC
    LIMIT ${MINER_ROUNDS}
  `);
  const selectSummary = db.prepare(`
    SELECT MIN(hash) AS best, SUM(proofs) AS proofs, COUNT(*) AS rounds
    FROM blocks WHERE genesis_hash = ?1 AND name = ?3 AND ${IN_SCOPE}
  `);
  // Walk the height index newest first. A height can have several round
  // hashes after a reorg, so the final cut still has to be by round.
  const selectHistory = db.prepare(`
    WITH heights AS (
      SELECT DISTINCT round_height FROM blocks
      WHERE genesis_hash = ?1 AND round_height < ?2 AND ${NOT_HIDDEN}
      ORDER BY round_height DESC LIMIT ?3
    ), finished AS (
      SELECT round_height, round_hash, name, hash, zeros,
        ROW_NUMBER() OVER by_round AS place, SUM(proofs) OVER by_round AS total,
        COUNT(*) OVER by_round AS miners
      FROM blocks WHERE genesis_hash = ?1 AND round_height IN (SELECT round_height FROM heights)
        AND ${NOT_HIDDEN}
      WINDOW by_round AS (PARTITION BY round_height, round_hash ORDER BY hash, created_at, name
        ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)
    ) SELECT * FROM finished WHERE place = 1 ORDER BY round_height DESC, round_hash ASC LIMIT ?3
  `);
  const summarize = (name, scope) => {
    const row = selectSummary.get(genesisHash, scope, name);
    return { bestHash: row.best, bestZeros: row.best ? leadingHexZeros(row.best) : null,
      proofs: row.proofs ?? 0, rounds: row.rounds };
  };

  const leaderboardRows = (scope) => selectBest.all(genesisHash, scope).map((row) => ({
    name: row.name,
    round: { height: row.round_height, hash: row.round_hash },
    header: row.header,
    coinbase: row.coinbase,
    branch: JSON.parse(row.branch),
    bestHash: row.hash,
    bestZeros: row.zeros,
    difficulty: proofScore(row.hash),
    proofs: row.total,
    foundAt: row.created_at,
  }));

  function send(res, status, payload, headers = {}) {
    const body = payload === undefined ? '' : JSON.stringify(payload);
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...headers,
    });
    res.end(body);
  }

  function applyCors(req, res) {
    const origin = req.headers.origin;
    res.setHeader('vary', 'Origin');
    if (typeof origin === 'string' && origins.has(origin)) {
      res.setHeader('access-control-allow-origin', origin);
      return true;
    }
    return false;
  }

  function checkPoolName(name) {
    const verdict = checkName(name, names);
    if (!verdict.ok && verdict.reason === 'format') throw new HttpError(400, 'invalid name', POOL_ERRORS.invalidName);
    if (!verdict.ok || hiddenNames.isHidden(name)) throw new HttpError(400, 'name unavailable', POOL_ERRORS.nameUnavailable);
  }

  function handleChallenge(url, req, res) {
    if (!takeToken('challenge', clientKeyOf(req))) throw new HttpError(429, 'rate limited');
    const name = url.searchParams.get('name');
    checkPoolName(name);
    const round = tip.round();
    if (!round) throw new HttpError(503, 'round unavailable');
    send(res, 200, { name, round, windowStart: tip.windowStart(), prefix: proofPrefix(genesisHash, round, name),
      minZeros: shareZeros, genesisHash });
  }

  async function handleShare(req, res) {
    if (!takeToken('share', clientKeyOf(req))) throw new HttpError(429, 'rate limited');
    const raw = await readBody(req, MAX_BODY_BYTES);
    const { name, round, proof } = parseShare(raw);
    // Without a signed challenge the name is checked again here, so a hidden or blocked
    // name earns nothing.
    checkPoolName(name);
    if (!tip.accepts(round)) throw new HttpError(410, 'round over');

    // Re-verify the work: never trust a client-supplied hash.
    if (!commitsTo(sha256d, proof, commitmentOf(sha256hex, genesisHash, round, name))) throw new HttpError(422, 'block names another miner or round');
    const hash = blockHash(proof.header);
    const zeros = leadingHexZeros(hash);
    if (zeros < shareZeros) throw new HttpError(422, 'hash misses target');

    const place = [genesisHash, name, round.height, round.hash];
    const stored = selectBlock.get(...place);
    const fields = [proof.header, proof.coinbase, JSON.stringify(proof.branch), hash, zeros, now()];
    if (stored?.hash === hash) throw new HttpError(409, 'duplicate proof');
    if (!stored) {
      transaction(() => {
        insertBlock.run(...place, ...fields);
        trimBlocks();
      });
    } else if (hash < stored.hash) replaceBest.run(...fields, ...place);
    else countBlock.run(...place);
    send(res, 200, { accepted: true, hash, zeros, difficulty: proofScore(hash), round });
  }

  // Ranking a full table takes over 100 ms and blocks every other request, so the answer is
  // kept until the round or a row changes. total_changes() counts this connection's writes,
  // data_version those of others (admin.js hides names from its own process).
  const selectOwnWrites = db.prepare('SELECT total_changes() AS n');
  const selectOtherWrites = db.prepare('PRAGMA data_version');
  let board = { key: null, answer: null };
  function handleLeaderboard(res) {
    const round = tip.round();
    const from = tip.windowStart();
    const key = [round?.height, round?.hash, from, selectOwnWrites.get().n, selectOtherWrites.get().data_version].join(' ');
    if (board.key !== key) {
      const answer = transaction(() => ({
        genesisHash,
        recent: round ? { from, to: round.height, rows: leaderboardRows(JSON.stringify(tip.windowHashes())) } : null,
        allTime: leaderboardRows(null),
      }));
      board = { key, answer };
    }
    send(res, 200, board.answer);
  }

  // One name's rounds with its ranks. A hidden name answers exactly like an unknown one.
  function handleMiner(url, req, res) {
    if (!takeToken('miner', clientKeyOf(req))) throw new HttpError(429, 'rate limited');
    const name = url.searchParams.get('name');
    if (typeof name !== 'string' || !NAME_RE.test(name)) throw new HttpError(400, 'invalid name', POOL_ERRORS.invalidName);
    send(res, 200, transaction(() => minerProfile(name)));
  }

  function minerProfile(name) {
    if (hiddenNames.isHidden(name)) throw new HttpError(404, 'unknown name', POOL_ERRORS.unknownName);
    const rows = selectMinerBlocks.all(genesisHash, name);
    if (rows.length === 0) throw new HttpError(404, 'unknown name', POOL_ERRORS.unknownName);
    const window = tip.round() ? JSON.stringify(tip.windowHashes()) : null;
    const rankIn = (scope) => selectRank.get(genesisHash, scope, name)?.place ?? null;
    return {
      name,
      summary: { allTime: summarize(name, null), window: window === null ? null : summarize(name, window) },
      rank: { window: window === null ? null : rankIn(window), allTime: rankIn(null) },
      blocks: rows.map((row) => ({
        round: { height: row.round_height, hash: row.round_hash },
        header: row.header,
        coinbase: row.coinbase,
        branch: JSON.parse(row.branch),
        bestHash: row.hash,
        bestZeros: row.zeros,
        difficulty: proofScore(row.hash),
        proofs: row.proofs,
        foundAt: row.created_at,
        rank: row.place,
        inWindow: tip.accepts({ height: row.round_height, hash: row.round_hash }),
      })),
    };
  }

  function handleRounds(url, req, res) {
    if (!takeToken('history', clientKeyOf(req))) throw new HttpError(429, 'rate limited');
    const raw = url.searchParams.get('limit');
    if (raw !== null && !/^(?:[1-9]|1[0-9]|20)$/.test(raw)) throw new HttpError(400, 'invalid limit');
    const from = tip.windowStart();
    if (!tip.round() || from === null) throw new HttpError(503, 'round unavailable');
    send(res, 200, { genesisHash, rounds: selectHistory.all(genesisHash, from, Number(raw ?? HISTORY_ROUNDS)).map(row => ({
      round: { height: row.round_height, hash: row.round_hash },
      name: row.name, bestHash: row.hash, bestZeros: row.zeros, proofs: row.total, miners: row.miners,
    })) });
  }

  async function serveStatic(url, req, res) {
    let decoded;
    try {
      decoded = decodeURIComponent(url.pathname);
    } catch {
      return send(res, 400, { error: 'bad path' });
    }
    if (decoded.includes('\0')) return send(res, 400, { error: 'bad path' });
    const rootReal = await realpath(staticRoot);
    const candidate = path.resolve(rootReal, `.${path.sep}${decoded}`);
    const inside = (p) => p === rootReal || p.startsWith(rootReal + path.sep);
    if (!inside(candidate)) return send(res, 404, { error: 'not found' });

    let file = null;
    try {
      const real = await realpath(candidate);
      if (inside(real) && (await stat(real)).isFile()) file = real;
    } catch {
      file = null;
    }
    if (!file) file = path.join(rootReal, 'index.html');

    let data;
    try {
      data = await readFile(file);
    } catch {
      return send(res, 404, { error: 'not found' });
    }
    res.writeHead(200, {
      'content-type': CONTENT_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
      'content-length': data.length,
      'x-content-type-options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  }

  async function route(req, res) {
    // Not `new URL(req.url, base)`: that reads a path starting with // as a host.
    const target = `http://localhost${req.url ?? '/'}`;
    if (!URL.canParse(target)) throw new HttpError(400, 'bad path');
    const url = new URL(target);
    const { pathname } = url;

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      const allowed = applyCors(req, res);
      if (req.method === 'OPTIONS') {
        if (!allowed) return send(res, 403, { error: 'origin not allowed' });
        res.writeHead(204, {
          'access-control-allow-methods': 'GET, POST, OPTIONS',
          'access-control-allow-headers': 'content-type',
          'access-control-max-age': '600',
        });
        return res.end();
      }
      if (pathname === '/api/health') {
        if (req.method !== 'GET') throw new HttpError(405, 'method not allowed');
        return send(res, 200, { ok: true, ...(source ? { source } : {}), ...(shared ? { shared } : {}) });
      }
      if (pathname === '/api/challenge') {
        if (req.method !== 'GET') throw new HttpError(405, 'method not allowed');
        return handleChallenge(url, req, res);
      }
      if (pathname === '/api/shares') {
        if (req.method !== 'POST') throw new HttpError(405, 'method not allowed');
        return handleShare(req, res);
      }
      if (pathname === '/api/leaderboard') {
        if (req.method !== 'GET') throw new HttpError(405, 'method not allowed');
        return handleLeaderboard(res);
      }
      if (pathname === '/api/rounds') {
        if (req.method !== 'GET') throw new HttpError(405, 'method not allowed');
        return handleRounds(url, req, res);
      }
      if (pathname === '/api/miner') {
        if (req.method !== 'GET') throw new HttpError(405, 'method not allowed');
        return handleMiner(url, req, res);
      }
      throw new HttpError(404, 'not found');
    }

    if (staticRoot && (req.method === 'GET' || req.method === 'HEAD')) return serveStatic(url, req, res);
    throw new HttpError(404, 'not found');
  }

  return async function handler(req, res) {
    const started = now();
    try {
      await route(req, res);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500 && log) {
        const category = err?.code === 'ERR_SQLITE_ERROR' ? 'sqlite' : 'internal';
        log(`${new Date(now()).toISOString()} internal error: ${category}`);
      }
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const headers = {};
      if (status === 413) {
        headers.connection = 'close';
        req.resume();
      }
      if (status === 405) headers.allow = req.url?.startsWith('/api/shares') ? 'POST, OPTIONS' : 'GET, OPTIONS';
      send(res, status, status === 500 ? { error: 'internal error' } : { error: err.message, ...(err.code ? { code: err.code } : {}) }, headers);
    } finally {
      if (log) {
        // One line per request: time, method, path (no query string), status, duration. Never the client address.
        const pathOnly = URL.parse(`http://localhost${req.url ?? '/'}`)?.pathname;
        const routeName = API_PATHS.has(pathOnly) ? pathOnly : '/other';
        const method = LOG_METHODS.has(req.method) ? req.method : 'OTHER';
        log(`${new Date(started).toISOString()} ${method} ${routeName} ${res.statusCode} ${now() - started}ms`);
      }
    }
  };
}
