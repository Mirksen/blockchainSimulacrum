// @vitest-environment jsdom
// How much work one action takes, counted and never timed: a chain four times as long must not
// make an action, a start or a page four times as heavy. These stand for: every block hashed
// again on every action, every signature checked again on every start, all coins read once per
// wallet, the whole chain inspected at every move of a slider.
import CryptoJS from 'crypto-js/core.js';
import 'crypto-js/sha256.js';
import { act, cleanup, render } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { Blockchain, createBlockchain } from '../../lib/blockchain';
import { BLOCK_SPACE, selectPayments } from '../../lib/blockTemplate';
import { CHAIN_KEY, serializeChain } from '../../lib/chainStore';
import { runSearch } from '../../lib/powSearch';
import { Transaction } from '../../lib/tx/transaction';
import { createTestClock, createWorkbenchSession } from '../../lib/workbenchSession';
import { buildBlockViews, healthSummary } from '../../components/workbench/blockView';
import { chainEventsOf, keyFiguresOf, repairOf } from '../../components/workbench/workbenchModel';
import { mineNext } from './mining';

vi.mock('../../lib/wallet', async original => ({ ...await original(), deriveWallet: (await import('./random')).quickWallet }));
vi.mock('../../lib/secp256k1', async original => (await import('./random')).remembered(await original()));
vi.mock('../../components/workbench/LeaderboardTicker', () => ({ LeaderboardTicker: () => null }));
// A slow machine may take its time: nothing here depends on speed.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const SHORT = 25;
const LONG = 100;

// A chain of `blocks` blocks with a payment in every second one, `wallets` wallets besides the miner.
function chainOf(blocks, { wallets = 3 } = {}) {
  const names = Array.from({ length: wallets }, (_, i) => `Wallet${i}`);
  const chain = createBlockchain({ miningDifficulty: 1, participants: ['MinerA', 'MinerB', ...names], miners: ['MinerA', 'MinerB'] });
  for (let height = 1; height <= blocks; height++) {
    mineNext(chain, { miner: chain.participants[height % 2], sample: { attempts: 16, ms: 9000, pause: 0 } });
    if (height % 2) chain.createTransactionAtRate(chain.participants[height % 2].name, names[height % wallets], 0.01, 5);
  }
  chain.createTransactionAtRate('MinerA', 'Wallet0', 0.01, 5);
  return chain;
}

// Every SHA-256 of the app ends in this function of its library, one call for 64 bytes.
const compressions = vi.spyOn(CryptoJS.algo.SHA256, '_doProcessBlock');
const signatures = vi.spyOn(Transaction.prototype, 'verifyInput');
afterAll(() => { compressions.mockRestore(); signatures.mockRestore(); });
const counted = (spy, work) => { const before = spy.mock.calls.length; work(); return spy.mock.calls.length - before; };

// Counts how often somebody reads the payments of a block that is already in the chain.
function visitsTo(chain) {
  let visits = 0;
  for (const block of chain.blockArray) {
    const { transactions } = block;
    Object.defineProperty(block, 'transactions', { configurable: true, enumerable: true, get() { visits++; return transactions; } });
  }
  return () => visits;
}

describe('a question about coins', () => {
  // The coins are known after the first answer: nobody walks the chain for the next one.
  const ASKED = {
    ledger: () => [], coinsOf: key => [key], calculateBalance: key => [key], calculateConfirmedBalance: key => [key], getAllBalances: () => [], largestSpend: key => [key],
    previewTransaction: () => ['MinerA', 0.02], planAtRate: () => ['MinerA', 0.02], createTransactionAtRate: () => ['MinerA', 'Wallet1', 0.02, 5], createTransaction: () => ['MinerA', 'Wallet1', 0.02, 0.0001], blockTemplate: () => []
  };

  it.each(Object.entries(ASKED))('%s reads no block again', (name, args) => {
    const chain = chainOf(SHORT);
    chain.ledger();
    const visits = visitsTo(chain), pending = chain.memPool.length;
    const answer = chain[name](...args(chain.participants[0].publicKey));
    expect(answer).toBeDefined();
    expect(chain.memPool).toHaveLength(pending + (name.startsWith('createTransaction') ? 1 : 0));
    expect(visits()).toBe(0);
  });
});

describe('an action of the session', () => {
  // One call of every action on a valid chain; the search itself is not counted.
  const CALLS = {
    mine: () => [], startDemo: () => [], remine: s => [s.blocks.length - 1], pause: () => [], setAutoMine: () => [false], setAutoTransact: () => [false],
    followPayment: s => [s.memPool[0].createHash()], predictPayment: s => [s.memPool[0].createHash(), s.blocks.length, true], createTransaction: () => ['MinerA', 'Wallet1', 0.02, 'Invoice 7', 5],
    setDifficulty: () => [2], resumeAdjustment: () => [], setHalvingInterval: () => [50], setTargetBlockTime: () => [20], tamper: s => [s.blocks.length - 1, 0, 1], undo: s => [s.blocks.length - 1],
    createWallet: () => ['Extra'], createMiner: () => ['MinerC'], renameMiner: () => ['MinerA', 'Renamed'], backMiner: () => ['MinerB'], toggleMiner: () => ['MinerB'], setMinerShare: () => ['MinerA', 30],
    setSlowMotion: () => [true], setSigner: () => [null], reset: () => [{}]
  };
  // What each one needs before it can do its work.
  const FIRST = { predictPayment: ['followPayment'], undo: ['tamper'] };
  const REFUSED = ['startDemo', 'resumeAdjustment'];
  const saved = {};
  beforeAll(() => { for (const blocks of [SHORT, LONG]) saved[blocks] = JSON.stringify(chainOf(blocks).toSaved()); });

  async function workOf(name, blocks) {
    const clock = createTestClock();
    const chain = Blockchain.fromSaved(JSON.parse(saved[blocks]));
    let searching = 0;
    const search = async options => {
      const before = compressions.mock.calls.length;
      const result = await runSearch({ ...options, control: { ...options.control, slow: false }, yieldControl: () => new Promise(resolve => clock.setTimeout(resolve, 0)) }, { mode: 'inline' });
      searching += compressions.mock.calls.length - before;
      return result;
    };
    const session = createWorkbenchSession({ chain, search, clock });
    for (const first of FIRST[name] ?? []) session.actions[first](...CALLS[first](session.getSnapshot()));
    const visits = visitsTo(chain);
    const args = CALLS[name](session.getSnapshot());
    const before = visits();
    const [hashed, checked] = [compressions.mock.calls.length, signatures.mock.calls.length];
    const answer = session.actions[name](...args);
    await clock.advance(1000);
    const { ok } = await answer;
    session.dispose();
    return { ok, hashes: compressions.mock.calls.length - hashed - searching, signatures: signatures.mock.calls.length - checked, visits: visits() - before };
  }

  it('has a call for every action', () => {
    expect(Object.keys(createWorkbenchSession({ chain: chainOf(2) }).actions).sort()).toEqual(Object.keys(CALLS).sort());
  });

  it.each(Object.keys(CALLS))('%s hashes and checks no more on a longer chain', async name => {
    const [short, long] = [await workOf(name, SHORT), await workOf(name, LONG)];
    expect([short.ok, long.ok]).toEqual(REFUSED.includes(name) ? [false, false] : [true, true]);
    // A few more bytes in a block's coins may take one more round of the hash.
    expect(long.hashes).toBeLessThanOrEqual(short.hashes + 12);
    expect(long.signatures).toBeLessThanOrEqual(short.signatures + 2);
  });

  it('does not read the blocks when only a setting changes', async () => {
    const settings = ['pause', 'setAutoMine', 'setAutoTransact', 'setHalvingInterval', 'setTargetBlockTime', 'setMinerShare', 'toggleMiner', 'backMiner', 'setSlowMotion', 'setDifficulty'];
    for (const name of settings) expect((await workOf(name, LONG)).visits, name).toBeLessThanOrEqual((await workOf(name, SHORT)).visits + 5);
  });
});

describe('opening a save', () => {
  it('does not check the signatures in its blocks again', () => {
    const checksOf = blocks => {
      const saved = JSON.parse(JSON.stringify(chainOf(blocks).toSaved()));
      expect(saved.blocks.reduce((sum, block) => sum + block.transactions.length - 1, 0)).toBeGreaterThan(blocks / 3);
      return counted(signatures, () => Blockchain.fromSaved(saved));
    };
    expect(checksOf(4 * SHORT)).toBeLessThanOrEqual(checksOf(SHORT) + 2);
  });
});

describe('a view of the whole chain', () => {
  // Counts every read of a field, at any depth.
  function readsOf(value, read) {
    let reads = 0;
    const known = new WeakMap();
    const watched = target => {
      if (target === null || typeof target !== 'object') return target;
      if (!known.has(target)) known.set(target, new Proxy(target, { get(object, key) {
        if (typeof key === 'string') reads++;
        const found = Reflect.get(object, key);
        const fixed = Object.getOwnPropertyDescriptor(object, key);
        return typeof found === 'function' || (fixed && !fixed.configurable && !fixed.writable) ? found : watched(found);
      } }));
      return known.get(target);
    };
    read(watched(value));
    return reads;
  }
  const VIEWS = { buildBlockViews, chainEventsOf, keyFiguresOf, repairs: ({ blockStatus, tamperedEdits }) => repairOf(blockStatus, tamperedEdits), health: snapshot => healthSummary(snapshot.views) };

  it.each(Object.entries(VIEWS))('%s reads twice as much from twice the chain, not more', (_name, read) => {
    const readsAt = (blocks, wallets) => {
      const { blocks: views, blockStatus, participants, tamperedEdits, ...rest } = createWorkbenchSession({ chain: chainOf(blocks, { wallets }) }).getSnapshot();
      // Plain copies: a frozen list cannot be watched. An edit in every fifth block.
      const plain = { ...rest, views: [], participants: participants.map(p => ({ scriptPubKey: p.scriptPubKey, name: p.name, colorKey: p.colorKey })), blockStatus: blockStatus.map(check => ({ ...check })),
        blocks: views.map(block => ({ ...block, transactions: block.transactions.map(tx => ({ isCoinbase: tx.isCoinbase, outputs: tx.outputs.map(output => ({ ...output })) })) })),
        tamperedEdits: [...tamperedEdits, ...views.flatMap((_, index) => (index % 5 ? [] : [{ blockIndex: index, txIndex: 0, from: 1, to: 2 }]))] };
      plain.views = buildBlockViews(plain).map(view => ({ ...view }));
      return readsOf(plain, read);
    };
    expect(readsAt(80, 12)).toBeLessThanOrEqual(2.2 * readsAt(40, 6) + 20);
  });

  it('the balances read every coin once, however many wallets there are', () => {
    const readsAt = (blocks, wallets) => {
      const chain = chainOf(blocks, { wallets });
      let reads = 0;
      const watch = object => { const { scriptPubKey } = object; Object.defineProperty(object, 'scriptPubKey', { get() { reads++; return scriptPubKey; } }); };
      const coins = [...chain.ledger().confirmed.values()];
      for (const coin of [...coins, ...chain.participants]) watch(coin);
      chain.getAllBalances();
      return { reads, elements: coins.length + chain.participants.length };
    };
    const [few, many] = [readsAt(40, 6), readsAt(80, 12)];
    expect(many.elements).toBeGreaterThan(1.8 * few.elements);
    expect(many.reads).toBeLessThanOrEqual(2.2 * few.reads + 10);
  });
});

describe('payments that spend each other', () => {
  // Each pair spends both payments of the pair before it: twenty pairs are a million ways back to
  // the first one. Whoever remembers where it has been takes forty steps.
  it('the choice for the next block visits each of them once', () => {
    const PAIRS = 20;
    let reads = 0;
    const payments = Array.from({ length: 2 * PAIRS }, (_, index) => {
      const pair = 2 * Math.floor(index / 2), parents = pair ? [pair - 2, pair - 1] : [];
      return { size: 1, fee: index + 1, valid: true, get parents() { return new Proxy(parents, { get: (list, key) => { reads++; if (reads > 1e5) throw new Error('more than 100,000 steps'); return Reflect.get(list, key); } }); } };
    });
    const { included, waiting } = selectPayments(payments);
    expect([included.length, waiting.length]).toEqual([2 * PAIRS, 0]);
  });

  // One long chain of payments, of which only the first few fit into the block: whoever walks back
  // to the start for each of them takes four times as many steps for twice as many payments.
  it.each([1, 5])('twice as many of them behind each other are twice the work, with room for %i', room => {
    const steps = count => {
      let reads = 0;
      const size = Math.floor(BLOCK_SPACE / room);
      const payments = Array.from({ length: count }, (_, index) => ({ size, fee: 1, valid: true, parents: new Proxy(index ? [index - 1] : [], { get: (list, key) => { if (key === '0') reads++; return Reflect.get(list, key); } }) }));
      const { included, waiting } = selectPayments(payments);
      expect([included.length, waiting.length]).toEqual([room, count - room]);
      return reads;
    };
    const few = steps(120);
    expect(few).toBeGreaterThan(0);
    expect(steps(240)).toBeLessThanOrEqual(2.2 * few + 10);
  });
});

describe('the page of a long chain', () => {
  const sizeAt = async (blocks, edited) => {
    localStorage.clear();
    localStorage.setItem('proofofwork-start', 'play');
    localStorage.setItem('proofofwork-step-by-step', '1');
    localStorage.setItem('proofofwork-panorama-intro', 'hide');
    const chain = chainOf(blocks);
    if (edited) chain.tamperTransaction(2, 0, 1);
    localStorage.setItem(CHAIN_KEY, JSON.stringify(serializeChain(chain)));
    // Every payment that is read for the page: who pays whom, how much, for which fee.
    let read = 0;
    const { describer } = Blockchain.prototype;
    const watched = vi.spyOn(Blockchain.prototype, 'describer').mockImplementation(function () { const describe = describer.call(this); return tx => { read++; return describe(tx); }; });
    render(<App />);
    await act(async () => { await vi.dynamicImportSettled(); });
    expect(document.body.textContent).toContain(`#${blocks}`);
    const size = document.querySelectorAll('*').length;
    cleanup();
    watched.mockRestore();
    return { size, read };
  };

  it.each([['valid', false], ['edited', true]])('has as many elements as that of a short one, and reads as many payments: %s', async (_name, edited) => {
    await sizeAt(40, edited); // The first page also loads the parts that come on demand.
    const [short, long] = [await sizeAt(40, edited), await sizeAt(160, edited)];
    expect(short.size).toBeGreaterThan(500);
    expect(long.size).toBeLessThanOrEqual(short.size + 100);
    expect(short.read).toBeGreaterThan(10);
    expect(long.read, 'payments read for the page').toBeLessThanOrEqual(short.read + 12);
  });
});
