import { describe, expect, it } from 'vitest';
import { BLOCK_SPACE, candidateHash, createBlockchain, DEFAULT_FEE_RATE, MAX_BLOCK_BYTES } from '../lib/blockchain';
import { deserializeChain, serializeChain } from '../lib/chainStore';
import { meetsTarget } from '../../../shared/bitcoin-block.mjs';

// Test helper: search nonces for the miner's candidate, then hand the proof to the chain.
function mineNext(chain, miner = chain.getActiveMiner()) {
  const candidate = chain.prepareCandidate(miner);
  let nonce = 0;
  while (!meetsTarget(candidateHash(candidate, nonce), candidate.bits)) nonce++;
  const outcome = chain.acceptBlock(candidate, nonce, candidateHash(candidate, nonce));
  expect(outcome.status).toBe('accepted');
  return { candidate, block: outcome.block };
}

// Miner, then A, B and C with one confirmed coin each.
function fundedWallets() {
  const chain = createBlockchain({ participants: ['Miner', 'A', 'B', 'C'], miners: ['Miner'], miningDifficulty: 1 });
  mineNext(chain);
  for (const name of ['A', 'B', 'C']) chain.createTransactionAtRate('Miner', name, 0.5, 1);
  mineNext(chain);
  expect(chain.memPool).toHaveLength(0);
  return chain;
}
const txidOf = tx => tx.createHash();
const rateOf = (chain, tx) => chain.blockTemplate().entries[chain.memPool.indexOf(tx)].rate;

it('counts shared ancestors once and keeps exact fits ahead of later equal-rate packages', () => {
  const chain = createBlockchain();
  const parents = [[], [0], [0], [1, 2], []];
  chain.memPool = parents.map((ids, index) => ({
    createHash: () => String(index), size: 100, inputs: ids.map(id => ({ txid: String(id) }))
  }));
  chain.ledger = () => ({ memPool: [1, 1, 1, 397, 100].map(fee => ({ valid: true, fee })) });
  expect(chain.blockTemplate(400).included).toEqual([0, 1, 2, 3]);
  expect(chain.blockTemplate(399).included).toEqual([4, 0, 1]);
});

describe('a wallet of many small coins', () => {
  // A holds one coin of 0.5 less what it sent; B holds twelve coins of 0.005.
  function smallCoins() {
    const chain = fundedWallets();
    chain.createTransactionAtRate('B', 'C', 0.4999, 5);
    mineNext(chain);
    for (let i = 0; i < 12; i++) chain.createTransactionAtRate('A', 'B', 0.005, 5);
    while (chain.memPool.length) mineNext(chain);
    return chain;
  }
  const keyOf = (chain, name) => chain.getParticipantByName(name).publicKey;

  it('names the most one payment can move and refuses one larger than a block', () => {
    const chain = smallCoins();
    expect(chain.calculateBalance(keyOf(chain, 'B'))).toBeGreaterThan(0.06);
    const most = chain.largestSpend(keyOf(chain, 'B'), 'Demo transfer');
    expect(most).toBe(8 * 500_000);
    expect(() => chain.createTransactionAtRate('B', 'C', 0.055, 5)).toThrow('Transaction rejected: too-large');
    expect(chain.memPool).toHaveLength(0);
    const tx = chain.createTransactionAtRate('B', 'C', (most - 20 * BLOCK_SPACE) / 1e8, 20, 'Demo transfer');
    expect(tx.inputs).toHaveLength(8);
    expect(tx.size).toBeLessThanOrEqual(BLOCK_SPACE);
    expect(chain.blockTemplate().included).toEqual([0]);
  });

  it('drops a payment larger than a block, and what spends from it, when an older save is loaded', () => {
    const chain = smallCoins();
    // Before the limit, the mempool took any size.
    chain.acceptToMempool = tx => { chain.memPool.push(tx); chain.revision++; return { success: true }; };
    const stuck = chain.createTransactionAtRate('B', 'C', 0.055, 5);
    expect(stuck.size).toBeGreaterThan(BLOCK_SPACE);
    chain.createTransactionAtRate('C', 'B', chain.calculateBalance(keyOf(chain, 'C')) - 0.001, 5);
    const kept = chain.createTransactionAtRate('Miner', 'C', 0.5, 5);
    expect(chain.memPool).toHaveLength(3);
    const restored = deserializeChain(JSON.parse(JSON.stringify(serializeChain(chain))));
    expect(restored.memPool.map(txidOf)).toEqual([txidOf(kept)]);
    expect(restored.calculateBalance(keyOf(restored, 'B'))).toBeGreaterThan(0.06);
    mineNext(restored);
    expect(restored.memPool).toHaveLength(0);
  });
});

describe('fee rate pricing', () => {
  it('prices a transfer by its size, never below the chosen rate', () => {
    const chain = fundedWallets();
    for (const [rate, reference] of [[1, ''], [5, 'Coffee'], [20, 'x'.repeat(80)]]) {
      const plan = chain.planAtRate('A', 0.01, rate, reference);
      const tx = chain.createTransactionAtRate('A', 'B', 0.01, rate, reference);
      expect(plan.fee).toBe(Math.ceil(rate * plan.size));
      // The estimate assumes the longest signature, so the real transaction is at most a few bytes smaller.
      expect(tx.size).toBeLessThanOrEqual(plan.size);
      expect(plan.size - tx.size).toBeLessThanOrEqual(2);
      expect(rateOf(chain, tx)).toBeGreaterThanOrEqual(rate);
    }
  });
  it('does not round an invalid amount or price an overlong reference', () => {
    const chain = fundedWallets();
    expect(chain.planAtRate('A', 1e-9)).toBeNull();
    expect(chain.previewTransaction('A', 1e-9)).toBeNull();
    expect(chain.planAtRate('A', 1e-8)).toMatchObject({ funded: true, amount: 1 });
    expect(chain.planAtRate('A', 0.01, 5, 'ü'.repeat(41))).toBeNull();
    expect(() => chain.createTransactionAtRate('A', 'B', 1e-9)).toThrow(/8 decimal/);
    expect(chain.memPool).toHaveLength(0);
  });
  it('defaults to the normal rate and previews nothing it cannot fund', () => {
    const chain = fundedWallets();
    expect(chain.planAtRate('A', 0.01).feeRate).toBe(DEFAULT_FEE_RATE);
    expect(chain.planAtRate('A', 0.5, 20)).toMatchObject({ funded: false, feeRate: 20 });
    expect(chain.planAtRate('Nobody', 0.01, 5)).toBeNull();
  });
  it.each([NaN, -1, Infinity])('refuses the fee rate %s and keeps the mempool as it was', rate => {
    const chain = fundedWallets();
    expect(() => chain.createTransactionAtRate('A', 'B', 0.01, rate)).toThrow(/Fee rate/);
    expect(chain.memPool).toHaveLength(0);
  });
  it('refuses a transfer that cannot pay its fee instead of sending it without one', () => {
    const chain = fundedWallets();
    expect(() => chain.createTransactionAtRate('A', 'B', 0.5, 20)).toThrow(/Insufficient funds/);
    expect(chain.memPool).toHaveLength(0);
  });
});

describe('block template', () => {
  it('fills the room with the highest fee per byte first', () => {
    const chain = fundedWallets();
    const low = chain.createTransactionAtRate('A', 'B', 0.01, 1);
    const high = chain.createTransactionAtRate('B', 'C', 0.01, 20);
    const normal = chain.createTransactionAtRate('C', 'A', 0.01, 5);
    const template = chain.blockTemplate(500);
    expect(template.included.map(i => chain.memPool[i])).toEqual([high, normal]);
    expect(template.waiting.map(i => chain.memPool[i])).toEqual([low]);
    expect(template.reasons[chain.memPool.indexOf(low)]).toBe('full');
    expect(template.bytes).toBe(high.size + normal.size);
    expect(template.bytes).toBeLessThanOrEqual(500);
    expect(template.fees).toBe(template.entries[1].fee + template.entries[2].fee);
  });
  it('takes a child only after its parent, and says when the parent is the reason it waits', () => {
    const chain = fundedWallets();
    const parent = chain.createTransactionAtRate('A', 'B', 0.01, 1);
    const child = chain.createTransactionAtRate('A', 'C', 0.01, 20);
    expect(child.inputs.map(input => input.txid)).toContain(txidOf(parent));
    const roomForBoth = chain.blockTemplate(1000);
    expect(roomForBoth.included.map(i => chain.memPool[i])).toEqual([parent, child]);
    const roomForNone = chain.blockTemplate(200);
    expect(roomForNone.included).toEqual([]);
    expect(roomForNone.reasons).toEqual({ 0: 'full', 1: 'parent' });
    const roomForOne = chain.blockTemplate(250);
    expect(roomForOne.included.map(i => chain.memPool[i])).toEqual([parent]);
    expect(roomForOne.reasons).toEqual({ 1: 'full' });
  });
  it('lets a child with a high fee pull its cheap parent ahead of others (child pays for parent)', () => {
    const chain = fundedWallets();
    const normalB = chain.createTransactionAtRate('B', 'C', 0.01, 5);
    const normalC = chain.createTransactionAtRate('C', 'B', 0.01, 5);
    const parent = chain.createTransactionAtRate('A', 'B', 0.01, 1);
    const child = chain.createTransactionAtRate('A', 'C', 0.01, 20);
    // Room for two: the parent alone (1 sat/B) would lose to both normal transfers, its package with the child wins.
    const template = chain.blockTemplate(460);
    expect(template.included.map(i => chain.memPool[i])).toEqual([parent, child]);
    // Both pay 5 sat/B nominally; a signature one byte shorter decides their order, so compare the set.
    expect([...template.waiting].sort((a, b) => a - b).map(i => chain.memPool[i])).toEqual([normalB, normalC]);
    expect(Object.values(template.reasons)).toEqual(['full', 'full']);
    // Room for three: the package first, then one normal transfer.
    const roomForThree = chain.blockTemplate(700).included.map(i => chain.memPool[i]);
    expect(roomForThree.slice(0, 2)).toEqual([parent, child]);
    expect([normalB, normalC]).toContain(roomForThree[2]);
    expect(roomForThree).toHaveLength(3);
  });
  it('ranks a child by its package: a cheap parent drags a good child below a plain transfer', () => {
    const chain = fundedWallets();
    const plain = chain.createTransactionAtRate('B', 'C', 0.01, 4);
    const parent = chain.createTransactionAtRate('A', 'B', 0.01, 1);
    const child = chain.createTransactionAtRate('A', 'C', 0.01, 5);
    // The child pays 5 sat/B, its package with the parent only about 3: the plain 4 sat/B transfer goes first.
    const template = chain.blockTemplate(460);
    expect(template.included.map(i => chain.memPool[i])).toEqual([plain, parent]);
    expect(template.reasons[chain.memPool.indexOf(child)]).toBe('full');
  });
  it('mines what fits into a block of at most MAX_BLOCK_BYTES and keeps the rest for the next', () => {
    const chain = fundedWallets();
    const sent = Array.from({ length: 8 }, (_, i) => chain.createTransactionAtRate(['A', 'B', 'C'][i % 3], ['B', 'C', 'A'][i % 3], 0.01, [1, 2, 5, 10, 20][i % 5], 'Demo transfer'));
    const template = chain.blockTemplate();
    expect(template.space).toBe(BLOCK_SPACE);
    expect(template.included.length).toBeGreaterThan(0);
    expect(template.waiting.length).toBeGreaterThan(0);
    const { candidate, block } = mineNext(chain);
    expect(candidate.transactions.slice(1)).toEqual(template.included.map(i => sent[i]));
    expect(candidate.transactions[0].outputs[0].value).toBe(candidate.subsidy + template.fees);
    const blockBytes = 80 + 1 + block.transactions.reduce((sum, tx) => sum + tx.size, 0);
    expect(blockBytes).toBeLessThanOrEqual(MAX_BLOCK_BYTES);
    expect(chain.isChainValid()).toBe(true);
    expect(chain.memPool).toEqual(sent.filter((_, i) => template.waiting.includes(i)));
    while (chain.memPool.length) mineNext(chain);
    expect(chain.isChainValid()).toBe(true);
    expect(chain.blockArray.flatMap(b => b.transactions).filter(tx => sent.includes(tx))).toHaveLength(sent.length);
  });
});
