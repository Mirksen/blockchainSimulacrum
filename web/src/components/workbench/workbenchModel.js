// View-model helpers of the workbench (pure, tested in src/__tests__/workbenchModel.test.js).
import { adjustedDifficulty, averagePace, checkWindowStart, paceBand } from '../../lib/difficulty';

const REPAIRABLE = new Set(['hash-mismatch', 'link-broken']);

// The key figures of the band header and the sticky bar (web/DESIGN.md, "Key figures"):
// the pace the next difficulty check measures, its forecast, and the reward with the
// next halving. The pace counts only the blocks the check will see, never the whole chain.
// Where the next check and halving are, and what the halving block pays, is the chain's
// answer `nextBlock` (lib/blockchain.js); `blockReward` is the reward of the newest block.
export function keyFiguresOf({ blocks, difficulty, blockReward, nextBlock, halvingInterval, targetSeconds }) {
  const height = blocks.length - 1;
  const { check, halving } = nextBlock;
  const from = checkWindowStart(check.at);
  const seconds = height > from ? averagePace(blocks, from, height) : null;
  const { low, high } = paceBand(targetSeconds);
  return {
    ...(nextBlock.challenge !== undefined && { mining: nextBlock }),
    targetSeconds, difficulty, reward: blockReward, nextHalving: halving.at, halvingInterval,
    pace: { seconds, blocks: Math.max(0, height - from), from, low, high },
    check: { at: check.at, in: check.in, next: adjustedDifficulty(difficulty, seconds, targetSeconds) },
    halving: { at: halving.at, in: halving.in, reward: halving.subsidy / 1e8 }
  };
}

const subsidyOf = block => (Number.isFinite(block?.subsidy) ? block.subsidy / 1e8 : null);

/**
 * @typedef {{ kind: 'difficulty', from: number, to: number, source: 'set' }
 *   | { kind: 'difficulty', from: number, to: number, source: 'check', checked: number, measured?: boolean, fromBits?: number, toBits?: number,
 *     expected?: number, window: { first: number, last: number, seconds: number | null }, targetSeconds?: number }
 *   | { kind: 'halving', from: number | null, to: number | null }} RuleChange
 * @typedef {RuleChange & { index: number }} ChainEvent  `index` is the first block the change applies to.
 */

// Where the rules changed along the chain, keyed by the first block they apply to:
// a new target (from a check, often with the same zeros, or set by the learner) and a halved reward. A
// difficulty changed after the newest block shows on the candidate, `height + 1`.
// A change counts as the check's when the block at the check height records it as its
// `retarget` (acceptBlock in lib/blockchain.js), whatever the target block time is now.
// The pace and target block time the check used come from that record; only a block
// saved before they were recorded gets its pace computed here and no `targetSeconds`.
export function chainEventsOf({ blocks, difficulty }) {
  /** @type {Record<number, ChainEvent[]>} */
  const events = {};
  const add = (/** @type {number} */ index, /** @type {RuleChange} */ event) => { (events[index] ??= []).push({ index, ...event }); };
  const height = blocks.length - 1;
  for (let index = 1; index <= height + 1; index++) {
    const before = blocks[index - 1];
    const block = blocks[index];
    const to = block ? block.difficulty : difficulty;
    const byCheck = !!before?.retarget && before.retarget.from === before.difficulty && before.retarget.to === to;
    if (index > 1 && Number.isFinite(before?.difficulty) && Number.isFinite(to) && to > 0 && before.difficulty > 0 && (byCheck || to !== before.difficulty)) {
      const checked = index - 1;
      const start = checkWindowStart(checked);
      const recorded = byCheck && Number.isFinite(before.retarget.seconds) && Number.isFinite(before.retarget.targetSeconds);
      const seconds = recorded ? before.retarget.seconds : averagePace(blocks, start, checked);
      add(index, byCheck
        ? { kind: 'difficulty', from: before.difficulty, to, source: 'check', checked, ...(before.retarget.measured && { measured: true }),
          ...(recorded && before.retarget.expected !== undefined && { expected: before.retarget.expected }),
          ...(before.retarget.toBits && { fromBits: before.retarget.fromBits, toBits: before.retarget.toBits }), window: { first: start + 1, last: checked, seconds },
          ...(recorded ? { targetSeconds: before.retarget.targetSeconds } : {}) }
        : { kind: 'difficulty', from: before.difficulty, to, source: 'set' });
    }
    if (block?.halved === true) {
      const to = subsidyOf(block);
      const from = subsidyOf(before);
      add(index, { kind: 'halving', from: from ?? (to === null ? null : to * 2), to });
    }
  }
  return events;
}

// Where the chain needs work: the first broken block, the re-mine order (that
// block and every later one) and whether only undoing an edit helps. Re-mining never
// changes a transaction, so a broken ledger rule ends the repair as soon as it shows:
// `next` is then the edited block, `stuck` the block that breaks the rule.
export function repairOf(blockStatus, tamperedEdits = []) {
  const first = blockStatus.find(check => check.status !== 'valid');
  if (!first) return null;
  const broken = blockStatus.find(check => check.issue);
  if (broken) {
    const next = tamperedEdits[0]?.blockIndex ?? broken.index;
    return { next, order: [next], undoOnly: true, stuck: broken.index, reason: broken.issue.reason };
  }
  if (!REPAIRABLE.has(first.status)) return { next: first.index, order: [first.index], undoOnly: true };
  const last = blockStatus.length - 1;
  return { next: first.index, order: Array.from({ length: last - first.index + 1 }, (_, i) => first.index + i), undoOnly: false };
}
