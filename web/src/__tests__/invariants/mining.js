// Quick work for the invariant tests: blocks on a chain without a search or a session.
import { candidateHash } from '../../lib/blockchain';
import { bitsOfZeros, meetsTarget } from '../../../../shared/bitcoin-block.mjs';

/** The first nonce whose hash meets the candidate's target. */
export function solve(candidate) {
  let nonce = 0;
  while (!meetsTarget(candidateHash(candidate, nonce), candidate.bits)) nonce++;
  return [nonce, candidateHash(candidate, nonce)];
}

/** Mines the next block at the easiest target, a minute after the last. `sample` is the measured search, when there is one. */
export function mineNext(chain, { miner = chain.getActiveMiner(), sample = null, time = chain.blockArray.at(-1).time + 60, easy = true } = {}) {
  // Blocks without a pause would soon be too hard for a test.
  if (easy) Object.assign(chain, { autoBits: bitsOfZeros(1), miningDifficulty: 1, samples: [], challenge: false });
  const candidate = chain.prepareCandidate(miner, { time });
  const outcome = chain.acceptBlock(candidate, ...solve(candidate), sample);
  if (outcome.status !== 'accepted') throw new Error(`The block was not accepted: ${outcome.status} ${outcome.reason ?? ''}`);
  return outcome.block;
}

/** Mines block `index` again, as a repair does. */
export function remine(chain, index) {
  const { candidate, error } = chain.prepareRemine(index, { difficulty: 1 });
  if (!candidate) throw new Error(error);
  const outcome = chain.acceptRemine(candidate, ...solve(candidate));
  if (outcome.status !== 'accepted') throw new Error(`The block was not mined again: ${outcome.status}`);
}

/** localStorage in memory; `room` is how many characters fit before it answers like a full one. */
export function memoryStorage(room = Infinity) {
  const items = new Map();
  return {
    items, room,
    getItem: key => items.get(key) ?? null,
    removeItem: key => { items.delete(key); },
    setItem(key, value) {
      if (value.length > this.room) throw new DOMException('full', 'QuotaExceededError');
      items.set(key, String(value));
    }
  };
}

/**
 * A chain that has seen everything: payments with change and references, halvings, a changed
 * target, two payments that wait. `edited` leaves an edit of a payment open in it.
 */
export function eventfulChain(createBlockchain, { blocks = 11, edited = false } = {}) {
  const chain = createBlockchain({ miningDifficulty: 1, halvingEvent: 4, participants: ['MinerA', 'MinerB', 'WalletC', 'WalletD'], miners: ['MinerA', 'MinerB'] });
  for (let height = 1; height <= blocks; height++) {
    const miner = chain.participants[height % 2];
    // Fast blocks, so the check after block 10 changes the target.
    mineNext(chain, { miner, easy: false, sample: { attempts: 40, ms: 3000 + 100 * height, pause: 0 } });
    if (height % 3 === 1) chain.createTransactionAtRate(miner.name, 'WalletC', 0.25 + height / 100, 5, height % 2 ? 'Invoice 7' : undefined);
    if (height % 4 === 1) chain.createTransactionAtRate(miner.name, 'WalletD', 0.5, 2);
  }
  chain.createTransactionAtRate('WalletC', 'WalletD', 0.01, 20);
  if (edited) chain.tamperTransaction(2, 1, 0.125);
  return chain;
}
