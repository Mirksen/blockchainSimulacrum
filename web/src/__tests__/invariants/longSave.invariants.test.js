// What must hold for a chain that outgrew localStorage, whatever overlaps: the page is closed in
// the middle of a write, a block is edited while another write runs, the database is full for a
// moment. These stand for: every save writing the whole chain again after a single edit, and an
// edit that was never written because a write was running.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eventfulChain, memoryStorage, mineNext, remine } from './mining';
import { differences, seeded } from './random';

vi.mock('../../lib/wallet', async original => ({ ...await original(), deriveWallet: (await import('./random')).quickWallet }));
vi.mock('../../lib/secp256k1', async original => (await import('./random')).remembered(await original()));

const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

// IndexedDB as far as the app uses it. Nothing happens on its own: step() does the next piece of
// work, so a test decides what overlaps. `full` makes the next write fail like a full disk.
function manualDatabase() {
  let records = null;
  let queue = [];
  const database = { full: false, get idle() { return !queue.length; }, dropOpenWork() { queue = []; }, empty() { records = new Map(); } };
  const inOrder = keys => [...keys].filter(key => typeof key === 'number').sort((a, b) => a - b);
  function transaction(_name, mode) {
    const work = [];
    const run = { error: null };
    let view = null;
    let failed = false;
    const later = action => { const request = {}; work.push({ request, action }); return request; };
    const store = {
      transaction: run,
      get: key => later(() => view.get(key)),
      getAll: () => later(() => inOrder(view.keys()).map(key => view.get(key))),
      put: (value, key) => later(() => {
        if (database.full) { database.full = false; run.abort(new Error('full')); } else view.set(key, structuredClone(value));
      }),
      clear: () => later(() => { view.clear(); })
    };
    run.abort = (error = null) => { failed = true; run.error = error; };
    run.objectStore = () => store;
    queue.push(() => {
      view ??= new Map(records);
      const next = failed ? null : work.shift();
      if (next) { next.request.result = next.action(); if (!failed) next.request.onsuccess?.(); return false; }
      if (failed) run.onabort?.();
      else { if (mode === 'readwrite') records = view; run.oncomplete?.(); }
      return true;
    });
    return run;
  }
  database.step = async () => {
    // One transaction after the other, as the browser does for one store.
    const [current] = queue;
    if (current?.()) queue.splice(queue.indexOf(current), 1);
    await settle();
  };
  database.finish = async () => { while (queue.length) await database.step(); };
  database.api = { open: () => {
    const request = {};
    queue.push(() => {
      request.result = { transaction, createObjectStore: () => {}, close: () => {} };
      if (!records) { records = new Map(); request.onupgradeneeded?.(); }
      request.onsuccess?.();
      return true;
    });
    return request;
  } };
  return database;
}

const formOf = chain => { const { badSignatures: _seen, ...saved } = chain.toSaved(); return JSON.stringify(saved); };

// Counts the blocks turned into text while `work` runs.
function blocksWritten(work) {
  const real = JSON.stringify;
  const written = [];
  const spy = vi.spyOn(JSON, 'stringify').mockImplementation((value, ...rest) => {
    if (value?.previousHash && value.transactions) written.push(value);
    return real(value, ...rest);
  });
  try { work(); } finally { spy.mockRestore(); }
  return written.length;
}

const ROOM = 9000;
beforeEach(() => { vi.stubGlobal('IDBKeyRange', { bound: (from, to) => ({ from, to }) }); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('a long chain in the database', () => {
  const total = {};
  const count = (what, by = 1) => { total[what] = (total[what] ?? 0) + by; };

  it.each([1, 2, 3, 4, 5, 6])('is complete at every moment (seed %i)', async seed => {
    const random = seeded(seed);
    const database = manualDatabase();
    vi.stubGlobal('indexedDB', database.api);
    const storage = memoryStorage(ROOM);
    const steps = [];
    let app, chain, state;
    // `past` are the chains given to the store on this page, up to `safe` surely complete.
    let past = [];
    let safe = 0;
    const reported = answer => { state = answer; };
    const isLong = () => storage.getItem(app.CHAIN_KEY) === app.LONG_MARKER;
    // A new page: new modules, only the storage and the finished writes remain.
    const visit = async () => {
      database.dropOpenWork();
      vi.resetModules();
      const [store, model] = await Promise.all([import('../../lib/chainStore'), import('../../lib/blockchain'), import('../../lib/longChainStore')]);
      app = { ...store, ...model };
      const ready = app.prepareChain(storage);
      await settle();
      await database.finish();
      await ready;
      app.watchSaves(reported);
      return app.loadChain(storage);
    };
    const save = async () => {
      const long = isLong();
      const before = past.at(-1)?.blocks ?? [];
      past.push({ text: formOf(chain), blocks: chain.toSaved().blocks.map(block => JSON.stringify(block)) });
      const changed = past.at(-1).blocks.filter((text, i) => text !== before[i]).length;
      const written = blocksWritten(() => reported(app.saveChain(storage, chain)));
      if (state === 'saved' && !isLong()) safe = past.length - 1;
      if (long && isLong()) {
        expect(written, `blocks written for ${changed} changed ones`).toBeLessThanOrEqual(changed);
        count('long saves');
        if (chain.historyEdited) count('long saves of an edited chain');
      }
      await vi.dynamicImportSettled();
      await settle();
    };
    const CHANGES = {
      mine() { if (!chain.canExtend()) return false; mineNext(chain); return true; },
      pay() { try { chain.createTransactionAtRate('MinerA', 'WalletD', random.int(1, 9) / 10, 5, 'x'.repeat(random.int(0, 80))); return true; } catch { return false; } },
      edit() {
        // Often the same output again: then only the block changes, not the rest of the save.
        const open = chain.getTamperedEdits();
        const at = open.length && random.chance(0.7) ? open[0].blockIndex : random.int(1, chain.blockArray.length - 1);
        return chain.tamperTransaction(at, 0, random.int(1, 9) / 4).applied;
      },
      undo() { const [edit] = chain.getTamperedEdits(); return Boolean(edit) && chain.undoTamper(edit.blockIndex).success; },
      repair() { const broken = chain.firstBrokenBlock(); if (!broken || chain.inspectBlocks()[broken].issue) return false; remine(chain, broken); return true; },
      setting() { return chain.setHalvingInterval(random.int(2, 9)).outcome === 'applied'; }
    };
    try {
      expect(await visit()).toBeNull();
      chain = eventfulChain(app.createBlockchain, { blocks: 8 });
      await save();
      for (let step = 0; step < 70; step++) {
        const name = random.pick(['mine', 'mine', 'mine', 'pay', 'edit', 'edit', 'edit', 'undo', 'repair', 'repair', 'setting', 'wait', 'wait', 'finish', 'close', 'full', 'restart']);
        steps.push(name);
        if (name === 'wait') for (let i = random.int(1, 6); i > 0; i--) await database.step();
        else if (name === 'full') database.full = random.chance(0.5);
        else if (name === 'restart') {
          if (random.chance(0.7)) continue;
          chain = eventfulChain(app.createBlockchain, { blocks: random.int(1, 9) });
          await save();
        } else if (name === 'finish') {
          await database.finish();
          if (state === 'saved') safe = past.length - 1;
        } else if (name === 'close') {
          if (safe < past.length - 1) count('visits after a page closed while writing');
          const loaded = await visit();
          expect(loaded, 'a chain after the page was closed').not.toBeNull();
          const text = formOf(loaded);
          const found = past.findLastIndex(save => save.text === text);
          if (found < safe) expect(differences(JSON.parse(text), JSON.parse(past[safe].text)), `save ${found} instead of ${safe} or later`).toBe('');
          count('visits');
          chain = loaded;
          past = [past[found]];
          safe = 0;
          state = 'saved';
        } else if (CHANGES[name]()) {
          count(name);
          await save();
        }
      }
    } catch (error) {
      throw new Error(`${error.message}\n${'actual' in error ? differences(error.actual, error.expected) : ''}\nSeed ${seed}, steps: ${steps.join(', ')}`, { cause: error });
    }
  });

  // Another tab restarts the chain, or saves one that fits localStorage, while this page still works
  // on its long one: that save counts, whatever ends here later.
  it.each(['writes', 'reads'])('leaves the newer save of another tab alone that arrives while it %s', async work => {
    const database = manualDatabase();
    vi.stubGlobal('indexedDB', database.api);
    const storage = memoryStorage(ROOM);
    const visit = async () => {
      vi.resetModules();
      const [store, model] = await Promise.all([import('../../lib/chainStore'), import('../../lib/blockchain'), import('../../lib/longChainStore')]);
      return { ...store, ...model };
    };
    const app = await visit();
    const chain = eventfulChain(app.createBlockchain, { blocks: 14 });
    expect(app.saveChain(storage, chain)).toBe('saving');
    await vi.dynamicImportSettled();
    await settle();
    const later = work === 'writes' ? null : await database.finish().then(visit);
    if (later) expect(storage.getItem(app.CHAIN_KEY)).toBe(app.LONG_MARKER);
    const reading = later?.prepareChain(storage);
    await settle();
    const newer = JSON.stringify(app.serializeChain(app.createBlockchain()));
    if (later) database.empty();
    storage.setItem(app.CHAIN_KEY, newer);
    storage.setItem(app.STAMP_KEY, '9.other');
    await database.finish();
    await reading;
    expect(storage.getItem(app.CHAIN_KEY)).toBe(newer);
    expect((later ?? app).isOutdated(storage)).toBe(true);
  });

  it('really did all of this', () => {
    const FLOORS = { mine: 10, edit: 35, undo: 5, repair: 15, pay: 8, setting: 8, visits: 12, 'long saves': 20, 'long saves of an edited chain': 20, 'visits after a page closed while writing': 4 };
    for (const [what, least] of Object.entries(FLOORS)) expect(total[what] ?? 0, what).toBeGreaterThanOrEqual(least);
  });
});
