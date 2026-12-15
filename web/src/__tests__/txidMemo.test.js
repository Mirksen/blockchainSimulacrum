// Transaction#createHash remembers the txid of the bytes it hashed last (issue #113). A tamper or
// undo edits a transaction in place, so the remembered txid must follow the bytes, never go stale.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { candidateHash, createBlockchain } from '../lib/blockchain';
import { sha256d } from '../lib/blockHeader';
import { Transaction } from '../lib/tx/transaction';
import { displayHash, meetsTarget } from '../../../shared/bitcoin-block.mjs';

// Every txid hash goes through sha256d; the log shows which bytes createHash really hashed.
const hashed = vi.hoisted(() => []);
vi.mock('../lib/blockHeader', async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, sha256d: hex => { hashed.push(hex); return actual.sha256d(hex); } };
});

const T0 = Date.parse('2026-01-02T12:00:00Z') / 1000;
const NAMES = ['Miner One', 'Miner Two', 'Wallet Three', 'Wallet Four'];
const setup = () => createBlockchain({ participants: NAMES, miners: ['Miner One', 'Miner Two'], miningDifficulty: 1 });
// The txid computed here from the current bytes, without the remembered one.
const referenceTxid = tx => displayHash(tx.serialize(), sha256d);

function findNonce(candidate) {
  let nonce = 0;
  while (!meetsTarget(candidateHash(candidate, nonce), candidate.bits)) nonce++;
  return nonce;
}
function mine(chain, miner = chain.getActiveMiner()) {
  const candidate = chain.prepareCandidate(miner, { time: T0 + 10 * chain.blockArray.length });
  const nonce = findNonce(candidate);
  const outcome = chain.acceptBlock(candidate, nonce, candidateHash(candidate, nonce));
  chain.miningDifficulty = 1;
  return outcome;
}
// Re-mines block `index`, or the earlier broken block the chain asks to repair first. The
// genesis block cannot be re-mined, so an edit there is refused until it is undone.
function remine(chain, index) {
  let prepared = chain.prepareRemine(index);
  if (!prepared.success && prepared.repairFirst) prepared = chain.prepareRemine(prepared.repairFirst);
  if (!prepared.success) return { status: prepared.code };
  const { candidate } = prepared;
  const nonce = findNonce(candidate);
  return chain.acceptRemine(candidate, nonce, candidateHash(candidate, nonce));
}

// A small seeded generator (linear congruential), so every run walks the same sequences.
function seeded(seed) {
  let state = seed >>> 0;
  const next = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32; };
  return { next, int: n => Math.floor(next() * n), pick: list => list[Math.floor(next() * list.length)] };
}

const everyTransaction = chain => [
  ...chain.blockArray.flatMap((block, b) => block.transactions.map((tx, t) => ({ where: `block ${b} tx ${t}`, tx }))),
  ...chain.memPool.map((tx, m) => ({ where: `mempool ${m}`, tx }))
];

const STEPS = {
  transfer(chain, random) {
    const sender = random.pick(chain.participants);
    const recipient = random.pick(chain.participants.filter(p => p !== sender));
    const amount = (1 + random.int(50_000_000)) / 1e8;
    try {
      chain.createTransaction(sender.name, recipient.name, amount, random.int(3) / 1e6, random.int(2) ? 'synthetic note' : '');
      return 'transfer';
    } catch {
      return 'transfer refused'; // Unfunded or orphaned by an edit: nothing changed.
    }
  },
  mine(chain, random) {
    return `mine ${mine(chain, random.pick(chain.getActiveMiners())).status}`;
  },
  tamper(chain, random) {
    const blockIndex = random.int(chain.blockArray.length);
    const txIndex = random.int(chain.blockArray[blockIndex].transactions.length);
    const open = chain.getTamperedEdits().find(edit => edit.blockIndex === blockIndex && edit.txIndex === txIndex);
    // Sometimes the original value again, which ends the edit.
    const amount = open && random.int(3) === 0 ? open.from : random.int(1_000_000_000) / 1e8;
    return `tamper ${blockIndex}:${txIndex} ${chain.tamperTransaction(blockIndex, txIndex, amount).applied}`;
  },
  undo(chain, random) {
    const edits = chain.getTamperedEdits();
    const blockIndex = edits.length ? random.pick(edits).blockIndex : random.int(chain.blockArray.length);
    return `undo ${blockIndex} ${chain.undoTamper(blockIndex).restored}`;
  },
  remine(chain, random) {
    const edits = chain.getTamperedEdits().filter(edit => edit.blockIndex > 0);
    const index = edits.length ? random.pick(edits).blockIndex : chain.firstBrokenBlock();
    if (!index) return 'remine skipped'; // Nothing broken, or only the genesis block.
    return `remine ${index} ${remine(chain, index).status}`;
  }
};
// Weighted so the chain grows, gets edited and gets repaired within one sequence.
const SCHEDULE = ['transfer', 'transfer', 'transfer', 'mine', 'mine', 'tamper', 'tamper', 'undo', 'remine'];

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0 * 1000); });
afterEach(() => { vi.useRealTimers(); });

describe('Transaction#createHash remembers the txid of its current bytes', () => {
  it('hashes once per serialisation and again after an edit in place', () => {
    const tx = new Transaction({ inputs: [{ txid: 'ab'.repeat(32), vout: 1 }], outputs: [{ value: 5000, scriptPubKey: '51' }] });
    const bytes = tx.serialize();
    hashed.length = 0;
    const first = tx.createHash();
    expect(first).toBe(referenceTxid(tx));
    expect(tx.createHash()).toBe(first);
    expect(hashed.filter(hex => hex === bytes)).toHaveLength(2); // One by createHash, one by the reference.

    tx.outputs[0].value = 6000;
    const edited = tx.createHash();
    expect(edited).not.toBe(first);
    expect(edited).toBe(referenceTxid(tx));

    tx.outputs[0].value = 5000;
    hashed.length = 0;
    expect(tx.createHash()).toBe(first);
    expect(hashed).toEqual([bytes]); // The earlier bytes are hashed again: only the last ones are remembered.
    hashed.length = 0;
    expect(tx.createHash()).toBe(first);
    expect(hashed).toEqual([]);
  });

  it('follows a signature written after the txid was read', () => {
    const chain = setup();
    mine(chain, chain.getParticipantByName('Miner One'));
    const sender = chain.getParticipantByName('Miner One');
    const [coin] = chain.coinsOf(sender.publicKey);
    const tx = new Transaction({ inputs: [{ txid: coin.txid, vout: coin.vout }], outputs: [{ value: 1000, scriptPubKey: sender.scriptPubKey }] });
    const unsigned = tx.createHash();
    tx.signInput(0, sender.keyPair, coin.scriptPubKey);
    expect(tx.createHash()).not.toBe(unsigned);
    expect(tx.createHash()).toBe(referenceTxid(tx));
  });

  it('adds nothing a caller, JSON or a saved chain can see', () => {
    const chain = setup();
    mine(chain);
    chain.createTransaction('Miner One', 'Wallet Three', 0.5, 0.0001, 'synthetic note');
    mine(chain);
    chain.createTransaction('Wallet Three', 'Wallet Four', 0.1, 0.0001, '');
    const transactions = everyTransaction(chain).map(({ tx }) => tx);
    const txids = transactions.map(tx => tx.createHash());
    for (const tx of transactions) {
      const fresh = Transaction.parse(tx.serialize()); // Never hashed.
      expect(Object.keys(tx)).toEqual(['version', 'inputs', 'outputs', 'locktime']);
      expect({ ...tx }).toEqual({ ...fresh });
      expect(JSON.stringify(tx)).toBe(JSON.stringify(fresh));
    }
    // A block holding only its coinbase has that txid as its merkle root; any other txid in the
    // saved chain would have come from the transaction object itself.
    const roots = new Set(chain.blockArray.map(block => block.txRoot));
    const saved = JSON.stringify(chain.toSaved());
    for (const txid of txids.filter(txid => !roots.has(txid))) expect(saved).not.toContain(txid);
    expect(txids.filter(txid => !roots.has(txid)).length).toBeGreaterThan(2);
  });

  it('matches the txid of the current bytes after every step of seeded chain histories', () => {
    const random = seeded(20261215);
    const SEQUENCES = 20;
    const LENGTH = 30;
    let edits = 0;
    let remines = 0;
    for (let sequence = 0; sequence < SEQUENCES; sequence++) {
      const chain = setup();
      mine(chain);
      const steps = [];
      for (let step = 0; step < LENGTH; step++) {
        steps.push(STEPS[random.pick(SCHEDULE)](chain, random));
        for (const { where, tx } of everyTransaction(chain)) {
          const expected = referenceTxid(tx);
          const actual = tx.createHash();
          if (actual !== expected) {
            expect.fail(`sequence ${sequence}, after [${steps.join(', ')}]: ${where} has txid ${actual}, its bytes hash to ${expected}`);
          }
        }
      }
      edits += steps.filter(step => /^(tamper \S+ true|undo \d+ [1-9])/.test(step)).length;
      remines += steps.filter(step => step.endsWith('accepted') && step.startsWith('remine')).length;
    }
    // The histories really edited and repaired blocks, so a stale txid would have been caught.
    expect(edits).toBeGreaterThan(SEQUENCES * 3);
    expect(remines).toBeGreaterThan(SEQUENCES);
  });
});
