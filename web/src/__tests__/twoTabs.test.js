// @vitest-environment jsdom
// Two tabs of one browser on one saved chain (CONTEXT.md, "Saved chain"). Each tab is a module
// graph of its own, as in the browser; the storage between them tells the other one about a save.
// In real tabs, with both engines: scripts/two-tabs.acceptance.mjs.
import './fixtures/patience';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/wallet', async original => ({ ...await original(), deriveWallet: (await import('./invariants/random')).quickWallet }));
vi.mock('../lib/telemetry', async original => ({ ...await original(), telemetry: { track: vi.fn(), reportError: vi.fn() } }));

const config = { participants: ['Miner One', 'Miner Two', 'Wallet Three'], miners: ['Miner One', 'Miner Two'], miningDifficulty: 1, halvingEvent: 21 };
let hidden = false;
let storage;
const open = [];

function sharedStorage() {
  const items = new Map();
  return { items, getItem: key => items.get(key) ?? null, removeItem: key => items.delete(key),
    setItem(key, value) { items.set(key, String(value)); globalThis.dispatchEvent(new Event('storage')); } };
}
async function openTab(view = storage) {
  vi.resetModules();
  await (await import('../lib/chainStore')).prepareChain(view); // As main.jsx does before the app starts.
  const { AUTO_MINE_MS, browserStore, createTestClock, createWorkbenchSession, inlineSearch } = await import('../lib/workbenchSession');
  const clock = createTestClock(1_000);
  const session = createWorkbenchSession({ config, clock, store: browserStore(view), search: inlineSearch(clock) });
  open.push(session);
  const events = [];
  session.subscribe(happened => events.push(...happened));
  const now = () => session.getSnapshot();
  return { clock, events, now, actions: session.actions, pause: AUTO_MINE_MS,
    hashes: () => now().blocks.map(block => block.hash),
    async mine() { const race = session.actions.mine(); await clock.advance(0); return race; } };
}
const STAMP = 'proofofwork-chain-stamp';
// The one database of the browser, as far as longChainStore.js uses it. localStorage refuses
// the chain itself, as a full one would, so every save goes there.
let database;
function longSaves() {
  database = new Map();
  const { setItem } = storage;
  storage.setItem = (key, value) => {
    if (key === 'proofofwork-chain' && value.length > 100) throw new DOMException('No room', 'QuotaExceededError');
    setItem.call(storage, key, value);
  };
  const answer = result => { const request = { result }; queueMicrotask(() => request.onsuccess?.()); return request; };
  vi.stubGlobal('IDBKeyRange', { bound: () => null });
  vi.stubGlobal('indexedDB', { open: () => answer({ transaction() {
    const transaction = { objectStore: () => ({
      get: key => answer(database.get(key)),
      getAll: () => answer([...database].filter(([key]) => key !== 'head').sort(([a], [b]) => a - b).map(([, value]) => value)),
      clear: () => database.clear(), put: (value, key) => { database.set(key, value); },
    }) };
    queueMicrotask(() => queueMicrotask(() => transaction.oncomplete()));
    return transaction;
  } }) });
}
const settle = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
// The blocks are in the database, and localStorage tells the other tabs.
const longSaved = count => vi.waitFor(() => {
  expect(database.get('head')?.count).toBe(count);
  expect(storage.items.get(STAMP)).toBe(database.get('head').stamp);
});
const savedHashes = () => JSON.parse(storage.items.get('proofofwork-chain')).blocks.map(block => block.hash);
const look = value => { hidden = value; document.dispatchEvent(new Event('visibilitychange')); };

beforeEach(() => {
  storage = sharedStorage();
  hidden = false;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
});
afterEach(() => { vi.unstubAllGlobals(); open.splice(0).forEach(session => session.dispose()); delete document.hidden; });

describe('two tabs on one chain', () => {
  it('goes on with the blocks of the other tab instead of saving over them', async () => {
    const first = await openTab();
    await first.mine();
    const second = await openTab();
    await second.mine();
    await second.mine();
    await settle();
    expect(first.hashes()).toEqual(second.hashes());
    expect(first.events.map(event => event.type)).toEqual(['block-accepted']);
    expect((await first.mine()).ok).toBe(true);
    await settle();
    expect(second.hashes()).toEqual(first.hashes());
    expect(savedHashes()).toEqual(first.hashes().slice(1));
    expect(savedHashes()).toHaveLength(4);
  });

  it('waits out of sight and catches up when it is looked at', async () => {
    const first = await openTab();
    await first.mine();
    const second = await openTab();
    hidden = true;
    await second.mine();
    await settle();
    expect(first.hashes()).toHaveLength(2);
    look(false);
    await settle();
    expect(first.hashes()).toEqual(second.hashes());
  });

  it('does not save over the other tab before it has caught up', async () => {
    const first = await openTab();
    await first.mine();
    const second = await openTab();
    hidden = true;
    await second.mine();
    await settle();
    // Out of sight, so this tab has not looked yet when something changes its chain.
    first.actions.createWallet('Carol');
    expect(savedHashes()).toEqual(second.hashes().slice(1));
    await settle();
    expect(first.hashes()).toEqual(second.hashes());
    expect(savedHashes()).toEqual(second.hashes().slice(1));
  });

  it('keeps Auto-mine going out of sight, on the chain both tabs share', async () => {
    const first = await openTab();
    first.actions.setAutoMine(true);
    await first.mine();
    const second = await openTab();
    hidden = true;
    await second.mine();
    await settle();
    await first.clock.advance(2 * first.pause);
    look(false);
    await settle();
    expect(first.now().settings.autoMine).toBe(true);
    expect(first.hashes().length).toBeGreaterThan(3);
    expect(savedHashes()).toEqual(first.hashes().slice(1));
    expect(second.hashes()).toEqual(first.hashes());
  });

  it('searches again when the other tab changed anything but the tip', async () => {
    const first = await openTab();
    await first.mine();
    const second = await openTab();
    const race = first.actions.mine();
    expect(second.actions.createWallet('Carol').ok).toBe(true);
    await first.clock.advance(0);
    expect((await race).ok).toBe(true);
    expect(first.now().participants.map(p => p.name)).toContain('Carol');
    expect(savedHashes()).toHaveLength(2);
  });

  it('ends a search for a block that the other tab has found', async () => {
    const first = await openTab();
    await first.mine();
    const second = await openTab();
    const race = first.actions.mine();
    await second.mine();
    await settle();
    await first.clock.advance(0);
    expect(await race).toMatchObject({ ok: false, reason: 'aborted' });
    expect(first.now().run.kind).toBe('idle');
    expect(first.hashes()).toEqual(second.hashes());
    // Switching Auto-mine on later must not start a run nobody asked for.
    first.actions.setAutoMine(true);
    await first.clock.advance(2 * first.pause);
    expect(first.hashes()).toHaveLength(3);
  });

  it('follows a restart: nothing of the old chain comes back, and nothing mines on', async () => {
    const first = await openTab();
    first.actions.setAutoMine(true);
    first.actions.setAutoTransact(true);
    await first.mine();
    const second = await openTab();
    second.actions.reset();
    await settle();
    expect(first.hashes()).toHaveLength(1);
    expect(first.events.at(-1)).toEqual({ type: 'reset' });
    expect(first.now().settings).toMatchObject({ autoMine: false, autoTransact: false });
    await first.clock.advance(4 * first.pause);
    expect(savedHashes()).toEqual([]);
  });

  it('lets a restart win over a chain it has not seen', async () => {
    const first = await openTab();
    await first.mine();
    const second = await openTab();
    hidden = true;
    await second.mine();
    hidden = false;
    first.actions.reset();
    await settle();
    expect(savedHashes()).toEqual([]);
    expect(second.hashes()).toHaveLength(1);
  });

  it('stops the run on a chain the other tab made invalid, also after the repair', async () => {
    const first = await openTab();
    first.actions.setAutoMine(true);
    await first.mine();
    const second = await openTab();
    expect(second.actions.tamper(1, 0, 1).ok).toBe(true);
    await settle();
    expect(first.now().chainValid).toBe(false);
    second.actions.undo(1);
    await settle();
    expect(first.now().chainValid).toBe(true);
    await first.clock.advance(4 * first.pause);
    expect(first.hashes()).toHaveLength(2);
  });

  it('finds the payment it follows in a block of the other tab', async () => {
    const first = await openTab();
    const { winner } = (await first.mine()).events[0];
    const { tx } = first.actions.createTransaction(winner, 'Wallet Three', 1);
    const second = await openTab();
    await second.mine();
    await settle();
    expect(first.now().followedPayment).toMatchObject({ txid: tx.createHash(), blockIndex: 2, valid: true });
  });

  it('keeps a save it cannot read, and its own chain, until the learner restarts', async () => {
    const first = await openTab();
    await first.mine();
    const newer = JSON.stringify({ version: 99 });
    storage.items.set('proofofwork-chain', newer);
    storage.setItem('proofofwork-chain-stamp', '7.newer-release');
    await settle();
    expect(first.now().saveState).toBe('unavailable');
    await first.mine();
    expect(first.hashes()).toHaveLength(3);
    expect(storage.items.get('proofofwork-chain')).toBe(newer);
    first.actions.reset();
    await first.mine();
    expect(first.now().saveState).toBe('saved');
    expect(savedHashes()).toEqual(first.hashes().slice(1));
  });

  it('keeps the blocks no save has room for, and the save of the other tab', async () => {
    const first = await openTab();
    await first.mine();
    const second = await openTab();
    const room = storage.items.get('proofofwork-chain').length;
    const { setItem } = storage;
    // No IndexedDB here either, so the longer chain stays in its tab.
    storage.setItem = (key, value) => { if (value.length > room) throw new DOMException('No room', 'QuotaExceededError'); setItem(key, value); };
    await first.mine();
    await vi.dynamicImportSettled();
    await vi.waitFor(() => expect(first.now().saveState).toBe('too-large'));
    storage.setItem = setItem;
    second.actions.createWallet('Carol');
    await settle();
    expect(first.hashes()).toHaveLength(3);
    await first.mine();
    await settle();
    expect(first.hashes()).toHaveLength(4);
    expect(first.now().saveState).toBe('too-large');
    expect(savedHashes()).toEqual(second.hashes().slice(1));
    first.actions.reset();
    await settle();
    expect(first.now().saveState).toBe('saved');
    expect(second.hashes()).toHaveLength(1);
  });

  it('never leaves the same stamp twice in a row, even if both tabs drew the same name', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const first = await openTab();
    const second = await openTab();
    random.mockRestore();
    await first.mine();
    await settle();
    await second.mine();
    await settle();
    expect(first.hashes()).toEqual(second.hashes());
    expect(savedHashes()).toHaveLength(2);
  });

  it.each([0, 1, 2])('keeps a block found while localStorage is behind the database, at save %i of three', async arrived => {
    longSaves();
    // What this tab has heard of the stamp: the browser tells it later than the database does.
    let heard = null;
    const late = { ...storage, getItem: key => (key === STAMP ? heard : storage.getItem(key)),
      setItem(key, value) { if (key === STAMP) heard = value; storage.setItem(key, value); } };
    const first = await openTab(late);
    await first.mine();
    await longSaved(1);
    const second = await openTab();
    const stamps = [];
    for (const count of [2, 3, 4]) {
      await second.mine();
      await longSaved(count);
      stamps.push(storage.getItem(STAMP));
    }
    // It hears of the first of these saves and finds the last one in the database.
    heard = stamps[0];
    globalThis.dispatchEvent(new Event('storage'));
    await vi.waitFor(() => expect(first.hashes()).toEqual(second.hashes()));
    const race = first.actions.mine();
    heard = stamps[arrived];
    await first.clock.advance(0);
    expect((await race).ok).toBe(true);
    await longSaved(5);
    expect(first.now().blocks).toHaveLength(6);
    await vi.waitFor(() => expect(second.hashes()).toEqual(first.hashes()));
  });

  it('goes on saving when the tab before closed between its save and its stamp', async () => {
    longSaves();
    const first = await openTab();
    await first.mine();
    await longSaved(1);
    const before = storage.getItem(STAMP);
    const second = await openTab();
    await second.mine();
    await longSaved(2);
    storage.items.set(STAMP, before);
    open.splice(0).forEach(session => session.dispose());
    const next = await openTab();
    expect(next.now().blocks).toHaveLength(3);
    await next.mine();
    await longSaved(3);
    expect(next.now().blocks).toHaveLength(4);
  });
});
