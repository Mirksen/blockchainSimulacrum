// The introduction for a first visit (components/introduction/Introduction.jsx, web/DESIGN.md, "Introduction"):
// two blocks from the search to the payout, one lit part of the page at a time. This holds its order; the words
// and the light load on demand.

/** Seen for good: it began once, and the visitor went through it or left it. */
export const INTRO_KEY = 'proofofwork-introduction-seen';

/** Every place with a card, in order: the first block, the second one, and how it goes on. */
export const STOPS = /** @type {const} */ (['miners', 'tries', 'balance', 'link', 'inside', 'pool', 'pay', 'again', 'flow', 'after', 'loop', 'pace']);

/** @typedef {typeof STOPS[number]} Stop */

/** The parts of the progress line: how many stops each has. */
const CHAPTERS = [5, 5, 2];

/**
 * The stops of a run, by chapter. A fixed number of zeros does not adjust to the pace, so nothing is said about it.
 * @type {(run: { fixed: boolean }) => Stop[][]}
 */
export function chaptersOf({ fixed }) {
  let from = 0;
  return CHAPTERS.map(size => STOPS.slice(from, from += size).filter(stop => !fixed || stop !== 'pace'));
}
