import { proofScore } from '../../shared/pool-proof.mjs';
import { leadingHexZeros } from './blockProof.js';
import { createHiddenNames, foldName } from './names.js';

export const LEADERBOARD_SIZE = 20;
// The most rounds a miner profile lists.
export const MINER_ROUNDS = 200;
export const HISTORY_ROUNDS = 20;
// Two limits keep the database well inside its filesystem, whatever a script sends (ADR 0003):
// that many rows of the usual size fit into the bytes; rows of the largest size the server
// accepts would need more than the disk has, so for them the bytes end first.
export const MAX_BLOCKS = 20_000;
export const MAX_DATABASE_BYTES = 36 * 2 ** 20;
/** How many counted blocks are remembered, so that a repeat of any of them counts once (ADR 0003). */
export const MAX_COUNTED = 20_000;

/**
 * @import { Round, BlockProof, Leaderboard, MinerAnswer, FinishedRound } from '../../shared/pool-proof.mjs'
 * @typedef {any} Row  A row of SQLite: its columns are those of the statement that reads it.
 */

// The board counts all of a miner's proofs in scope, the profile only those in this round.
function bestBlock(/** @type {Row} */ row, /** @type {number} */ proofs) {
  return {
    round: { height: row.round_height, hash: row.round_hash },
    header: row.header,
    coinbase: row.coinbase,
    branch: JSON.parse(row.branch),
    bestHash: row.hash,
    bestZeros: row.zeros,
    difficulty: proofScore(row.hash),
    proofs,
    foundAt: row.created_at,
  };
}

// One leaderboard per chain and connection. The caller owns the database and tip tracker.
// All operations are synchronous so a read can use one snapshot throughout.
/**
 * @param {{ db: import('node:sqlite').DatabaseSync, genesisHash: string, maxBlocks?: number, maxBytes?: number, now?: () => number,
 *   tip: Pick<import('./bitcoinTip.js').Tip, 'round' | 'accepts' | 'windowStart' | 'windowHashes'> }} options
 */
export function createLeaderboard({ db, tip, genesisHash, maxBlocks = MAX_BLOCKS, maxBytes = MAX_DATABASE_BYTES, now = Date.now }) {
  // Keep the best block and a count per name and round. The earlier shares and
  // proofs tables stay untouched in old databases.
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
    CREATE INDEX IF NOT EXISTS blocks_rank ON blocks (hash, created_at, name, genesis_hash, round_height, round_hash);
    CREATE TABLE IF NOT EXISTS counted (
      id INTEGER PRIMARY KEY,
      hash TEXT NOT NULL UNIQUE
    );
  `);

  // Synchronous only: keep a multi-query read on one snapshot, or commit a new row and
  // its eviction together. SQLite may already have rolled back after an I/O error.
  /** @type {<T>(run: () => T) => T} */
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
  // Free pages are used again before the file grows.
  const selectUsedBytes = db.prepare(`
    SELECT (page_count - freelist_count) * page_size AS n FROM pragma_page_count, pragma_freelist_count, pragma_page_size
  `);
  // A board keeps its best: past a limit the worst hash goes. Half the room belongs to
  // finished rounds and half to the window, so neither list can push the other out: a
  // flood of new blocks cannot reach the all-time leaders, nor old ones the last day's.
  /** @returns {number} how many blocks of finished rounds went */
  function trimBlocks() {
    const from = tip.windowStart();
    let { total, finished } = /** @type {Row} */ (countBlocks.get(from));
    const before = finished;
    while (total > maxBlocks || /** @type {Row} */ (selectUsedBytes.get()).n > maxBytes) {
      const isFinished = finished > Math.min(total, maxBlocks) / 2 ? 1 : 0;
      if (dropWorst.run(from, isFinished).changes === 0) break;
      total -= 1;
      finished -= isFinished;
    }
    return before - finished;
  }

  // total_changes() counts this connection's writes, data_version those of others (admin.js
  // hides names from its own process).
  const selectOwnWrites = db.prepare('SELECT total_changes() AS n');
  const selectOtherWrites = db.prepare('PRAGMA data_version');
  const ownWrites = () => /** @type {number} */ (selectOwnWrites.get()?.n);
  const otherWrites = () => /** @type {number} */ (selectOtherWrites.get()?.data_version);
  // Own writes that left every finished round as it was: nearly all of them.
  let windowWrites = 0;

  // A visitor whose answer got lost sends the block again. Only the best block of a round
  // keeps its row, so the hashes of the last counted blocks are remembered beside it. The
  // oldest go first; ids only grow, so the newest id tells which ones.
  const rememberCounted = db.prepare('INSERT INTO counted (hash) VALUES (?) ON CONFLICT DO NOTHING');
  const forgetOldest = db.prepare(`DELETE FROM counted WHERE id <= (SELECT MAX(id) FROM counted) - ${MAX_COUNTED}`);

  // The caller has already checked the name, round and proof. False for a block that
  // counted before. The kept best is asked too: it may be older than what is remembered.
  /** @param {{ name: string, round: Round, proof: BlockProof, hash: string, zeros: number }} block */
  function recordVerifiedBlock({ name, round, proof, hash, zeros }) {
    const place = [genesisHash, name, round.height, round.hash];
    const stored = /** @type {Row | undefined} */ (selectBlock.get(...place));
    const fields = [proof.header, proof.coinbase, JSON.stringify(proof.branch), hash, zeros, now()];
    if (stored?.hash === hash) return false;
    return transaction(() => {
      const writesBefore = ownWrites();
      let isWindowOnly = round.height >= (tip.windowStart() ?? Infinity);
      if (rememberCounted.run(hash).changes === 0) return false;
      forgetOldest.run();
      if (stored && hash >= stored.hash) countBlock.run(...place);
      else {
        // A better block can be larger than the one it replaces, so both make room.
        if (stored) replaceBest.run(...fields, ...place);
        else insertBlock.run(...place, ...fields);
        if (trimBlocks() > 0) isWindowOnly = false;
      }
      if (isWindowOnly) windowWrites += ownWrites() - writesBefore;
      return true;
    });
  }

  // Best block per name: the smallest hash, which means the most leading zeros and,
  // among equal zeros, the higher difficulty. Fixed-length lowercase hex sorts by value.
  // A reorganisation can replace a round at the same height. Match the tracker's exact
  // window in both rankings and totals; NULL includes every retained round.
  const IN_SCOPE = `(?2 IS NULL OR (round_height, round_hash) IN (
    SELECT CAST(key AS INTEGER), value FROM json_each(?2)
  ))`;
  // The blocks of a scope, best first, read one by one: a board ends after its last place instead
  // of sorting the table. The plus makes SQLite follow blocks_rank; without it, it collects and
  // sorts every block of the genesis.
  const walkBlocks = db.prepare(`
    SELECT rowid AS id, name FROM blocks WHERE +genesis_hash = ?1 AND ${IN_SCOPE}
    ORDER BY hash, created_at, name
  `);
  const selectLeader = db.prepare(`
    SELECT round_height, round_hash, header, coinbase, branch, hash, zeros, created_at, (
      SELECT SUM(proofs) FROM blocks WHERE genesis_hash = ?1 AND name = ?3 AND ${IN_SCOPE}
    ) AS total
    FROM blocks WHERE rowid = ?4 AND ${NOT_HIDDEN}
  `);
  function leaderboardRows(/** @type {string | null} */ scope) {
    const seen = new Set();
    const rows = [];
    for (const { id, name } of /** @type {Iterable<Row>} */ (walkBlocks.iterate(genesisHash, scope))) {
      // The first block of a name is its best; its visibility is checked once.
      if (seen.has(name)) continue;
      seen.add(name);
      const row = /** @type {Row | undefined} */ (selectLeader.get(genesisHash, scope, name, id));
      if (row) rows.push({ name, ...bestBlock(row, row.total) });
      if (rows.length === LEADERBOARD_SIZE) break;
    }
    return rows;
  }

  // Every request waits for the one before it, so an answer is kept until the round or a row changes.
  const stateKey = () => [tip.round()?.height, tip.round()?.hash, tip.windowStart(), ownWrites(), otherWrites()].join(' ');
  /** @type {{ key: string, answer: Leaderboard & { genesisHash: string } } | null} */
  let board = null;
  // The last few profiles: each can hold 200 blocks, so not all of them.
  const KEPT_PROFILES = 20;
  /** @type {{ key: string | null, answers: Map<string, MinerAnswer> }} */
  let profiles = { key: null, answers: new Map() };

  // The result is cached across requests. Treat it as read-only.
  function standings() {
    const round = tip.round();
    const from = tip.windowStart();
    const key = stateKey();
    if (board?.key !== key) {
      const answer = transaction(() => ({
        genesisHash,
        recent: round ? { from: /** @type {number} the tracker knows both or neither */ (from), to: round.height, rows: leaderboardRows(JSON.stringify(tip.windowHashes())) } : null,
        allTime: leaderboardRows(null),
      }));
      board = { key, answer };
    }
    return board.answer;
  }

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

  const summarize = (/** @type {string} */ name, /** @type {string | null} */ scope) => {
    const row = /** @type {Row} */ (selectSummary.get(genesisHash, scope, name));
    return { bestHash: row.best, bestZeros: row.best ? leadingHexZeros(row.best) : null,
      proofs: row.proofs ?? 0, rounds: row.rounds };
  };

  // Kept like the board, and read-only for the same reason.
  function minerProfile(/** @type {string} */ name) {
    const key = stateKey();
    if (profiles.key !== key) profiles = { key, answers: new Map() };
    const kept = profiles.answers.get(name);
    if (kept) return kept;
    const profile = readProfile(name);
    if (profiles.answers.size >= KEPT_PROFILES) profiles.answers.clear();
    if (profile) profiles.answers.set(name, profile);
    return profile;
  }

  /** @type {(name: string) => MinerAnswer | null} */
  function readProfile(name) {
    return transaction(() => {
      if (hiddenNames.isHidden(name)) return null;
      const rows = selectMinerBlocks.all(genesisHash, name);
      if (rows.length === 0) return null;
      const window = tip.round() ? JSON.stringify(tip.windowHashes()) : null;
      const rankIn = (/** @type {string | null} */ scope) => /** @type {Row} */ (selectRank.get(genesisHash, scope, name))?.place ?? null;
      return {
        name,
        summary: { allTime: summarize(name, null), window: window === null ? null : summarize(name, window) },
        rank: { window: window === null ? null : rankIn(window), allTime: rankIn(null) },
        blocks: rows.map((/** @type {Row} */ row) => {
          const block = bestBlock(row, row.proofs);
          return { ...block, rank: row.place, inWindow: tip.accepts(block.round) };
        }),
      };
    });
  }

  // Walk the height index newest first. A height can have several round
  // hashes after a reorg, so the final cut still has to be by round.
  const selectHistory = db.prepare(`
    WITH heights AS (
      SELECT DISTINCT round_height FROM blocks
      WHERE genesis_hash = ?1 AND round_height < ?2 AND ${NOT_HIDDEN}
      ORDER BY round_height DESC LIMIT ${HISTORY_ROUNDS}
    ), finished AS (
      SELECT round_height, round_hash, name, hash, zeros,
        ROW_NUMBER() OVER by_round AS place, SUM(proofs) OVER by_round AS total,
        COUNT(*) OVER by_round AS miners
      FROM blocks WHERE genesis_hash = ?1 AND round_height IN (SELECT round_height FROM heights)
        AND ${NOT_HIDDEN}
      WINDOW by_round AS (PARTITION BY round_height, round_hash ORDER BY hash, created_at, name
        ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)
    ) SELECT * FROM finished WHERE place = 1 ORDER BY round_height DESC, round_hash ASC LIMIT ${HISTORY_ROUNDS}
  `);

  // Going over the finished rounds takes as long as they have rows. Blocks of the window do not
  // change them, so this answer outlives most writes.
  /** @type {{ key: string, rounds: FinishedRound[] } | null} */
  let history = null;
  /** @type {(limit?: number) => { genesisHash: string, rounds: FinishedRound[] } | null} */
  function finishedRounds(limit = HISTORY_ROUNDS) {
    const from = tip.windowStart();
    if (!tip.round() || from === null) return null;
    const key = [from, ownWrites() - windowWrites, otherWrites()].join(' ');
    if (history?.key !== key) {
      history = { key, rounds: selectHistory.all(genesisHash, from).map((/** @type {Row} */ row) => ({
        round: { height: row.round_height, hash: row.round_hash },
        name: row.name, bestHash: row.hash, bestZeros: row.zeros, proofs: row.total, miners: row.miners,
      })) };
    }
    return { genesisHash, rounds: history.rounds.slice(0, limit) };
  }

  return { isHidden: hiddenNames.isHidden, recordVerifiedBlock, standings, minerProfile, finishedRounds };
}
