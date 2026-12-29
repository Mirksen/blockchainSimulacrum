import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { candidateHash, createBlockchain } from '../lib/blockchain';
import { meetsTarget as meetsBits } from '../../../shared/bitcoin-block.mjs';
import * as blockView from '../components/workbench/blockView';
import {
  buildBlockViews, candidateCopy, formatAge, formatSeconds, healthSummary, linkInto, listBlocks, pendingLink,
  shortHash, stateOf, statusLabel, zerosOf
} from '../components/workbench/blockView';

const T0 = Date.parse('2026-01-02T12:00:00Z') / 1000;
const HASH = '0080a3e897fb1e3839f43f95b033620ff7fb2f9739c8e415e5ce6e7df0726c4d';

function findNonce(candidate) {
  let nonce = 0;
  while (!meetsBits(candidateHash(candidate, nonce), candidate.bits)) nonce++;
  return nonce;
}
// Genesis plus four mined blocks, 3 s apart (deterministic clock).
function minedChain() {
  const chain = createBlockchain({ participants: ['Hal', 'Dana7'], miners: ['Hal'], miningDifficulty: 1 });
  for (let i = 1; i <= 4; i++) {
    const candidate = chain.prepareCandidate(chain.getActiveMiner(), { time: T0 + i * 3 });
    const nonce = findNonce(candidate);
    expect(chain.acceptBlock(candidate, nonce, candidateHash(candidate, nonce)).status).toBe('accepted');
  }
  return chain;
}
const snapshotViews = chain => buildBlockViews({
  blocks: [...chain.blockArray], blockStatus: chain.inspectBlocks(),
  participants: chain.participants.map(p => ({ ...p })), tamperedEdits: chain.getTamperedEdits()
});

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0 * 1000); });
afterEach(() => { vi.useRealTimers(); });

describe('shortHash and zerosOf', () => {
  it('keeps the last four characters for different preview widths without duplicating short input', () => {
    expect(shortHash(HASH)).toBe('0080a3…6c4d');
    expect(shortHash(HASH, 10)).toBe('0080a3e897…6c4d');
    expect(shortHash('0123456789')).toBe('0123456789');
    expect(shortHash('abc')).toBe('abc');
    expect(shortHash('')).toBe('');
    expect(shortHash(undefined)).toBe('');
  });
  it('counts leading zeros', () => {
    expect(zerosOf(HASH)).toBe(2);
    expect(zerosOf('0000a1')).toBe(4);
    expect(zerosOf('7c41e2')).toBe(0);
    expect(zerosOf(null)).toBe(0);
  });
  it('formats seconds and block lists', () => {
    expect(formatSeconds(7.08)).toBe('7.1\u00a0s');
    expect(formatSeconds(null)).toBeNull();
    expect(listBlocks([3])).toBe('#3');
    expect(listBlocks([3, 4, 5])).toBe('#3, #4 and #5');
  });
});

describe('buildBlockViews', () => {
  it('uses the first matching miner and groups edits once in their original order', () => {
    const participants = ['First', 'Second'].map(name => ({ name, scriptPubKey: 'same' }));
    const blocks = [{}, { transactions: [{ isCoinbase: true, outputs: [participants[0]] }] }, {}];
    let reads = 0;
    const tamperedEdits = [1, 2, 1].map((index, txIndex) => ({
      get blockIndex() { reads++; return index; }, txIndex, from: 1, to: 2
    }));
    const views = buildBlockViews({ blocks, participants, tamperedEdits });
    expect(views[1].minerName).toBe('First');
    expect(views.map(view => view.edits.map(edit => edit.txIndex))).toEqual([[], [0, 2], [1]]);
    expect(reads).toBe(tamperedEdits.length);
  });

  it('builds one view per block with miner, tx count, time and hashes', () => {
    const chain = minedChain();
    const views = snapshotViews(chain);
    expect(views).toHaveLength(5);
    expect(views[0]).toMatchObject({ index: 0, isGenesis: true, minerName: 'Genesis', minerKey: 'genesis', txCount: 1, seconds: null, prevHash: null });
    // The genesis time is a fixed launch moment, so block #1 has no mining interval.
    expect(views[1].seconds).toBeNull();
    expect(views[2]).toMatchObject({
      index: 2, minerName: 'Hal', minerKey: 'hal', txCount: 1, seconds: 3, time: T0 + 6, status: 'valid', difficulty: 1,
      storedHash: chain.blockArray[2].hash, prevHash: chain.blockArray[1].hash, edited: false, edits: []
    });
    expect(views.slice(1).map(view => view.time)).toEqual([T0 + 3, T0 + 6, T0 + 9, T0 + 12]);
    expect(views.every(view => view.status === 'valid')).toBe(true);
  });

  it('adds payments and the actual coinbase once, not change or fees a second time', () => {
    const chain = minedChain();
    chain.createTransaction('Hal', 'Dana7', 1, 0.00000001);
    chain.createTransaction('Hal', 'Dana7', 0.25, 0.00000002);
    const candidate = chain.prepareCandidate(chain.getActiveMiner(), { time: T0 + 15 });
    const nonce = findNonce(candidate);
    expect(chain.acceptBlock(candidate, nonce, candidateHash(candidate, nonce)).status).toBe('accepted');
    const views = snapshotViews(chain);
    expect(views[4]).toMatchObject({ fees: 0, volume: 3.125 });
    expect(views[5]).toMatchObject({ nonce, fees: 0.00000003, volume: 4.37500003 });
  });

  it('does not present unresolved inputs or an overspend as a fee', () => {
    const blocks = [{}, { transactions: [{ outputs: [] }] }, {}];
    const blockStatus = [{ fees: 0 }, { fees: null }, { fees: -5 }];
    expect(buildBlockViews({ blocks, blockStatus }).map(view => view.fees)).toEqual([0, null, null]);
  });

  it('keeps the color key of a renamed miner and gives a miner without one the plain key', () => {
    const chain = minedChain();
    expect(chain.renameParticipant('Hal', 'Quill').success).toBe(true);
    const views = snapshotViews(chain);
    expect(views[2]).toMatchObject({ minerName: 'Quill', minerKey: 'hal' });
    const plain = createBlockchain({ participants: ['Dana7'], miners: ['Dana7'], miningDifficulty: 1 });
    const candidate = plain.prepareCandidate(plain.getActiveMiner(), { time: T0 + 3 });
    const nonce = findNonce(candidate);
    plain.acceptBlock(candidate, nonce, candidateHash(candidate, nonce));
    expect(snapshotViews(plain)[1]).toMatchObject({ minerName: 'Dana7', minerKey: 'other' });
  });

  it('has no time for a block without a header time', () => {
    const blocks = [{ hash: 'aa', transactions: [], difficulty: 0 }, { hash: '00bb', previousHash: 'aa', transactions: [], difficulty: 2 }];
    const views = buildBlockViews({ blocks, blockStatus: [{ status: 'valid' }, { status: 'valid' }] });
    expect(views.map(view => view.time)).toEqual([null, null]);
  });

  it('marks an edited block, its descendants and a broken link after re-mining', () => {
    const chain = minedChain();
    const original = chain.blockArray[2].transactions[0].outputs[0].value / 1e8;
    chain.tamperTransaction(2, 0, 1);
    let views = snapshotViews(chain);
    expect(views.map(view => view.status)).toEqual(['valid', 'valid', 'hash-mismatch', 'built-on-broken', 'built-on-broken']);
    expect(views[2].edits).toEqual([{ txIndex: 0, from: original, to: 1 }]);
    expect(views[2].edited).toBe(true);
    expect(views[2].computedHash).not.toBe(views[2].storedHash);
    expect(stateOf(views[2])).toBe('broken');
    expect(stateOf(views[3])).toBe('dependent');
    expect(linkInto(views[3], views[2]).state).toBe('dependent');
    expect(linkInto(views[4], views[3]).state).toBe('ok');

    const prepared = chain.prepareRemine(2);
    const nonce = findNonce(prepared.candidate);
    expect(chain.acceptRemine(prepared.candidate, nonce, candidateHash(prepared.candidate, nonce)).status).toBe('accepted');
    views = snapshotViews(chain);
    expect(views.map(view => view.status)).toEqual(['valid', 'valid', 'valid', 'link-broken', 'built-on-broken']);
    expect(linkInto(views[3], views[2])).toMatchObject({ state: 'broken', title: 'Link broken' });
  });

  it('passes signature-invalid through from blockStatus', () => {
    const blocks = [{ hash: 'aa', transactions: [], difficulty: 0, time: 1 }, { hash: '00bb', previousHash: 'aa', transactions: [], difficulty: 2, time: 2 }];
    const views = buildBlockViews({ blocks, blockStatus: [{ status: 'valid' }, { status: 'signature-invalid', hashMatches: true, meetsTarget: true, linkIntact: true, signaturesValid: false }] });
    expect(views[1]).toMatchObject({ status: 'signature-invalid', minerName: 'Unknown miner', minerKey: 'other', seconds: null });
    expect(stateOf(views[1])).toBe('broken');
    expect(statusLabel('signature-invalid')).toBe('Signature invalid');
    expect(healthSummary(views)).toMatchObject({ firstBroken: 1, txOk: 0, hashOk: 1, targetOk: 1, linkOk: 1 });
  });
});

describe('healthSummary', () => {
  it('counts mined hashes and links of a valid chain', () => {
    const summary = healthSummary(snapshotViews(minedChain()));
    expect(summary).toMatchObject({ valid: true, minedCount: 4, hashOk: 4, linkOk: 4, targetOk: 4, txOk: 4, firstBroken: null });
  });
  it('separates the changed contents from stored targets and intact links', () => {
    const chain = minedChain();
    chain.tamperTransaction(2, 0, 1);
    const summary = healthSummary(snapshotViews(chain));
    expect(summary.valid).toBe(false);
    expect(summary.firstBroken).toBe(2);
    expect(summary.hashOk).toBe(3);
    expect(summary).toMatchObject({ targetOk: 4, linkOk: 4, txOk: 4 });
  });
  it('leads to the signed payment even when the changed hash is reported first', () => {
    const chain = minedChain();
    chain.createTransaction('Hal', 'Dana7', 0.1, 0.00001, '');
    const candidate = chain.prepareCandidate(chain.getActiveMiner(), { time: T0 + 15 });
    const nonce = findNonce(candidate);
    expect(chain.acceptBlock(candidate, nonce, candidateHash(candidate, nonce)).status).toBe('accepted');
    expect(chain.tamperTransaction(5, 1, 0.09).applied).toBe(true);
    const views = snapshotViews(chain);
    expect(views[5]).toMatchObject({ status: 'hash-mismatch', issue: { reason: 'signature', txIndex: 1 } });
    expect(blockView.checkFor(views[5])).toBe('tx');
    expect(healthSummary(views)).toMatchObject({ hashOk: 4, targetOk: 5, linkOk: 5, txOk: 4, firstBroken: 5 });
    chain.undoTamper(5);
    expect(healthSummary(snapshotViews(chain))).toMatchObject({ valid: true, hashOk: 5, txOk: 5 });
  });
  it('reports genesis only', () => {
    const chain = createBlockchain({ participants: ['Lars'], miners: ['Lars'] });
    expect(healthSummary(snapshotViews(chain))).toMatchObject({ valid: true, minedCount: 0, targetOk: 0, linkOk: 0 });
  });
});

describe('formatAge', () => {
  const NOW = T0 + 1000000;
  it.each([
    [0, '0\u00a0s'], [4, '4\u00a0s'], [5, '5\u00a0s'], [59, '59\u00a0s'], [60, '1\u00a0min'], [119, '1\u00a0min'],
    [120, '2\u00a0min'], [3599, '59\u00a0min'], [3600, '1\u00a0h'], [86399, '23\u00a0h'], [86400, '1 d'], [172800, '2 d']
  ])('words an age of %i s as "%s"', (age, text) => {
    expect(formatAge(NOW - age, NOW)).toBe(text);
  });
  it('clamps future times at zero and has no age without a time', () => {
    expect(formatAge(NOW + 30, NOW)).toBe('0\u00a0s');
    expect(formatAge(null, NOW)).toBeNull();
    expect(formatAge(undefined, NOW)).toBeNull();
    expect(formatAge(NOW, Number.NaN)).toBeNull();
  });
  it('reads the clock when no time is given', () => {
    // The fake clock stands at T0.
    expect(formatAge(T0 - 12)).toBe('12\u00a0s');
    expect(formatAge(T0 - 125)).toBe('2\u00a0min');
  });
});

describe('band layout', () => {
  it('has no band window any more: the band scrolls instead of paging', () => {
    expect(blockView).not.toHaveProperty('bandWindow');
    expect(blockView).not.toHaveProperty('BAND_TIERS');
  });
});

describe('candidate copy', () => {
  it('words each candidate state', () => {
    expect(candidateCopy({ index: 5, txCount: 2, state: 'idle' })).toMatchObject({ tag: null, what: '2 tx waiting', down: 'Mine it below' });
    expect(candidateCopy({ index: 5, txCount: 2, state: 'mining', elapsedMs: 3400, attempts: 1480 })).toMatchObject({ tag: null, time: '3.4\u00a0s', tries: '1,480' });
    const slow = candidateCopy({ index: 5, txCount: 2, state: 'mining', elapsedMs: 3400, attempts: 12, slow: true });
    expect(slow.tag).toBe('slow motion');
    expect(slow.label).toContain('being mined in slow motion');
    expect(candidateCopy({ index: 5, txCount: 2, state: 'paused' }).tag).toBe('paused');
    // A fresh chain's #1 carries only the reward; the copy names the visible button.
    expect(candidateCopy({ index: 1, txCount: 0, state: 'fresh' })).toMatchObject({ tag: null, what: 'reward only', down: 'Start demo below' });
    expect(candidateCopy({ index: 1, txCount: 0, state: 'fresh' }).label).not.toMatch(/set up/);
    expect(pendingLink(5, 'mining').title).toBe('Being mined');
  });
});
