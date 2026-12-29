import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { commitmentOf, commitsTo, NAME_RE, POOL_ERRORS, proofPrefix, proofScore } from '../../shared/pool-proof.mjs';
import { checkName, loadNameLists, prepareNameLists } from './names.js';
import { createLeaderboard, HISTORY_ROUNDS } from './leaderboard.js';
import { isRound } from './bitcoinTip.js';
import { blockHash, HEADER_HEX_LENGTH, leadingHexZeros, MAX_BRANCH_LENGTH, MAX_COINBASE_HEX_LENGTH, sha256d } from './blockProof.js';

/**
 * @import { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http'
 * @import { NameLists } from './names.js'
 * @import { BoardRow, Leaderboard, TickerBoard, TickerRow } from '../../shared/pool-proof.mjs'
 * @typedef {typeof POOL_ERRORS[keyof typeof POOL_ERRORS]} PoolErrorCode
 */

export { leadingHexZeros, HISTORY_ROUNDS };
export { LEADERBOARD_SIZE, MINER_ROUNDS, MAX_BLOCKS, MAX_COUNTED, MAX_DATABASE_BYTES } from './leaderboard.js';

// The fixed genesis block of proofofwork.fyi (shared/genesis.json, written by
// shared/mine-genesis.mjs). Every proof names its hash: the work was done for this chain.
// The image places shared/ beside the server's directory, as in the repository.
/** @type {typeof import('../../shared/genesis.json').default} */
export const GENESIS = JSON.parse(readFileSync(new URL('../../shared/genesis.json', import.meta.url), 'utf8'));

export const PROOF_ZEROS = 1;
export const MIN_SHARE_ZEROS = 1;
export const MAX_SHARE_ZEROS = 8;
export const MAX_BODY_BYTES = 2048;
// Per address and minute, with room for a class behind one school connection: 30 browsers on
// Auto-mine send about 170 blocks a minute, and each asks for a round when it opens and again
// for every new name. The leaderboard has no limit: it is answered from memory until a row changes.
export const RATE_LIMITS = Object.freeze({ challenge: 120, share: 300, history: 30, miner: 60 });
const RATE_WINDOW_MS = 60 * 1000;
const HEX_RE = /^[0-9a-f]+$/;
const HASH_RE = /^[0-9a-f]{64}$/;

// Bound log cardinality even for unknown paths, extensions and arbitrary methods.
const API_PATHS = new Set(['/api/health', '/api/challenge', '/api/shares', '/api/leaderboard', '/api/rounds', '/api/miner']);
const LOG_METHODS = new Set(['GET', 'POST', 'OPTIONS', 'HEAD']);

/** @type {Record<string, string>} */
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

export function sha256hex(/** @type {string} */ input) {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

// An answer's `code` (POOL_ERRORS) lets a client decide without reading the `error` text.
class HttpError extends Error {
  /** @param {number} status @param {string} message @param {PoolErrorCode} [code] */
  constructor(status, message, code) {
    super(message);
    this.status = status;
    if (code) this.code = code;
  }
}

function createRateLimiter(/** @type {() => number} */ now) {
  /** @type {Map<string, { tokens: number, last: number }>} */
  const buckets = new Map();
  let lastSweep = now();

  function sweep(/** @type {number} */ t) {
    if (t - lastSweep < RATE_WINDOW_MS) return;
    lastSweep = t;
    for (const [key, entry] of buckets) {
      if (t - entry.last >= RATE_WINDOW_MS) buckets.delete(key);
    }
  }

  return function take(/** @type {keyof typeof RATE_LIMITS} */ kind, /** @type {string} */ clientKey) {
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

function clientKeyOf(/** @type {IncomingMessage} */ req) {
  const header = req.headers['cf-connecting-ip'];
  if (typeof header === 'string' && header.length > 0) return header;
  return req.socket?.remoteAddress ?? 'unknown';
}

/** @type {(req: IncomingMessage, limit: number) => Promise<string>} */
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > limit) {
      reject(new HttpError(413, 'body too large'));
      return;
    }
    /** @type {Buffer[]} */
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
    // The client hung up in the middle of the body: its request, not an internal error.
    req.on('error', () => {
      if (done) return;
      done = true;
      reject(new HttpError(400, 'body incomplete'));
    });
  });
}

function parseShare(/** @type {string} */ raw) {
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

// Project the cached standings without changing them. Only the full board needs proof data.
/** @param {BoardRow} row @returns {TickerRow} */
function tickerRow({ name, bestHash, bestZeros, difficulty, proofs, foundAt, rank }) {
  return { name, bestHash, bestZeros, difficulty, proofs, foundAt, rank };
}

/** @param {Leaderboard} board @returns {TickerBoard} */
function forTicker({ recent, allTime }) {
  return {
    recent: recent && { from: recent.from, to: recent.to, rows: recent.rows.slice(0, 1).map(tickerRow) },
    allTime: allTime.map(tickerRow),
  };
}

/**
 * @typedef {object} AppOptions
 * @property {import('node:sqlite').DatabaseSync} db
 * @property {Pick<ReturnType<typeof import('./bitcoinTip.js').createTipTracker>, 'round' | 'accepts' | 'windowStart' | 'windowHashes'>} tip
 * @property {() => number} [now]
 * @property {string[]} [allowedOrigins]
 * @property {string} [staticDir]
 * @property {(line: string) => void} [log]
 * @property {number} [shareZeros]
 * @property {number} [maxBlocks]
 * @property {string} [genesisHash]
 * @property {NameLists} [nameLists]
 * @property {string} [source]
 * @property {string} [shared]
 */

/** @param {AppOptions} options */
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
  maxBlocks,
  genesisHash = GENESIS.hash,
  // Folded blocked/reserved/allowed name lists; defaults to the term files in server/data/.
  nameLists,
  // The git tree ids of the running src/ and of the shared/ it imports (gitTreeId in
  // sourceTree.js), reported by /api/health.
  source,
  shared,
} = /** @type {AppOptions} */ ({})) {
  if (!db) throw new Error('createApp: db is required');
  if (!tip || /** @type {const} */ (['round', 'accepts', 'windowStart', 'windowHashes']).some(method => typeof tip[method] !== 'function')) {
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
  const leaderboard = createLeaderboard({ db, tip, genesisHash, maxBlocks, now });

  /** @type {(res: ServerResponse, status: number, payload: object, headers?: OutgoingHttpHeaders) => void} */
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

  function applyCors(/** @type {IncomingMessage} */ req, /** @type {ServerResponse} */ res) {
    const origin = req.headers.origin;
    res.setHeader('vary', 'Origin');
    if (typeof origin === 'string' && origins.has(origin)) {
      res.setHeader('access-control-allow-origin', origin);
      return true;
    }
    return false;
  }

  /** @param {string | null} name  @returns {asserts name is string} */
  function checkPoolName(name) {
    const verdict = checkName(name, names);
    if (!verdict.ok && verdict.reason === 'format') throw new HttpError(400, 'invalid name', POOL_ERRORS.invalidName);
    if (!verdict.ok || leaderboard.isHidden(/** @type {string} no name has the wrong format */ (name))) throw new HttpError(400, 'name unavailable', POOL_ERRORS.nameUnavailable);
  }

  function handleChallenge(/** @type {URL} */ url, /** @type {IncomingMessage} */ req, /** @type {ServerResponse} */ res) {
    if (!takeToken('challenge', clientKeyOf(req))) throw new HttpError(429, 'rate limited');
    const name = url.searchParams.get('name');
    checkPoolName(name);
    const round = tip.round();
    if (!round) throw new HttpError(503, 'round unavailable');
    send(res, 200, { name, round, windowStart: tip.windowStart(), prefix: proofPrefix(genesisHash, round, name),
      minZeros: shareZeros, genesisHash });
  }

  async function handleShare(/** @type {IncomingMessage} */ req, /** @type {ServerResponse} */ res) {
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

    const recorded = leaderboard.recordVerifiedBlock({ name, round, proof, hash, zeros });
    if (!recorded) throw new HttpError(409, 'duplicate proof');
    send(res, 200, { accepted: true, hash, zeros, difficulty: proofScore(hash), round });
  }

  // One name's rounds with its ranks. A hidden name answers exactly like an unknown one.
  function handleMiner(/** @type {URL} */ url, /** @type {IncomingMessage} */ req, /** @type {ServerResponse} */ res) {
    if (!takeToken('miner', clientKeyOf(req))) throw new HttpError(429, 'rate limited');
    const name = url.searchParams.get('name');
    if (typeof name !== 'string' || !NAME_RE.test(name)) throw new HttpError(400, 'invalid name', POOL_ERRORS.invalidName);
    const profile = leaderboard.minerProfile(name);
    if (!profile) throw new HttpError(404, 'unknown name', POOL_ERRORS.unknownName);
    send(res, 200, profile);
  }

  function handleRounds(/** @type {URL} */ url, /** @type {IncomingMessage} */ req, /** @type {ServerResponse} */ res) {
    if (!takeToken('history', clientKeyOf(req))) throw new HttpError(429, 'rate limited');
    const raw = url.searchParams.get('limit');
    if (raw !== null && (!/^[1-9][0-9]*$/.test(raw) || Number(raw) > HISTORY_ROUNDS)) throw new HttpError(400, 'invalid limit');
    const history = leaderboard.finishedRounds(raw === null ? undefined : Number(raw));
    if (!history) throw new HttpError(503, 'round unavailable');
    send(res, 200, history);
  }

  async function serveStatic(/** @type {string} */ staticRoot, /** @type {URL} */ url, /** @type {IncomingMessage} */ req, /** @type {ServerResponse} */ res) {
    let decoded;
    try {
      decoded = decodeURIComponent(url.pathname);
    } catch {
      return send(res, 400, { error: 'bad path' });
    }
    if (decoded.includes('\0')) return send(res, 400, { error: 'bad path' });
    const rootReal = await realpath(staticRoot);
    const candidate = path.resolve(rootReal, `.${path.sep}${decoded}`);
    const inside = (/** @type {string} */ p) => p === rootReal || p.startsWith(rootReal + path.sep);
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

  async function route(/** @type {IncomingMessage} */ req, /** @type {ServerResponse} */ res) {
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
        const board = leaderboard.standings();
        return send(res, 200, url.searchParams.get('view') === 'ticker' ? forTicker(board) : board);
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

    if (staticRoot && (req.method === 'GET' || req.method === 'HEAD')) return serveStatic(staticRoot, url, req, res);
    throw new HttpError(404, 'not found');
  }

  return async function handler(/** @type {IncomingMessage} */ req, /** @type {ServerResponse} */ res) {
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
      /** @type {OutgoingHttpHeaders} */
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
        const routeName = API_PATHS.has(pathOnly ?? '') ? pathOnly : '/other';
        const method = LOG_METHODS.has(req.method ?? '') ? req.method : 'OTHER';
        log(`${new Date(started).toISOString()} ${method} ${routeName} ${res.statusCode} ${now() - started}ms`);
      }
    }
  };
}
