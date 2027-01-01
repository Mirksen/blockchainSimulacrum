import { describe, expect, it } from 'vitest';
import { candidateHash, createBlockchain } from '../lib/blockchain';
import { deserializeChain, serializeChain } from '../lib/chainStore';
import { bitsOfZeros, meetsTarget } from '../../../shared/bitcoin-block.mjs';
import { expectedSeconds, meanSeconds, nextTarget } from '../lib/miningTarget';
import { chainEventsOf, keyFiguresOf } from '../components/workbench/workbenchModel';
import { eventNote } from '../components/workbench/eventNote';
import { epochMark, upcomingOf } from '../components/workbench/keyFigureText';

// A past difficulty check is explained with the pace and target block time it used, which the
// block records (issue #110): a later target block time or re-mine leaves its note as it was,
// while the forecast of the next check follows the current target block time.
// Header times are synthetic and passed in, so no test reads the clock.
const T0 = Date.parse('2026-01-02T12:00:00Z') / 1000;
const setup = () => createBlockchain({ participants: ['Miner', 'Wallet'], miners: ['Miner'], miningDifficulty: 1 });

function mineNext(chain, seconds) {
  const time = chain.blockArray.length === 1 ? T0 : chain.blockArray.at(-1).time + seconds;
  const candidate = chain.prepareCandidate(chain.getActiveMiner(), { time });
  let nonce = 0;
  while (!meetsTarget(candidateHash(candidate, nonce), candidate.bits)) nonce++;
  expect(chain.acceptBlock(candidate, nonce, candidateHash(candidate, nonce)).status).toBe('accepted');
}
const mineTo = (chain, height, seconds) => {
  while (chain.blockArray.length - 1 < height) mineNext(chain, seconds);
};
function remine(chain, index, timeRoll) {
  // The block keeps its own difficulty, so only its time (and with it its hash) changes.
  const { candidate } = chain.prepareRemine(index, { difficulty: chain.blockArray[index].difficulty, timeRoll });
  let nonce = 0;
  while (!meetsTarget(candidateHash(candidate, nonce), candidate.bits)) nonce++;
  expect(chain.acceptRemine(candidate, nonce, candidateHash(candidate, nonce)).status).toBe('accepted');
}
// What the workbench shows for the check after block #10: the event starts at block #11.
const checkNote = chain => {
  const [event] = chainEventsOf({ blocks: chain.blockArray, difficulty: chain.miningDifficulty })[11];
  return eventNote(event, { halvingInterval: chain.halvingEvent, targetSeconds: chain.targetSeconds });
};
const roundTrip = saved => deserializeChain(JSON.parse(JSON.stringify(saved)));

// Blocks #1–#10 come 5 s apart: faster than 70 % of the default 10 s target, so the check
// after #10 raises the difficulty from 1 to 2.
function checkedChain(height = 11) {
  const chain = setup();
  mineTo(chain, height, 5);
  expect(chain.blockArray[10].retarget).toEqual({ from: 1, to: 2, fromBits: bitsOfZeros(1), toBits: bitsOfZeros(2), targetSeconds: 10, seconds: 5 });
  return chain;
}
const LEAD_AT_10_S = ' Blocks #2–#10 took 5.0\u00a0s on average, faster than 7\u00a0s (70% of the 10\u00a0s target).';

describe('the note for a past difficulty check', () => {
  it('names the pace and target block time the check used', () => {
    const note = checkNote(checkedChain());
    expect(note.title).toBe('Difficulty rose from 1 to 2 after #10.');
    expect(note.lead).toBe(LEAD_AT_10_S);
  });

  it('stays the same after the target block time changes', () => {
    const chain = checkedChain();
    const before = checkNote(chain);
    expect(chain.setTargetSeconds(4)).toEqual({ outcome: 'applied' });
    expect(chain.targetSeconds).toBe(4);
    const after = checkNote(chain);
    expect(after.lead).toBe(LEAD_AT_10_S);
    expect(after).toEqual(before);
  });

  it('stays the same after a block inside the check window is re-mined with another time', () => {
    const chain = checkedChain();
    const before = checkNote(chain);
    remine(chain, 10, 30);
    // Block #10 now is 75 s after block #1: recomputed, the window would average 8.3 s.
    expect(chain.blockArray[10].time - chain.blockArray[1].time).toBe(75);
    expect(chain.blockArray[10].retarget).toEqual({ from: 1, to: 2, fromBits: bitsOfZeros(1), toBits: bitsOfZeros(2), targetSeconds: 10, seconds: 5 });
    expect(checkNote(chain)).toEqual(before);
    expect(checkNote(chain).lead).toBe(LEAD_AT_10_S);
  });

  it('keeps the recorded pace and target block time through a save', () => {
    const chain = checkedChain();
    chain.setTargetSeconds(4);
    const restored = roundTrip(serializeChain(chain));
    expect(restored.blockArray[10].retarget).toEqual({ from: 1, to: 2, fromBits: bitsOfZeros(1), toBits: bitsOfZeros(2), targetSeconds: 10, seconds: 5 });
    expect(checkNote(restored).lead).toBe(LEAD_AT_10_S);
  });

  it('falls back to the current pace and target block time for a save written before they were recorded', () => {
    const saved = structuredClone(serializeChain(checkedChain()));
    delete saved.blocks[9].retarget.targetSeconds;
    delete saved.blocks[9].retarget.seconds;
    delete saved.blocks[9].retarget.fromBits;
    delete saved.blocks[9].retarget.toBits;
    const old = roundTrip(saved);
    expect(old.blockArray[10].retarget).toEqual({ from: 1, to: 2 });
    // As before issue #110: the note measures the blocks as they are against the target block time now.
    expect(checkNote(old).lead).toBe(LEAD_AT_10_S);
    old.setTargetSeconds(4);
    expect(checkNote(old).lead).toBe(' Blocks #2–#10 took 5.0\u00a0s on average, faster than 2.8\u00a0s (70% of the 4\u00a0s target).');
  });
});

describe('an adjustment that keeps the count of leading zeros', () => {
  const event = { kind: 'difficulty', index: 11, from: 4, to: 4, source: 'check', checked: 10, measured: true,
    expected: 1.2, window: { first: 1, last: 10, seconds: 1.5 }, targetSeconds: 10 };
  const work = 16 ** 4, finer = nextTarget(bitsOfZeros(4), [{ attempts: work, ms: 1000, pause: 0 }], 10);

  it('says that mining got harder and how many attempts a block takes now', () => {
    const harder = { ...event, fromBits: bitsOfZeros(4), toBits: finer };
    expect(eventNote(harder, {})).toMatchObject({ kind: 'up', icon: '↑', title: 'Mining got harder after #10.', lead: 'At the measured speed a block would take 1.2\u00a0s on average. The target is 10\u00a0s per block.' });
    expect(eventNote(harder, {}).text).toMatch(/^About 655,3\d\d attempts per block instead of 65,53\d\. The count of leading zeros stays 4\.$/);
    expect(epochMark(harder)).toMatchObject({ kind: 'up', text: '↑ harder' });
    expect(epochMark(harder).title).toMatch(/^Mining got harder after #10\. About 655,/);
  });

  it('says that mining got easier', () => {
    const easier = { ...event, fromBits: finer, toBits: bitsOfZeros(4) };
    expect(eventNote(easier, {})).toMatchObject({ kind: 'down', icon: '↓', title: 'Mining got easier after #10.' });
    expect(epochMark(easier).text).toBe('↓ easier');
  });

  // The last ten blocks came quickly by luck alone: 7.8 s on average, although the target was too hard.
  it('never gives a time that speaks against the change', () => {
    const samples = [7800, 7800].map(ms => ({ attempts: Math.round(work * ms / 12_400), ms, pause: 0 }));
    const bits = bitsOfZeros(4), toBits = nextTarget(bits, samples, 10);
    const lucky = { ...event, fromBits: bits, toBits, expected: expectedSeconds(bits, samples, 10), window: { ...event.window, seconds: meanSeconds(samples) } };
    expect(lucky.window.seconds).toBe(7.8);
    expect(eventNote(lucky, {})).toMatchObject({ title: 'Mining got easier after #10.',
      lead: 'At the measured speed a block would take 12.4\u00a0s on average. The target is 10\u00a0s per block.' });
    expect(epochMark({ ...lucky, to: 3 }).title).toContain('the check after #10 measured 12.4\u00a0s per block');
  });

  it('says so when the speed was nearly right, and leaves the time out when an older save does not know it', () => {
    expect(eventNote({ ...event, expected: 10.02, fromBits: finer, toBits: bitsOfZeros(4) }, {}).lead).toBe('At the measured speed a block is only just off the target of 10\u00a0s.');
    const { expected: _, ...old } = { ...event, fromBits: finer, toBits: bitsOfZeros(4) };
    expect(eventNote(old, {})).toMatchObject({ title: 'Mining got easier after #10.', lead: null });
    expect(epochMark({ ...old, to: 3 }).title).toContain('the check after #10');
    expect(epochMark({ ...old, to: 3 }).title).not.toContain('1.5');
  });

  it('counts the pause before each block, as the check does', () => {
    const samples = [{ attempts: work, ms: 8700, pause: 1500 }];
    expect(expectedSeconds(bitsOfZeros(4), samples, 10)).toBeCloseTo(10.2, 3);
    expect(nextTarget(bitsOfZeros(4), samples, 10)).toBeGreaterThan(bitsOfZeros(4));
  });

  it('shows on the first block it applies to, next to a halving there', () => {
    const block = (index, extra = {}) => ({ index, time: T0 + index, difficulty: 4, halved: false, subsidy: 4e8, retarget: null, ...extra });
    const blocks = Array.from({ length: 12 }, (_, index) => block(index));
    blocks[10].retarget = { from: 4, to: 4, fromBits: bitsOfZeros(4), toBits: finer, targetSeconds: 10, seconds: 1.5, measured: true, expected: 1.2 };
    blocks[11] = block(11, { halved: true, subsidy: 2e8 });
    blocks[5] = block(5, { halved: true });
    const events = chainEventsOf({ blocks, difficulty: 4 });
    expect(Object.keys(events)).toEqual(['5', '11']);
    expect(events[11].map(item => item.kind)).toEqual(['difficulty', 'halving']);
    expect(events[11][0]).toMatchObject({ from: 4, to: 4, source: 'check', checked: 10, toBits: finer, expected: 1.2 });
  });
});

describe('the forecast of the next difficulty check', () => {
  it('follows the current target block time while the past check keeps its own', () => {
    // Blocks #10–#15 come 5 s apart too; the next check is after #20.
    const chain = checkedChain(15);
    const figures = () => keyFiguresOf({ blocks: chain.blockArray, difficulty: chain.miningDifficulty, blockReward: chain.blockReward,
      nextBlock: chain.nextBlock(), halvingInterval: chain.halvingEvent, targetSeconds: chain.targetSeconds });
    // 5 s is faster than 70 % of 10 s: the next check would raise the difficulty to 3.
    expect(figures().pace).toMatchObject({ seconds: 5, low: 7, high: 15 });
    expect(figures().check).toMatchObject({ at: 20, next: 3 });
    expect(upcomingOf(figures())[0].title).toBe('Difficulty check after #20: at 5.0\u00a0s per block the difficulty rises to 3');
    chain.setTargetSeconds(4);
    // Against 4 s the band is 2.8–6 s: 5 s keeps the difficulty at 2.
    expect(figures().pace).toMatchObject({ seconds: 5, low: 2.8, high: 6 });
    expect(figures().check).toMatchObject({ at: 20, next: 2 });
    expect(upcomingOf(figures())[0].title).toBe('Difficulty check after #20: at 5.0\u00a0s per block the difficulty stays 2');
    expect(checkNote(chain).lead).toBe(LEAD_AT_10_S);
  });
});
