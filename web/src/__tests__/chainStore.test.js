import { describe, expect, it, vi } from 'vitest';
import { candidateHash, createBlockchain } from '../lib/blockchain';
import { CHAIN_KEY, deserializeChain, loadChain, LONG_MARKER, MAX_SAVED_CHARS, prepareChain, saveChain, serializeChain, watchSaves } from '../lib/chainStore';
import { telemetry } from '../lib/telemetry';
import { Transaction } from '../lib/tx/transaction';
import released from './fixtures/released-chains.json';
import { meetsTarget } from '../../../shared/bitcoin-block.mjs';

function mineNext(chain, miner = chain.getActiveMiner()) {
  const candidate = chain.prepareCandidate(miner);
  let nonce = 0;
  while (!meetsTarget(candidateHash(candidate, nonce), candidate.bits)) nonce++;
  expect(chain.acceptBlock(candidate, nonce, candidateHash(candidate, nonce)).status).toBe('accepted');
}
function memoryStorage() {
  const items = new Map();
  return { items, getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, String(value)), removeItem: key => items.delete(key) };
}
// Miner, A and B; two blocks, one pending transfer.
function playedChain() {
  const chain = createBlockchain({ participants: ['Miner', 'A', 'B'], miners: ['Miner'], miningDifficulty: 1, halvingEvent: 3 });
  mineNext(chain);
  chain.createTransactionAtRate('Miner', 'A', 1, 5, 'Rent');
  mineNext(chain);
  chain.createTransactionAtRate('A', 'B', 0.25, 20);
  chain.renameParticipant('A', 'Ada');
  chain.getParticipantByName('Miner').hashpower = 8;
  return chain;
}
const view = chain => ({
  hashes: chain.blockArray.map(block => block.hash),
  statuses: chain.inspectBlocks().map(check => check.status),
  balances: chain.getAllBalances().map(({ name, balance }) => [name, balance]),
  mempool: chain.memPool.map(tx => tx.createHash()),
  keys: chain.participants.map(p => [p.name, p.publicKey, p.colorKey, p.hashpower, p.blocksWon, p.isMiner]),
  settings: [chain.name, chain.miningDifficulty, chain.blockReward, chain.halvingEvent],
  edits: chain.getTamperedEdits(),
  valid: chain.isChainValid()
});
const roundTrip = chain => deserializeChain(JSON.parse(JSON.stringify(serializeChain(chain))));

describe('chain store', () => {
  it('colors legacy wallets and keeps their colors through renames and reloads', () => {
    const chain = createBlockchain();
    chain.addWallet('Fiona');
    chain.renameParticipant('Fiona', 'Violet');
    const saved = serializeChain(chain);
    saved.participants.at(-1).colorKey = 'fiona';
    const restored = deserializeChain(saved);
    expect(restored.getParticipantByName('Violet').colorKey).toBe('wallet-1');
    expect(restored.addWallet('Hiro').participant.colorKey).toBe('wallet-2');
    expect(view(roundTrip(restored))).toEqual(view(restored));
  });
  it('restores blocks, mempool, participants and settings exactly', () => {
    const chain = playedChain();
    const restored = roundTrip(chain);
    expect(view(restored)).toEqual(view(chain));
    expect(restored.participants.find(p => p.name === 'Ada').seedPhrase).toBe(chain.participants.find(p => p.name === 'Ada').seedPhrase);
    // The restored chain keeps working: the pending transfer is mined into the next block.
    mineNext(restored);
    expect(restored.isChainValid()).toBe(true);
    expect(restored.memPool).toHaveLength(0);
  });
  it('keeps an edit as it was left: invalid, with its original for undo', () => {
    const chain = playedChain();
    chain.tamperTransaction(2, 1, 0.5);
    const restored = roundTrip(chain);
    expect(view(restored)).toEqual(view(chain));
    expect(restored.inspectBlocks()[2].status).toBe('hash-mismatch');
    expect(restored.undoTamper(2)).toEqual({ success: true, restored: 1 });
    expect(restored.isChainValid()).toBe(true);
  });
  it('refuses a chain of another genesis, an unknown version and a forged unedited block', () => {
    const saved = serializeChain(playedChain());
    expect(() => deserializeChain({ ...saved, genesis: '0'.repeat(64) })).toThrow(/another genesis/);
    expect(() => deserializeChain({ ...saved, version: 99 })).toThrow(/unknown version/);
    const forged = structuredClone(saved);
    forged.blocks[0].hash = 'f'.repeat(64);
    expect(() => deserializeChain(forged)).toThrow(/invalid chain/);
    const badPhrase = structuredClone(saved);
    badPhrase.participants[0].seedPhrase = 'not a phrase';
    expect(() => deserializeChain(badPhrase)).toThrow();
  });
  it('saves and loads through storage, and drops text no version can read', () => {
    const storage = memoryStorage();
    const chain = playedChain();
    expect(saveChain(storage, chain)).toBe('saved');
    expect(view(loadChain(storage))).toEqual(view(chain));
    storage.setItem(CHAIN_KEY, '{ not json');
    expect(loadChain(storage)).toBeNull();
    expect(storage.items.has(CHAIN_KEY)).toBe(false);
    expect(loadChain(storage)).toBeNull();
  });
  // A bad release or a rollback refuses good saves: it must neither delete them nor save over them.
  it('keeps and reports a save it refuses, until the learner restarts the chain', () => {
    const report = vi.spyOn(telemetry, 'reportError');
    try {
      const storage = memoryStorage();
      const newer = JSON.stringify({ ...serializeChain(playedChain()), targetSeconds: 1e6 });
      storage.setItem(CHAIN_KEY, newer);
      expect(loadChain(storage)).toBeNull();
      expect(report).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: 'Saved chain refused: settings' }), 'saved-chain', true);
      const fresh = playedChain();
      expect(saveChain(storage, fresh)).toBe('unavailable');
      mineNext(fresh);
      expect(saveChain(storage, fresh)).toBe('unavailable');
      expect(storage.getItem(CHAIN_KEY)).toBe(newer);
      // Restart chain is the learner's own decision.
      const restarted = playedChain();
      expect(saveChain(storage, restarted)).toBe('saved');
      expect(view(loadChain(storage))).toEqual(view(restarted));
    } finally { report.mockRestore(); }
  });
  it('reports a blocked storage', () => {
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => {} };
    expect(saveChain(blocked, playedChain())).toBe('unavailable');
    expect(loadChain(blocked)).toBeNull();
  });
  // Without IndexedDB, as here, a long chain has nowhere to go. With it: scripts/long-chain.acceptance.mjs.
  it.each(['the limit', 'a full localStorage'])('keeps the older save when a chain outgrows %s', async why => {
    const storage = memoryStorage();
    const chain = playedChain();
    expect(saveChain(storage, chain)).toBe('saved');
    const before = view(chain);
    if (why === 'the limit') chain.name = 'x'.repeat(MAX_SAVED_CHARS);
    else storage.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
    mineNext(chain);
    const ended = new Promise(resolve => { watchSaves(resolve); });
    expect(saveChain(storage, chain)).toBe('saving');
    expect(await ended).toBe('too-large');
    expect(view(loadChain(storage))).toEqual(before);
  });
  it('starts fresh, but does not save over a long chain it cannot read now', async () => {
    const storage = memoryStorage();
    storage.setItem(CHAIN_KEY, LONG_MARKER);
    await prepareChain(storage);
    expect(loadChain(storage)).toBeNull();
    const chain = playedChain();
    expect(saveChain(storage, chain)).toBe('unavailable');
    expect(storage.getItem(CHAIN_KEY)).toBe(LONG_MARKER);
    // Restart chain is the learner's own decision.
    expect(saveChain(storage, playedChain())).toBe('saved');
    expect(loadChain(storage)).not.toBeNull();
  });
  it('saves only the blocks after a height', () => {
    const chain = playedChain();
    expect(serializeChain(chain, 1).blocks).toEqual(serializeChain(chain).blocks.slice(1));
  });
});

// Saves written by the released versions' own code, with what they showed then. A returning
// visitor brings any of them: a change that refuses or misreads one loses their chain. Add the
// save of a release here when the saved form changes; never edit an older one.
describe('saves of released versions', () => {
  it.each(released)('loads one of $release ($date) as it was', ({ saved, shows }) => {
    const chain = deserializeChain(structuredClone(saved));
    expect({
      statuses: chain.inspectBlocks().map(check => check.status), valid: chain.isChainValid(),
      balances: chain.getAllBalances().map(({ name, balance }) => [name, balance]),
      mempool: chain.memPool.map(tx => tx.createHash()), keys: chain.participants.map(p => [p.name, p.publicKey]),
      reward: chain.blockReward, edits: chain.getTamperedEdits()
    }).toEqual(shows);
    const { blocks, participants, ...settings } = serializeChain(chain);
    expect(blocks.map(block => block.hash)).toEqual(saved.blocks.map(block => block.hash));
    expect(blocks.map(block => block.transactions)).toEqual(saved.blocks.map(block => block.transactions));
    // Created wallets got new colors on 21 December, on purpose.
    const people = list => list.map(person => ({ ...person, colorKey: null }));
    expect(people(participants)).toEqual(people(saved.participants));
    expect(settings).toMatchObject({ miningDifficulty: saved.miningDifficulty, halvingEvent: saved.halvingEvent, historyEdited: saved.historyEdited });
  });
});

describe('incremental long saves', () => {
  it('only serializes new or edited blocks, including undo and re-mining', async () => {
    const db = await import('../lib/longChainStore');
    const chain = playedChain();
    // The in-memory snapshot advances even if IndexedDB is unavailable.
    await new Promise(resolve => db.begin(chain, memoryStorage(), resolve));
    chain.tamperTransaction(1, 0, 1);
    chain.tamperTransaction(2, 1, 0.5);
    db.save();
    expect(db.saved()).toEqual(serializeChain(chain));
    chain.undoTamper(1);
    chain.undoTamper(2);
    db.save();
    expect(db.saved()).toEqual(serializeChain(chain));
    const { candidate } = chain.prepareRemine(2, { timeRoll: 1 });
    let nonce = 0;
    while (!meetsTarget(candidateHash(candidate, nonce), candidate.bits)) nonce++;
    expect(chain.acceptRemine(candidate, nonce, candidateHash(candidate, nonce)).status).toBe('accepted');
    db.save();
    expect(db.saved()).toEqual(serializeChain(chain));
    mineNext(chain);
    chain.ledger();
    const old = vi.spyOn(chain.blockArray[1].transactions[0], 'serialize');
    db.save();
    expect(old).not.toHaveBeenCalled();
    old.mockRestore();
    expect(db.saved()).toEqual(serializeChain(chain));
  });

  it('flushes a second edit during a write even when the head stays identical', async () => {
    const db = await import('../lib/longChainStore');
    const chain = playedChain();
    const rows = new Map();
    const database = { transaction() {
      const tx = { objectStore: () => ({
        get(key) {
          const request = { result: rows.get(key) };
          queueMicrotask(() => { request.onsuccess(); tx.oncomplete(); });
          return request;
        },
        clear: () => rows.clear(), put: (value, key) => rows.set(key, value)
      }) };
      return tx;
    } };
    vi.stubGlobal('indexedDB', { open() {
      const request = { result: database };
      queueMicrotask(() => request.onsuccess());
      return request;
    } });
    try {
      chain.tamperTransaction(1, 0, 1);
      db.begin(chain, memoryStorage(), () => {});
      chain.tamperTransaction(1, 0, 2);
      db.save();
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(JSON.parse(rows.get(1))).toEqual(serializeChain(chain).blocks[0]);
    } finally {
      database.onclose();
      vi.unstubAllGlobals();
    }
  });
});

describe('signatures of a saved chain', () => {
  const paid = () => { const chain = playedChain(); mineNext(chain); return chain; };
  const plain = chain => JSON.parse(JSON.stringify(serializeChain(chain)));
  it('are not checked again in blocks, but in the mempool', () => {
    const check = vi.spyOn(Transaction.prototype, 'verifyInput');
    try {
      const saved = plain(paid());
      check.mockClear();
      expect(deserializeChain(saved).isChainValid()).toBe(true);
      expect(check).not.toHaveBeenCalled();
      const waiting = plain(playedChain());
      check.mockClear();
      deserializeChain(waiting);
      expect(check).toHaveBeenCalledTimes(1);
    } finally { check.mockRestore(); }
  });
  it('are all checked in a save from before', () => {
    const { badSignatures, ...older } = plain(paid());
    expect(badSignatures).toEqual([]);
    const check = vi.spyOn(Transaction.prototype, 'verifyInput');
    try {
      expect(deserializeChain(older).isChainValid()).toBe(true);
      expect(check).toHaveBeenCalled();
    } finally { check.mockRestore(); }
  });
  it('do not cover changed bytes: the block hash no longer fits', () => {
    const saved = plain(paid());
    const block = saved.blocks.findIndex(({ transactions }) => transactions.length > 1);
    const hex = saved.blocks[block].transactions[1];
    saved.blocks[block].transactions[1] = hex.slice(0, 100) + (hex[100] === '0' ? '1' : '0') + hex.slice(101);
    expect(() => deserializeChain(saved)).toThrow();
  });
  it('stay invalid when an edited block was sealed again', () => {
    const chain = paid();
    const block = chain.blockArray.findIndex((b, height) => height > 0 && b.transactions.length > 1);
    chain.tamperTransaction(block, 1, 0.5);
    const { candidate } = chain.prepareRemine(block);
    let nonce = 0;
    while (!meetsTarget(candidateHash(candidate, nonce), candidate.bits)) nonce++;
    expect(chain.acceptRemine(candidate, nonce, candidateHash(candidate, nonce)).status).toBe('accepted');
    expect(chain.inspectBlocks()[block].status).toBe('signature-invalid');
    expect(view(roundTrip(chain))).toEqual(view(chain));
  });
});
