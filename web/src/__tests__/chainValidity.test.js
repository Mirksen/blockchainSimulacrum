import { describe, expect, it, vi } from 'vitest';
import { candidateHash, createBlockchain } from '../lib/blockchain';
import { deserializeChain, serializeChain } from '../lib/chainStore';
import { bitsOfZeros, meetsTarget } from '../../../shared/bitcoin-block.mjs';
import { createWorkbenchSession, createTestClock, inlineSearch, memoryStore } from '../lib/workbenchSession';

// One validity rule (#109): isChainValid() is true exactly when every status of
// inspectBlocks() is `valid`, and fromSaved admits a save by the same settings
// rules the setters use. The four damaged saves below need a hand-edited or
// damaged localStorage entry; no app path writes them. An edited save still loads.

const fixture = vi.hoisted(() => ({ wallet: 0 }));
vi.mock('../lib/wallet', async importOriginal => ({ ...await importOriginal(), deriveWallet: () => {
  const privateKey = new Uint8Array(32);
  privateKey[31] = ++fixture.wallet;
  return { privateKey, seedPhrase: 'synthetic validity fixture' };
} }));
vi.mock('../lib/telemetry', async importOriginal => ({ ...await importOriginal(), telemetry: { track: vi.fn(), reportError: vi.fn() } }));

const config = { participants: ['Miner One', 'Miner Two', 'Wallet Three'], miners: ['Miner One', 'Miner Two'], miningDifficulty: 1, halvingEvent: 21 };
const sessions = [];
function start(saved) {
  const clock = createTestClock(1_000);
  const session = createWorkbenchSession({ config, clock, store: memoryStore(saved), search: inlineSearch(clock) });
  sessions.push(session);
  return { clock, session };
}
function mineNext(chain) {
  const candidate = chain.prepareCandidate(chain.getActiveMiner());
  let nonce = 0;
  while (!meetsTarget(candidateHash(candidate, nonce), candidate.bits)) nonce++;
  const accepted = chain.acceptBlock(candidate, nonce, candidateHash(candidate, nonce));
  expect(accepted.status).toBe('accepted');
}

// The old rule this issue replaces: per-block hash and link only, no target, no ledger.
function oldAreBlocksValid(chain) {
  if (!chain.blockArray[0].isValid()) return false;
  for (let i = 1; i < chain.blockArray.length; i++) {
    const current = chain.blockArray[i];
    if (!current.isValid() || current.previousHash !== chain.blockArray[i - 1].hash) return false;
  }
  return true;
}
const oldIsChainValid = chain => oldAreBlocksValid(chain) && chain.areTransactionsValid();

// The four saves the issue describes, each a hand edit of a played, unedited chain.
function damagedSaves() {
  const played = () => {
    const chain = createBlockchain(config);
    mineNext(chain);
    chain.createTransactionAtRate('Miner One', 'Wallet Three', 1, 5, 'Rent');
    return serializeChain(chain);
  };
  // 1. The newest block is self-consistent (its stored hash equals the recomputed
  // hash) but demands six leading zeros it does not have: bits and hash are edited
  // together, so only the target check sees the damage.
  const demandingChain = createBlockchain(config);
  mineNext(demandingChain);
  demandingChain.createTransactionAtRate('Miner One', 'Wallet Three', 1, 5, 'Rent');
  const newest = demandingChain.blockArray.at(-1);
  newest.bits = bitsOfZeros(6);
  newest.difficulty = 6;
  newest.hash = newest.createHash();
  expect(meetsTarget(newest.hash, newest.bits)).toBe(false);
  const demanding = serializeChain(demandingChain);
  expect(demanding.historyEdited).toBe(false);
  // 2. A difficulty the setter refuses; loading it lets createWorkbenchSession throw
  // 'Choose 1 to 60 leading zeros.' outside loadChain's error handling.
  const zero = played();
  zero.miningDifficulty = 0;
  // 3. Above the setters' range.
  const high = played();
  high.miningDifficulty = 11;
  // 4. A halving interval both setters refuse.
  const interval = played();
  interval.halvingEvent = 1.5;
  return [
    { name: 'a target its newest block does not meet', saved: demanding, reason: /invalid chain/ },
    { name: 'miningDifficulty 0', saved: zero, reason: /settings/ },
    { name: 'miningDifficulty 11', saved: high, reason: /settings/ },
    { name: 'halvingEvent 1.5', saved: interval, reason: /settings/ }
  ];
}

describe('refused saves (#109)', () => {
  it.each(damagedSaves())('refuses a save with $name and starts a fresh session without an error', ({ saved, reason }) => {
    expect(() => deserializeChain(saved)).toThrow(reason);
    const { clock, session } = start(saved);
    expect(session.getSnapshot().restored).toBe(false);
    expect(session.getSnapshot().chainValid).toBe(true);
    expect(session.getSnapshot().error).toBe('');
    return clock.advance(0).then(async () => {
      const pending = session.actions.mine();
      await clock.advance(60_000, { limit: 100_000 });
      const outcome = await pending;
      expect(outcome.ok).toBe(true);
      expect(session.getSnapshot().blocks).toHaveLength(2);
      expect(session.getSnapshot().chainValid).toBe(true);
    });
  });

  it('the old rule let the target-demanding save through; only the new rule refuses it', () => {
    const { saved } = damagedSaves()[0];
    // An edited save loads: the old rule sees hash and link as intact.
    const chain = deserializeChain(JSON.parse(JSON.stringify({ ...saved, historyEdited: true })));
    expect(oldAreBlocksValid(chain)).toBe(true);
    expect(chain.inspectBlocks().at(-1).status).toBe('hash-mismatch');
    expect(chain.isChainValid()).toBe(false);
  });

  it('keeps loading an edited save that is invalid', () => {
    const chain = createBlockchain(config);
    mineNext(chain);
    chain.createTransactionAtRate('Miner One', 'Wallet Three', 1, 5, 'Rent');
    mineNext(chain);
    chain.tamperTransaction(2, 1, 0.5);
    const restored = deserializeChain(serializeChain(chain));
    expect(restored.isChainValid()).toBe(false);
    expect(restored.historyEdited).toBe(true);
    expect(restored.inspectBlocks()[2].status).toBe('hash-mismatch');
  });

  it('loads a save written with the factory-default halving interval', () => {
    // The constructor and factory default to Bitcoin's 210000, which the setter refuses; a
    // session started without a halvingEvent in its config saves that value and must reload.
    const plain = createBlockchain({ ...config, halvingEvent: undefined });
    expect(plain.halvingEvent).toBe(210000);
    mineNext(plain);
    const saved = serializeChain(plain);
    expect(saved.halvingEvent).toBe(210000);
    expect(deserializeChain(saved).halvingEvent).toBe(210000);
    const { clock, session } = start(saved);
    expect(session.getSnapshot().restored).toBe(true);
    expect(session.getSnapshot().error).toBe('');
    return clock.advance(0).then(async () => {
      const pending = session.actions.mine();
      await clock.advance(60_000, { limit: 100_000 });
      expect((await pending).ok).toBe(true);
      // The restored genesis, plus the mined blocks.
      expect(session.getSnapshot().blocks.length).toBeGreaterThan(2);
      expect(session.getSnapshot().chainValid).toBe(true);
    });
  });

  it('admits the factory-default halving interval exactly and no other out-of-range one', () => {
    // The reviewer's case: a valid save with its halvingEvent edited from 21 to 210000. The
    // factory default keeps loading (a config that omits it writes that value), so the save
    // survives, but the setter still answers `invalid` for it and no other out-of-range value
    // does: the range is not widened, only the default is admitted.
    const played = createBlockchain(config);
    mineNext(played);
    const saved = serializeChain(played);
    expect(played.setHalvingInterval(210000)).toEqual({ outcome: 'invalid' });
    const edited = { ...saved, halvingEvent: 210000 };
    const chain = deserializeChain(edited);
    expect(chain.halvingEvent).toBe(210000);
    for (const bad of [101, 210001, -1, 1.5]) {
      expect(() => deserializeChain({ ...saved, halvingEvent: bad })).toThrow(/settings/);
    }
  });

  it('differential: old and new isChainValid agree except when a block misses its target', () => {
    let seed = 109;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    let minedTransfers = 0;
    let refusedTransfers = 0;
    for (let run = 0; run < 10; run++) {
      const chain = createBlockchain(config);
      let sawTargetMiss = false;
      for (let step = 0; step < 12; step++) {
        const action = random();
        if (action < 0.3 || chain.blockArray.length === 1) {
          const before = chain.blockArray.at(-1).transactions.length;
          mineNext(chain);
          if (chain.blockArray.at(-1).transactions.length > before) minedTransfers++;
        } else if (action < 0.45) {
          // An ordinary transfer between participants; it stays pending until a block mines it.
          const names = chain.participants.map(p => p.name);
          const sender = names[Math.floor(random() * names.length)];
          const recipient = names[(names.indexOf(sender) + 1) % names.length];
          try { chain.createTransactionAtRate(sender, recipient, 0.5, 5, 'Differential'); }
          catch (error) {
            // Only the expected refusal (an unfunded sender) is skipped; any other failure
            // stops the test instead of passing a differential run that never got transfers.
            if (!/^Insufficient funds\./.test(error.message)) throw error;
            refusedTransfers++;
          }
        } else if (action < 0.6) {
          const index = 1 + Math.floor(random() * (chain.blockArray.length - 1));
          chain.tamperTransaction(index, 0, 0.5);
        } else if (action < 0.75) {
          chain.undoTamper(Math.floor(random() * chain.blockArray.length));
        } else if (chain.blockArray.length > 1) {
          const index = 1 + Math.floor(random() * (chain.blockArray.length - 1));
          const prepared = chain.prepareRemine(index);
          if (!prepared.success) continue;
          let nonce = 0;
          while (!meetsTarget(candidateHash(prepared.candidate, nonce), prepared.candidate.bits)) nonce++;
          chain.acceptRemine(prepared.candidate, nonce, candidateHash(prepared.candidate, nonce));
        }
        // A block that is self-consistent yet misses its own target: only the new rule sees it.
        if (chain.inspectBlocks().some(check => check.hashMatches && !check.meetsTarget)) sawTargetMiss = true;
        const oldResult = oldIsChainValid(chain);
        const newResult = chain.isChainValid();
        if (oldResult !== newResult) expect(sawTargetMiss).toBe(true);
        else expect(newResult).toBe(oldResult);
      }
    }
    // The comparison only means something if the chains really carried ordinary spends: a
    // run in which every generated transfer failed would pass with zero coverage.
    expect(minedTransfers).toBeGreaterThan(0);
    expect(refusedTransfers).toBeLessThan(10 * 12);
  });
});