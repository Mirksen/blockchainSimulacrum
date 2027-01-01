import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BLOCK_SPACE, createBlockchain } from '../lib/blockchain';
import { AUTO_MINE_MS, AUTO_TRANSACT_MS, createTestClock, createWorkbenchSession, inlineSearch, memoryStore } from '../lib/workbenchSession';

// The workbench session through its interface: a test clock drives the races and the
// Auto-mine and Auto-transact timers, an in-memory store keeps the saved chain.
const fixture = vi.hoisted(() => ({ wallet: 0 }));
vi.mock('../lib/wallet', async importOriginal => ({ ...await importOriginal(), deriveWallet: () => {
  const privateKey = new Uint8Array(32);
  privateKey[31] = ++fixture.wallet;
  return { privateKey, seedPhrase: 'synthetic wallet fixture' };
} }));
vi.mock('../lib/telemetry', async importOriginal => ({ ...await importOriginal(), telemetry: { track: vi.fn(), reportError: vi.fn() } }));

const config = { participants: ['Miner One', 'Miner Two', 'Wallet Three'], miners: ['Miner One', 'Miner Two'], miningDifficulty: 1, halvingEvent: 21 };
const sessions = [];
function start({ store = memoryStore(), ...options } = {}) {
  const clock = createTestClock(1_000);
  const session = createWorkbenchSession({ config, clock, store, search: inlineSearch(clock), ...options });
  sessions.push(session);
  const published = [];
  session.subscribe((events, snapshot) => published.push({ events, snapshot, at: clock.now() }));
  return { clock, store, session, actions: session.actions, published, now: () => session.getSnapshot() };
}
// One race to its end: the search only moves when the clock does.
async function finish(clock, pending) {
  await clock.advance(0);
  return pending;
}
const typesOf = outcome => outcome.events.map(event => event.type);

beforeEach(() => { fixture.wallet = 0; vi.spyOn(Math, 'random').mockReturnValue(0.5); });
afterEach(() => { for (const session of sessions.splice(0)) session.dispose(); vi.restoreAllMocks(); });

describe('following a payment', () => {
  it('pins exactly one payment, even across a rename, another send, a cancelled race and subsequent blocks', async () => {
    const { actions, clock, now, store } = start();
    const winner = (await finish(clock, actions.mine())).events[0].winner;
    const id = actions.createTransaction(winner, 'Wallet Three', 0.1, 'first', 1).tx.createHash();
    expect(now().followedPayment).toMatchObject({ txid: id, blockIndex: null, valid: true });
    const save = vi.spyOn(store, 'save');
    expect(actions.followPayment(id).ok).toBe(true);
    expect(actions.followPayment('unknown').ok).toBe(false);
    expect(actions.predictPayment(id, 2, true).ok).toBe(true);
    expect(save).not.toHaveBeenCalled();
    const second = actions.createTransaction(winner, 'Wallet Three', 0.1, 'second', 20).tx;
    expect(second.createHash()).not.toBe(id);
    actions.renameMiner(winner, 'Ada');
    expect(now().followedPayment.transaction).toMatchObject({ txid: id, from: 'Ada', to: 'Wallet Three' });
    expect(now().followedPayment.group.map(tx => tx.txid)).toEqual([id, second.createHash()]);
    const race = actions.mine();
    actions.pause();
    await finish(clock, race);
    expect(now().followedPayment).toMatchObject({ blockIndex: null, lastWait: null });
    await finish(clock, actions.mine());
    expect(now().followedPayment).toMatchObject({ blockIndex: 2, txid: id, valid: true,
      prediction: { height: 2, included: true }, selection: { reason: null, count: 2, related: [second.createHash()] } });
    expect(actions.predictPayment(id, 2, false).ok).toBe(false);
    expect(now().followedPayment.group.map(tx => tx.txid)).toEqual([id, second.createHash()]);
    await finish(clock, actions.mine());
    expect(now().followedPayment.blockIndex).toBe(2);
    expect(now().blocks[2].transactions[1].createHash()).toBe(id);
    expect(actions.tamper(3, 0, 1).ok).toBe(true);
    expect(now().followedPayment.valid).toBe(true);
    actions.undo(3);
    expect(actions.tamper(1, 0, 1).ok).toBe(true);
    expect(now().followedPayment.valid).toBe(false);
    actions.undo(1);
    expect(now().followedPayment.valid).toBe(true);
    expect(actions.tamper(2, 1, 0.2).ok).toBe(true);
    expect(now().followedPayment).toEqual({ txid: id, missing: true });
    actions.undo(2);
    expect(now().followedPayment.transaction.txid).toBe(id);
    expect(start({ store }).now().followedPayment).toBeNull();
    actions.reset();
    expect(now().followedPayment).toBeNull();
  });

  it('keeps the previous wait separate from the next proposal and the actual confirmation', async () => {
    const { actions, clock, now } = start();
    const winner = (await finish(clock, actions.mine())).events[0].winner;
    for (let i = 0; i < 6; i++) expect(actions.createTransaction(winner, 'Wallet Three', 0.05, '', 5).ok).toBe(true);
    const { txid, selection } = now().followedPayment;
    expect(selection.reason).toBe('full');
    expect(selection.free).toBeLessThan(selection.size);
    const race = actions.mine();
    expect(actions.followPayment(txid).ok).toBe(true);
    expect(actions.predictPayment(txid, 2, false).ok).toBe(true);
    await finish(clock, race);
    expect(now().followedPayment).toMatchObject({ txid, blockIndex: null, lastWait: { height: 2, selection },
      selection: { reason: null }, prediction: { height: 2, included: false } });
    expect(actions.predictPayment(txid, 2, true).ok).toBe(false);
    expect(actions.predictPayment(txid, 3, true).ok).toBe(false);
    await finish(clock, actions.mine());
    expect(now().followedPayment).toMatchObject({ txid, blockIndex: 3, lastWait: { height: 2, selection } });
    expect(actions.followPayment(null).ok).toBe(true);
    expect(now().followedPayment).toBeNull();
  });
});

describe('a payment sent while a block is searched', () => {
  const payments = block => block.transactions.slice(1).map(tx => tx.createHash());
  async function searching() {
    const world = start();
    const winner = (await finish(world.clock, world.actions.mine())).events[0].winner;
    const early = world.actions.createTransaction(winner, 'Wallet Three', 0.1, 'early', 1).tx.createHash();
    const race = world.actions.mine();
    // It pays much more, and still comes too late for this block.
    const late = world.actions.createTransaction(winner, 'Wallet Three', 0.1, 'late', 20).tx.createHash();
    return { ...world, winner, early, race, late };
  }
  const reasonOf = ({ memPool, blockTemplate }, id) => blockTemplate.reasons[memPool.findIndex(tx => tx.createHash() === id)];

  it('leaves that block as it is and goes into the next one', async () => {
    const { clock, actions, now, early, race, late, store } = await searching();
    expect(now().run.kind).toBe('mining');
    expect(now().blockTemplate.included.map(index => now().memPool[index].createHash())).toEqual([early]);
    expect(reasonOf(now(), late)).toBe('late');
    expect(store.load().memPool.map(tx => tx.createHash())).toEqual([early, late]);
    expect(actions.followPayment(late).ok).toBe(true);
    await finish(clock, race);
    expect(payments(now().blocks[2])).toEqual([early]);
    expect(now().followedPayment).toMatchObject({ blockIndex: null, selection: { reason: null }, lastWait: { height: 2, selection: { reason: 'late' } } });
    expect(now().lastRound).toMatchObject({ index: 2, manualTxid: late });
    await finish(clock, actions.mine());
    expect(payments(now().blocks[3])).toEqual([late]);
    expect(now().chainValid).toBe(true);
  });

  it('has its chance at once when the search is paused', async () => {
    const { clock, actions, now, race, early, late } = await searching();
    expect(actions.pause().snapshot.blockTemplate.reasons).toEqual({});
    await finish(clock, race);
    await finish(clock, actions.mine());
    // It spends the change of the early one, so its fee takes both along.
    expect(payments(now().blocks[2])).toEqual([early, late]);
    expect(now().memPool).toEqual([]);
  });

  it('stays out of it also when every nonce was tried and the search begins anew', async () => {
    const clock = createTestClock(1_000);
    const headers = [];
    const search = options => {
      headers.push(options.entrants[0].header);
      if (headers.length !== 2) return inlineSearch(clock)(options);
      return new Promise(resolve => clock.setTimeout(() => resolve({ status: 'exhausted', attempts: 1, entrants: {} }), 10));
    };
    const session = createWorkbenchSession({ config, clock, store: memoryStore(), search });
    sessions.push(session);
    const { winner } = (await finish(clock, session.actions.mine())).events[0];
    const race = session.actions.mine();
    session.actions.createTransaction(winner, 'Wallet Three', 0.1, 'late', 20);
    await clock.advance(20);
    expect((await race).ok).toBe(true);
    expect(headers).toHaveLength(3);
    expect(headers[2]).not.toBe(headers[1]);
    expect(payments(session.getSnapshot().blocks[2])).toEqual([]);
    expect(session.getSnapshot().memPool).toHaveLength(1);
  });

  it('waits for the next block like any other while an old block is mined again', async () => {
    const { clock, actions, now } = start();
    const { winner } = (await finish(clock, actions.mine())).events[0];
    expect(actions.tamper(1, 0, 1).ok).toBe(true);
    const race = actions.remine(1);
    expect(now().run.kind).toBe('remining');
    expect(actions.createTransaction(winner, 'Wallet Three', 0.1).ok).toBe(true);
    expect(now().blockTemplate.reasons).toEqual({});
    await finish(clock, race);
    expect(now().chainValid).toBe(true);
    expect(now().memPool).toHaveLength(1);
    await finish(clock, actions.mine());
    expect(payments(now().blocks[2])).toHaveLength(1);
  });
});

it('changes miner shares without walking history, but refreshes names and edited blocks', async () => {
  const chain = createBlockchain(config);
  const { clock, actions, now } = start({ chain, store: null });
  await finish(clock, actions.mine());
  const before = now();
  const reward = before.blocks[1].transactions[0];
  const winner = before.describeTx(reward).to;
  const inspect = vi.spyOn(chain, 'inspectBlocks');
  const describe = vi.spyOn(chain, 'describer');
  expect(actions.setMinerShare('Miner One', 70).ok).toBe(true);
  expect(now().participants[0].hashpower).toBe(70);
  expect(inspect).not.toHaveBeenCalled();
  expect(describe).not.toHaveBeenCalled();
  expect(now().blocks).toBe(before.blocks);
  expect(actions.renameMiner(winner, 'Ada').ok).toBe(true);
  expect(now().describeTx(reward).to).toBe('Ada');
  actions.tamper(1, 0, 1);
  expect(now().chainValid).toBe(false);
  expect(now().describeTx(reward).amount).toBe(1);
  actions.undo(1);
  expect(now().chainValid).toBe(true);
  expect(now().describeTx(reward).amount).toBe(before.describeTx(reward).amount);
  actions.reset();
  expect(now().blocks).toHaveLength(1);
});

describe('Auto-mine', () => {
  it('starts the next race after the interval when a block is found, and not before', async () => {
    const { clock, actions, published, now } = start();
    actions.setAutoMine(true);
    const first = await finish(clock, actions.mine());
    expect(first.ok).toBe(true);
    expect(typesOf(first)).toEqual(['block-accepted']);
    expect(now()).toMatchObject({ run: { kind: 'idle' }, repeating: true });
    expect(now().blocks).toHaveLength(2);
    const found = clock.now();
    await clock.advance(AUTO_MINE_MS - 1);
    expect(now().blocks).toHaveLength(2);
    expect(published.some(entry => entry.snapshot.run.kind === 'mining' && entry.snapshot.run.index === 2)).toBe(false);
    await clock.advance(1);
    const next = published.find(entry => entry.snapshot.run.kind === 'mining' && entry.snapshot.run.index === 2);
    expect(next?.at).toBe(found + AUTO_MINE_MS);
    expect(now().blocks).toHaveLength(3);
    expect(now().repeating).toBe(true);
  });

  it('Play without Auto-mine mines one block and ends the run', async () => {
    const { clock, actions, now } = start();
    expect((await finish(clock, actions.mine())).ok).toBe(true);
    expect(now()).toMatchObject({ run: { kind: 'idle' }, repeating: false });
    await clock.advance(10 * AUTO_MINE_MS);
    expect(now().blocks).toHaveLength(2);
    expect(clock.pending()).toBe(0);
  });

  it('switched off during a block lets the block finish and starts no further race', async () => {
    const { clock, actions, now } = start();
    actions.setAutoMine(true);
    const pending = actions.mine();
    actions.setAutoMine(false);
    expect(now().run.kind).toBe('mining');
    expect((await finish(clock, pending)).ok).toBe(true);
    await clock.advance(10 * AUTO_MINE_MS);
    expect(now().blocks).toHaveLength(2);
  });
});

describe('cancel', () => {
  it('Pause stops the running race; nothing it would find changes the chain', async () => {
    const { clock, actions, now } = start();
    actions.setAutoMine(true);
    const pending = actions.mine();
    expect(now().run).toEqual({ kind: 'mining', index: 1 });
    actions.pause();
    expect(now()).toMatchObject({ run: { kind: 'idle' }, repeating: false, settings: { autoMine: true } });
    const outcome = await finish(clock, pending);
    expect(outcome).toMatchObject({ ok: false, reason: 'aborted', events: [] });
    await clock.advance(10 * AUTO_MINE_MS);
    expect(now().blocks).toHaveLength(1);
    expect(now().error).toBe('');
  });

  it('Pause between automatic blocks clears the scheduled race', async () => {
    const { clock, actions, now } = start();
    actions.setAutoMine(true);
    await finish(clock, actions.mine());
    expect(clock.pending()).toBe(1);
    actions.pause();
    expect(clock.pending()).toBe(0);
    await clock.advance(10 * AUTO_MINE_MS);
    expect(now().blocks).toHaveLength(2);
  });
});

describe('the last round', () => {
  it('is set in the commit that ends the race, with each miner\'s final progress', async () => {
    const { clock, actions, published } = start();
    const outcome = await finish(clock, actions.mine());
    const [accepted] = outcome.events;
    const end = published.find(entry => entry.snapshot.blocks.length === 2);
    expect(end.snapshot.run.kind).toBe('idle');
    expect(end.snapshot.lastRound).toMatchObject({ index: 1, winner: accepted.winner, nonce: accepted.block.nonce, difficulty: 1 });
    expect(Object.keys(end.snapshot.lastRound.perMiner)).toEqual(['Miner One', 'Miner Two']);
    expect(end.snapshot.lastRound.attempts).toBe(end.snapshot.progress.total.iterations);
    expect(outcome.snapshot.lastRound).toBe(end.snapshot.lastRound);
  });
});

describe('renaming a miner', () => {
  it('is refused during a race and afterwards moves backing, last round and progress to the new name', async () => {
    const { clock, actions, now } = start();
    actions.toggleMiner('Miner Two'); // Only Miner One races, so the winner is known.
    actions.backMiner('Miner One');
    const pending = actions.mine();
    expect(actions.renameMiner('Miner One', 'Quill')).toMatchObject({ ok: false, reason: 'busy', error: 'Wait until the current block is found.' });
    expect(now().participants.map(p => p.name)).toEqual(['Miner One', 'Miner Two', 'Wallet Three']);
    expect((await finish(clock, pending)).events[0]).toMatchObject({ winner: 'Miner One', backedWon: true });
    const renamed = actions.renameMiner('Miner One', 'Quill');
    expect(renamed).toMatchObject({ ok: true, events: [{ type: 'miner-renamed', from: 'Miner One', to: 'Quill' }] });
    expect(now()).toMatchObject({ backedMiner: 'Quill', raceWinner: 'Quill', lastRound: { winner: 'Quill' } });
    expect(Object.keys(now().lastRound.perMiner)).toEqual(['Quill']);
    expect(Object.keys(now().progress.perMiner)).toEqual(['Quill']);
    // The backing that counts for the next race follows the rename.
    expect((await finish(clock, actions.mine())).events[0]).toMatchObject({ winner: 'Quill', backedWon: true });
  });
});

describe('run kinds', () => {
  it('tells the demo, a new block and a re-mine apart, and a re-mine leaves the run alone', async () => {
    const { clock, actions, now } = start();
    const demo = actions.startDemo();
    expect(now().run).toEqual({ kind: 'setup', index: 1 });
    expect((await finish(clock, demo)).events[0]).toMatchObject({ type: 'block-accepted', index: 1, demo: true });
    const block = actions.mine();
    expect(now().run).toEqual({ kind: 'mining', index: 2 });
    expect((await finish(clock, block)).events[0]).toMatchObject({ type: 'block-accepted', index: 2, demo: false });
    const tampered = actions.tamper(1, 0, 1);
    expect(tampered.events).toEqual([expect.objectContaining({ type: 'block-tampered', blockIndex: 1, applied: true, newest: false })]);
    expect(now().chainValid).toBe(false);
    actions.setAutoMine(true);
    const repair = actions.remine(1);
    expect(now().run).toEqual({ kind: 'remining', index: 1 });
    const remined = await finish(clock, repair);
    expect(remined.events).toEqual([expect.objectContaining({ type: 'block-remined', blockIndex: 1, hashesAndLinksValid: false, chainValid: false })]);
    expect(now()).toMatchObject({ run: { kind: 'idle' }, repeating: false, lastRound: { index: 1 } });
    expect(clock.pending()).toBe(0);
  });

  it('refuses a second race while one runs, whatever its kind', async () => {
    const { clock, actions } = start();
    const block = actions.mine();
    expect(await actions.remine(1)).toMatchObject({ ok: false, reason: 'busy' });
    expect(await actions.startDemo()).toMatchObject({ ok: false, reason: 'busy' });
    await finish(clock, block);
  });
});

describe('saving', () => {
  it('saves after every change of the chain, and only then', async () => {
    const { clock, store, actions, now } = start();
    const saves = () => store.saves;
    expect(saves()).toBe(0);
    actions.createWallet('Dana7');
    expect(saves()).toBe(1);
    expect(store.saved.participants.map(p => p.name)).toContain('Dana7');
    await finish(clock, actions.mine());
    expect(saves()).toBe(2);
    expect(store.saved.blocks).toHaveLength(1); // The saved form leaves out genesis.
    actions.setAutoMine(true);
    actions.setAutoMine(false);
    actions.backMiner('Miner One');
    actions.setSlowMotion(true);
    expect(saves()).toBe(2);
    actions.tamper(1, 0, 1);
    actions.undo(1);
    actions.setDifficulty(2);
    actions.setTargetBlockTime(20);
    expect(saves()).toBe(6);
    expect(now().saveState).toBe('saved');
    actions.reset();
    expect(saves()).toBe(7);
    expect(store.saved.blocks).toHaveLength(0);
  });

  it('starts the next session from the saved chain', async () => {
    const first = start();
    await finish(first.clock, first.actions.mine());
    const second = start({ store: first.store });
    expect(second.now().restored).toBe(true);
    expect(second.now().blocks.map(block => block.hash)).toEqual(first.now().blocks.map(block => block.hash));
  });
});

describe('slow motion', () => {
  // It is there to look at. Read for a while, it once made the miners seem so slow that the difficulty check
  // hardly raised a target that was far too easy (a sixteenth of what the miners could do).
  it('is part of the time of a block, but no search time for the difficulty check', async () => {
    const waits = clock => (options => new Promise(resolve => { clock.setTimeout(() => resolve(inlineSearch(clock)(options)), 40_000); }));
    const chain = createBlockchain(config);
    const clock = createTestClock(1_000);
    const session = createWorkbenchSession({ config, clock, store: null, chain, search: waits(clock) });
    sessions.push(session);
    const race = session.actions.mine();
    await clock.advance(1_000);
    session.actions.setSlowMotion(true);
    await clock.advance(30_000);
    session.actions.setSlowMotion(false);
    await clock.advance(9_000);
    expect((await race).ok).toBe(true);
    expect(chain.samples).toEqual([{ attempts: expect.any(Number), ms: 10_000, pause: 0 }]);
    expect(chain.blockArray[1].seconds).toBe(40);
  });
});

describe('Auto-transact', () => {
  it('refills only an empty mempool, after its interval', async () => {
    const { clock, actions, now } = start();
    await finish(clock, actions.startDemo());
    const waiting = now().memPool.length;
    expect(waiting).toBe(2);
    actions.setAutoTransact(true);
    await clock.advance(10 * AUTO_TRANSACT_MS);
    expect(now().memPool).toHaveLength(waiting);
    await finish(clock, actions.mine());
    expect(now().memPool).toHaveLength(0);
    await clock.advance(AUTO_TRANSACT_MS - 1);
    expect(now().memPool).toHaveLength(0);
    await clock.advance(1);
    const refilled = now().memPool.length;
    expect(refilled).toBeGreaterThan(0);
    await clock.advance(10 * AUTO_TRANSACT_MS);
    expect(now().memPool).toHaveLength(refilled);
  });

  it('keeps paying when a wallet holds only small coins, never more than a block takes', async () => {
    const chain = createBlockchain(config);
    const { clock, actions, now } = start({ chain });
    await finish(clock, actions.startDemo());
    await finish(clock, actions.mine());
    // Wallet Three trades its coin for twenty of 0.004 coins each.
    actions.createTransaction('Wallet Three', 'Miner Two', chain.calculateBalance(chain.participants[2].publicKey) - 0.0001, '');
    for (let i = 0; i < 20; i++) expect(actions.createTransaction('Miner One', 'Wallet Three', 0.004, '').ok).toBe(true);
    while (now().memPool.length) await finish(clock, actions.mine());
    Math.random.mockReturnValue(0.99); // the last funded wallet sends: Wallet Three
    actions.setAutoTransact(true);
    await clock.advance(AUTO_TRANSACT_MS);
    const [first] = now().memPool;
    expect(first.inputs).toHaveLength(8);
    expect(Math.max(...now().memPool.map(tx => tx.size))).toBeLessThanOrEqual(BLOCK_SPACE);
    // Every payment of the refill gets into a block, then the next refill follows.
    let blocks = 0;
    while (now().memPool.includes(first) || blocks < 1) { await finish(clock, actions.mine()); if (++blocks > 12) break; }
    expect(blocks).toBeLessThanOrEqual(12);
    expect(now().blocks.at(-1).transactions.length).toBeGreaterThan(1);
  });

  it('waits while a race runs and stops when switched off', async () => {
    const { clock, actions, now } = start();
    await finish(clock, actions.startDemo());
    await finish(clock, actions.mine());
    actions.setAutoTransact(true);
    const pending = actions.mine();
    await clock.advance(0);
    await pending;
    expect(now().memPool).toHaveLength(0);
    actions.setAutoTransact(false);
    await clock.advance(10 * AUTO_TRANSACT_MS);
    expect(now().memPool).toHaveLength(0);
  });
});
