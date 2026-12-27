/** @import { Zeros } from '../../../shared/bitcoin-block.mjs' */
export const MIN_DIFFICULTY = 1;
export const MAX_DIFFICULTY = 10;

// The check interval is shared. Only historical checks without search measurements
// use the whole-zero rule below. Live mining uses the compact target in miningTarget.js;
// the pace band remains a visual reference for historical block intervals.
export const CHECK_EVERY = 10;
export const FASTER_THAN = 0.7;
export const SLOWER_THAN = 1.5;

/**
 * Whether a recorded adjustment made mining harder: a lower target (smaller bits), or, in a save without bits, more zeros.
 * @type {(change: Pick<import('./miningTarget').Retarget, 'from' | 'to' | 'fromBits' | 'toBits'>) => boolean}
 */
export const isHarder = ({ from, to, fromBits, toBits }) => (toBits ? toBits < (fromBits ?? 0) : to > from);

/** The band of average block times that keeps the difficulty, in seconds. */
export function paceBand(/** @type {number} */ targetSeconds) {
  return { low: targetSeconds * FASTER_THAN, high: targetSeconds * SLOWER_THAN };
}

/** True when mining block `height` ends with a difficulty check. */
export function isCheckHeight(/** @type {number} */ height) {
  return height >= CHECK_EVERY && height % CHECK_EVERY === 0;
}

/** The next check at or after block `height + 1`. */
export function nextCheckAfter(/** @type {number} */ height) {
  return Math.max(CHECK_EVERY, (Math.floor(Math.max(0, height) / CHECK_EVERY) + 1) * CHECK_EVERY);
}

// The blocks the check at `checkHeight` measures: from the block ten before it, but
// from block #1 at the earliest, since the genesis time is a fixed launch moment.
export function checkWindowStart(/** @type {number} */ checkHeight) {
  return Math.max(1, checkHeight - CHECK_EVERY);
}

/** @typedef {{ time: number } | null | undefined} Timed */

/** Seconds from block `first` to block `second` (header times), or null without two times. */
export function secondsBetween(/** @type {Timed} */ first, /** @type {Timed} */ second) {
  if (!first || !second) return null;
  const seconds = second.time - first.time;
  return Number.isFinite(seconds) ? seconds : null;
}

/**
 * Average seconds per block from block `from` to block `to` (header times), or null
 * when the range holds no interval.
 * @param {Timed[]} blocks
 * @param {number} from
 * @param {number} to
 */
export function averagePace(blocks, from, to) {
  if (to <= from || !blocks[from] || !blocks[to]) return null;
  const seconds = secondsBetween(blocks[from], blocks[to]);
  return seconds === null ? null : seconds / (to - from);
}

/**
 * The difficulty after a check that measured `seconds` per block.
 * @type {(current: Zeros, seconds: number | null, targetSeconds: number) => Zeros}
 */
export function adjustedDifficulty(current, seconds, targetSeconds) {
  if (seconds === null || !Number.isFinite(seconds)) return current;
  const { low, high } = paceBand(targetSeconds);
  if (seconds < low && current < MAX_DIFFICULTY) return current + 1;
  if (seconds > high && current > MIN_DIFFICULTY) return current - 1;
  return current;
}
