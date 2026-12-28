// Client for the leaderboard pool server. Every call has its own timeout and
// turns a failed answer into an Error with a numeric `status` (0 when the
// server could not be reached or answered with something unreadable).
import { NAME_RE, POOL_ERRORS } from '../../../shared/pool-proof.mjs';
import { GENESIS, proofPrefix } from './poolProof';
import { telemetry } from './telemetry';
import { t } from '../i18n.js';

/** So many finished rounds the server sends at most. */
export const MAX_ROUNDS = 20;

export const POOL_API = (import.meta.env?.VITE_POOL_API || 'https://api.proofofwork.fyi').replace(/\/+$/, '');
export const POOL_TIMEOUT_MS = 10_000;
export const LEADERBOARD_REFRESH_MS = 60_000;
/**
 * @import { Round, BlockProof, BoardRow, FinishedRound, Leaderboard, TickerBoard, TickerRow, MinerAnswer, MinerSummary } from '../../../shared/pool-proof.mjs'
 * @typedef {{ signal?: AbortSignal }} Cancel
 * @typedef {any} Answer  JSON of the server before the checks below, so nothing is known about it.
 * A failed call. `status` is 0 when no readable answer came.
 * @typedef {Error & { status: number, code?: string }} PoolError
 * @typedef {{ name: string, round: Round, minZeros: number, windowStart: number, genesisHash: string, prefix: string }} Challenge
 * A profile, with the name on each block: then it verifies like a row of the board.
 * @typedef {Omit<MinerAnswer, 'blocks'> & { blocks: (MinerAnswer['blocks'][number] & { name: string })[] }} MinerProfile
 */

// The server's rule (shared/pool-proof.mjs): 3–20 letters, digits or hyphens.
/** @param {unknown} name @returns {name is string} */
export const isValidPoolName = name => typeof name === 'string' && NAME_RE.test(name);
/** The same rule in words, for every field that takes the public name. */
export const nameRule = () => t('Use 3–20 characters: A–Z, a–z, 0–9 or hyphens. For example, write “ue” instead of “ü”.');
// The page addresses of the board and of one miner's profile (App.jsx reads them back).
export const POOL_HASH = '#/pool';
export const minerProfileHash = (/** @type {string} */ name) => `${POOL_HASH}/${encodeURIComponent(name)}`;

/** @type {Record<number, string>} */
const MESSAGES = {
  400: 'The leaderboard did not accept this request.',
  409: 'This block was already counted.',
  410: 'This round is over: its Bitcoin block left the window.',
  413: 'The block was too large to send.',
  422: 'The leaderboard did not accept this block.',
  429: 'Too many requests to the leaderboard. Please wait a minute.',
};

/** @type {(status: number, message: string, code?: string) => PoolError} */
function poolError(status, message, code) {
  return Object.assign(new Error(message), { status, ...(code ? { code } : {}) });
}

/** The leaderboard gave no verdict (no connection or answer, a server fault, too many requests), so the same request may succeed later. */
export const isUnavailable = (/** @type {{ status?: number }} */ error) => !error?.status || error.status >= 500 || error.status === 429;

export const NAME_UNAVAILABLE_MESSAGE = 'This name is not available. Please choose another.';
export const UNKNOWN_MINER_MESSAGE = 'No blocks for this name yet.';
// What the leaderboard views say while the server cannot answer.
export const POOL_UNAVAILABLE_MESSAGE = 'The leaderboard server is unavailable right now. The simulator keeps working.';

const messageFor = (/** @type {number} */ status) => (Object.hasOwn(MESSAGES, status) ? MESSAGES[status]
  : status >= 500 ? 'The leaderboard server is unavailable right now.' : 'The leaderboard answered with an unexpected error.');

// The `code` of a pool answer (POOL_ERRORS) decides; the `error` text is for people.
const errorCodeOf = (/** @type {Answer} */ body) => (typeof body?.code === 'string' ? body.code : null);

// The server decides which names are available; a refused name gets its own code
// so the panel can point at the name field instead of retrying.
async function failureFor(/** @type {Response} */ response) {
  if (response.status === 400 || response.status === 404) {
    let body = null;
    try { body = await response.json(); } catch { /* No readable body: a plain error. */ }
    const code = errorCodeOf(body);
    if (response.status === 400 && code === POOL_ERRORS.nameUnavailable) {
      return poolError(response.status, NAME_UNAVAILABLE_MESSAGE, code);
    }
    // A name without blocks, or one the operator hid: the server answers both alike.
    if (response.status === 404 && code === POOL_ERRORS.unknownName) {
      return poolError(response.status, UNKNOWN_MINER_MESSAGE, code);
    }
  }
  return poolError(response.status, messageFor(response.status));
}

/** @returns {Promise<Answer>} */
async function request(/** @type {string} */ path, /** @type {{ method?: string, body?: object, signal?: AbortSignal }} */ { method = 'GET', body, signal } = {}) {
  if (signal?.aborted) throw new DOMException('The request was cancelled.', 'AbortError');
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, POOL_TIMEOUT_MS);
  const forward = () => controller.abort();
  signal?.addEventListener('abort', forward, { once: true });
  const failure = (/** @type {string} */ fallback, /** @type {string} */ code) => {
    if (timedOut) return poolError(0, 'The leaderboard server did not answer in time.', 'timeout');
    if (signal?.aborted) return new DOMException('The request was cancelled.', 'AbortError');
    return poolError(0, fallback, code);
  };
  try {
    let response;
    try {
      response = await fetch(`${POOL_API}${path}`, {
        method,
        headers: body === undefined ? undefined : { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'omit',
        cache: 'no-store',
        signal: controller.signal,
      });
    } catch {
      throw failure('The leaderboard server could not be reached.', 'network');
    }
    if (!response.ok) throw await failureFor(response);
    try {
      return await response.json();
    } catch {
      throw failure('The leaderboard server sent an unreadable answer.', 'invalid');
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forward);
  }
}

/** @template T @param {'challenge' | 'submit_proof' | 'leaderboard' | 'miner' | 'rounds'} operation @param {() => Promise<T>} read */
async function observe(operation, read) {
  try {
    const result = await read();
    if (operation === 'submit_proof') {
      if (/** @type {Answer} */ (result)?.accepted !== true) throw invalidAnswer();
      void telemetry.track('leaderboard_proof_accepted');
    }
    return result;
  } catch (error) {
    if (error?.name !== 'AbortError') {
      const status = error?.status ?? 0;
      const reason = error?.code ?? (status >= 500 ? 'server' : status >= 400 ? 'rejected' : 'invalid');
      void telemetry.track('leaderboard_request_failed', { operation, status, reason });
    }
    throw error;
  }
}

const invalidAnswer = () => poolError(0, 'The leaderboard server sent an unreadable answer.', 'invalid');
const HASH = /^[0-9a-f]{64}$/;
/** @param {Answer} round @returns {round is Round} */
const isRound = round => Boolean(round) && Number.isSafeInteger(round.height) && round.height >= 0 && HASH.test(round.hash ?? '');
const hasScore = (/** @type {Answer} */ row) => typeof row.bestHash === 'string' && HASH.test(row.bestHash) && Number.isInteger(row.bestZeros) &&
  Number.isFinite(row.difficulty) && Number.isInteger(row.proofs);
/** @param {Answer} row @returns {row is Omit<BoardRow, 'name'>} */
const isBlock = row => Boolean(row) && isRound(row.round) && /^[0-9a-f]{160}$/.test(row.header ?? '') &&
  /^[0-9a-f]+$/.test(row.coinbase ?? '') && Array.isArray(row.branch) && row.branch.every((/** @type {Answer} */ node) => HASH.test(node)) &&
  hasScore(row);
/** @param {Answer} row @returns {row is BoardRow} */
const isRow = row => isBlock(row) && isValidPoolName(/** @type {Answer} */ (row).name);
/** @param {Answer} rank @returns {rank is number | null} */
const isRank = rank => rank === null || (Number.isSafeInteger(rank) && rank >= 1);

// An older server may answer the ticker request with full rows during an update.
/** @param {Answer} row @returns {row is TickerRow} */
const isTickerRow = row => isValidPoolName(row?.name) && hasScore(row) && row.bestZeros >= 0 && row.bestZeros <= 64 &&
  row.difficulty >= 0 && Number.isSafeInteger(row.proofs) && row.proofs > 0 &&
  (row.foundAt === undefined || Number.isFinite(row.foundAt)) && (row.rank === undefined || isRank(row.rank));

/** @param {Answer} summary @returns {summary is MinerSummary} */
const isSummary = summary => Boolean(summary) &&
  (summary.bestHash === null || HASH.test(summary.bestHash ?? '')) &&
  (summary.bestZeros === null || (Number.isInteger(summary.bestZeros) && summary.bestZeros >= 0 && summary.bestZeros <= 64)) &&
  Number.isSafeInteger(summary.proofs) && summary.proofs >= 0 && Number.isSafeInteger(summary.rounds) && summary.rounds >= 0;

// The round to mine. The client rebuilds the prefix itself, so a server answering for
// another chain or another name is refused instead of mined.
/** @type {(name: string, options?: Cancel) => Promise<Challenge>} */
export async function getChallenge(name, { signal } = {}) {
  return observe('challenge', async () => {
    const challenge = await request(`/api/challenge?name=${encodeURIComponent(name)}`, { signal });
    if (!challenge || challenge.name !== name || !isRound(challenge.round) || !Number.isInteger(challenge.minZeros) ||
      !Number.isSafeInteger(challenge.windowStart) || challenge.windowStart > challenge.round.height ||
      challenge.minZeros < 1 || challenge.minZeros > 64 || challenge.genesisHash !== GENESIS.hash ||
      challenge.prefix !== proofPrefix(GENESIS.hash, challenge.round, name)) throw invalidAnswer();
    return challenge;
  });
}

// `proof` is { header, coinbase, branch } of a mined block (poolProof.js).
/** @type {(entry: { name: string, round: Round }, proof: BlockProof, options?: Cancel) => Promise<Answer>} */
export function submitProof({ name, round }, proof, { signal } = {}) {
  return observe('submit_proof', () => request('/api/shares', { method: 'POST', body: { name, round: { height: round.height, hash: round.hash }, ...proof }, signal }));
}

// { recent: { from, to, rows } | null, allTime: rows }; malformed rows are dropped.
/** @overload @param {Cancel & { ticker: true }} options @returns {Promise<TickerBoard>} */
/** @overload @param {Cancel & { ticker?: false }} [options] @returns {Promise<Leaderboard>} */
/** @param {Cancel & { ticker?: boolean }} [options] */
export async function getLeaderboard({ signal, ticker = false } = {}) {
  return observe('leaderboard', async () => {
    const board = await request(ticker ? '/api/leaderboard?view=ticker' : '/api/leaderboard', { signal });
    const valid = ticker ? isTickerRow : isRow;
    const recentOk = board?.recent === null || (Number.isSafeInteger(board?.recent?.from) && Number.isSafeInteger(board.recent.to) &&
      board.recent.from <= board.recent.to && Array.isArray(board.recent.rows));
    if (!board || !Array.isArray(board.allTime) || !recentOk) {
      throw invalidAnswer();
    }
    return {
      recent: board.recent ? { from: board.recent.from, to: board.recent.to, rows: board.recent.rows.filter(valid) } : null,
      allTime: board.allTime.filter(valid),
    };
  });
}

// { name, rank: { window, allTime }, blocks } of one miner name. An answer for another
// name is refused; malformed blocks are dropped, and each kept block carries the name, so
// it verifies like a leaderboard row. A name without blocks fails with code 'unknown-name'.
/** @type {(name: string, options?: Cancel) => Promise<MinerProfile>} */
export async function getMiner(name, { signal } = {}) {
  return observe('miner', async () => {
    const miner = await request(`/api/miner?name=${encodeURIComponent(name)}`, { signal });
    if (!miner || miner.name !== name || !miner.rank || !isRank(miner.rank.window) || !isRank(miner.rank.allTime) ||
      !Array.isArray(miner.blocks) || (miner.summary !== undefined && (!isSummary(miner.summary?.allTime) ||
        (miner.summary.window !== null && !isSummary(miner.summary.window))))) throw invalidAnswer();
    return {
      name,
      ...(miner.summary ? { summary: miner.summary } : {}),
      rank: { window: miner.rank.window, allTime: miner.rank.allTime },
      blocks: miner.blocks.filter((/** @type {Answer} */ block) => isBlock(block) && typeof block.inWindow === 'boolean' && Number.isFinite(block.foundAt) && (block.rank === undefined || isRank(block.rank)))
        .map((/** @type {MinerAnswer['blocks'][number]} */ block) => ({ ...block, name })),
    };
  });
}

// Recent finished rounds, derived from the same bounded storage as the board.
/** @type {(options?: Cancel) => Promise<FinishedRound[]>} */
export async function getRounds({ signal } = {}) {
  return observe('rounds', async () => {
    const answer = await request('/api/rounds', { signal });
    if (!answer || answer.genesisHash !== GENESIS.hash || !Array.isArray(answer.rounds) || answer.rounds.length > MAX_ROUNDS ||
      !answer.rounds.every((/** @type {Answer} */ row) => Boolean(row) && isRound(row.round) && isValidPoolName(row.name) && HASH.test(row.bestHash) &&
        Number.isInteger(row.bestZeros) && row.bestZeros >= 0 && row.bestZeros <= 64 &&
        Number.isSafeInteger(row.proofs) && row.proofs > 0 && Number.isSafeInteger(row.miners) && row.miners > 0)) throw invalidAnswer();
    return answer.rounds;
  });
}
