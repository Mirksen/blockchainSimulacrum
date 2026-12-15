import { describe, expect, it } from 'vitest';
import { candidateHash, createBlockchain } from '../lib/blockchain';
import { deserializeChain, serializeChain } from '../lib/chainStore';
import { meetsTarget } from '../../../shared/bitcoin-block.mjs';
import { chainEventsOf, keyFiguresOf } from '../components/workbench/workbenchModel';
import { eventNote, upcomingOf } from '../components/workbench/keyFigureText';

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
  expect(chain.blockArray[10].retarget).toEqual({ from: 1, to: 2, targetSeconds: 10, seconds: 5 });
  return chain;
}
const LEAD_AT_10_S = ' Blocks #2–#10 took 5.0 s on average, faster than 7 s (70 % of the 10 s target).';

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
    expect(chain.blockArray[10].retarget).toEqual({ from: 1, to: 2, targetSeconds: 10, seconds: 5 });
    expect(checkNote(chain)).toEqual(before);
    expect(checkNote(chain).lead).toBe(LEAD_AT_10_S);
  });

  it('keeps the recorded pace and target block time through a save', () => {
    const chain = checkedChain();
    chain.setTargetSeconds(4);
    const restored = roundTrip(serializeChain(chain));
    expect(restored.blockArray[10].retarget).toEqual({ from: 1, to: 2, targetSeconds: 10, seconds: 5 });
    expect(checkNote(restored).lead).toBe(LEAD_AT_10_S);
  });

  it('falls back to the current pace and target block time for a save written before they were recorded', () => {
    const saved = structuredClone(serializeChain(checkedChain()));
    delete saved.blocks[9].retarget.targetSeconds;
    delete saved.blocks[9].retarget.seconds;
    const old = roundTrip(saved);
    expect(old.blockArray[10].retarget).toEqual({ from: 1, to: 2 });
    // As before issue #110: the note measures the blocks as they are against the target block time now.
    expect(checkNote(old).lead).toBe(LEAD_AT_10_S);
    old.setTargetSeconds(4);
    expect(checkNote(old).lead).toBe(' Blocks #2–#10 took 5.0 s on average, faster than 2.8 s (70 % of the 4 s target).');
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
    expect(upcomingOf(figures())[0].title).toBe('Difficulty check after #20: at 5.0 s per block the difficulty rises to 3');
    chain.setTargetSeconds(4);
    // Against 4 s the band is 2.8–6 s: 5 s keeps the difficulty at 2.
    expect(figures().pace).toMatchObject({ seconds: 5, low: 2.8, high: 6 });
    expect(figures().check).toMatchObject({ at: 20, next: 2 });
    expect(upcomingOf(figures())[0].title).toBe('Difficulty check after #20: at 5.0 s per block the difficulty stays 2');
    expect(checkNote(chain).lead).toBe(LEAD_AT_10_S);
  });
});
