/**
 * Blockchain Simulacrum - Browser-compatible ES6 Port
 * Original by Valentic, Mirko (2021, CS50)
 * Ported for modern React web application
 */

import { expectedSeconds, meanSeconds, MIN_CHALLENGE, nextTarget, targetChange, validBits } from './miningTarget';
import { BLOCK_SPACE, DEFAULT_FEE_RATE, selectPayments } from './blockTemplate';
import { keyPairOf } from './secp256k1';
import { deriveWallet } from './wallet';
import genesis from '../../../shared/genesis.json';
import { bitsOfZeros, displayHash, headerHex, meetsTarget, merkleRoot, utf8Hex, zerosOfTarget } from '../../../shared/bitcoin-block.mjs';
import { BLOCK_VERSION, hashAtNonce, headerPrefix, isNonce, lastResult, sha256d } from './blockHeader';
import { addressOf, hash160 } from './tx/encoding';
import { createDescriber } from './tx/describe';
import { MAX_MEMO_BYTES, opReturnScript, p2pkhScript, p2pkScript } from './tx/script';
import { createCoinbase, Transaction } from './tx/transaction';
import { checkNext, MAX_MONEY, outpoint, selectCoins, validateChain } from './tx/utxo';
import { adjustedDifficulty, averagePace, CHECK_EVERY, checkWindowStart, isCheckHeight, MAX_DIFFICULTY, MIN_DIFFICULTY, nextCheckAfter } from './difficulty';

import { DEFAULT_COIN_NAME } from './coinName';
import { minerKey, walletKey } from './walletColors';
import { coinsOf } from './money';

export { Transaction };
export { BLOCK_SPACE, BLOCK_RESERVED_BYTES, MAX_BLOCK_BYTES, FEE_RATES, DEFAULT_FEE_RATE } from './blockTemplate';

/**
 * A result with a boolean flag is compared with `=== false`, not with `!`: the check of the components
 * has no `strictNullChecks` and does not tell the two members apart by `!`.
 *
 * @import { Bits, Satoshis, Zeros } from '../../../shared/bitcoin-block.mjs'
 * @import { Coins } from './money'
 * @import { PublicKey } from './secp256k1'
 * @import { Sample } from './miningTarget'
 * @import { BlockIssue, Coin, IssueReason, Ledger, Verified } from './tx/utxo'
 * @import { ColorKey, Uncolored } from './walletColors'
 * A participant of a chain. Its color key is chosen when it joins: a new `Participant` only knows its name.
 * @typedef {Participant & { colorKey: ColorKey | Uncolored }} Member
 * @typedef {{ success: false, error: string }} Refused
 * @typedef {{ success: true, error: null, participant: Member } | Refused} MemberResult
 */

// Participant class - wallet owners with cryptographic key pairs
export class Participant {
  /** @param {string} name @param {boolean} [isMiner] @param {string} [seedPhrase] */
  constructor(name, isMiner = false, seedPhrase) {
    this.name = name;
    // The color stays with the participant through a rename (web/src/components/workbench/minerColors.js).
    this.colorKey = String(name).toLowerCase();
    const wallet = deriveWallet(seedPhrase);
    try {
      this.keyPair = keyPairOf(wallet.privateKey);
    } finally {
      wallet.privateKey.fill(0);
    }
    this.publicKey = this.keyPair.publicKey;
    this.privateKey = this.keyPair.privateKey;
    this.pubKeyHash = hash160(this.publicKey);
    this.scriptPubKey = p2pkhScript(this.pubKeyHash);
    this.address = addressOf(this.pubKeyHash);
    this.seedPhrase = wallet.seedPhrase;
    // Miner properties
    this.isMiner = isMiner;
    this.hashpower = 5; // A weight (1–100): the nonces the miner tries per turn; its share of all weights is its chance
    this.minerEnabled = true; // Can toggle miner on/off
    this.blocksWon = 0; // Counter for blocks mined
    this.activeMiner = false; // Legacy compatibility
  }

  /** @param {string} name @param {string} seedPhrase */
  static fromSeedPhrase(name, seedPhrase, isMiner = false) {
    // Unlike new-wallet creation, recovery must never fall back to generation.
    if (typeof seedPhrase !== 'string') {
      throw new Error('Enter a valid English BIP39 recovery phrase.');
    }
    return new Participant(name, isMiner, seedPhrase);
  }
}

/** @type {(participant: Participant, colorKey: ColorKey | Uncolored) => Member} */
const withColor = (participant, colorKey) => Object.assign(participant, { colorKey });

// Bitcoin's merkle root over the transactions' txids. A transaction's `createHash()` in
// display order is all the block reads from it.
export function transactionRoot(/** @type {readonly Pick<Transaction, 'createHash'>[]} */ transactions) {
  return merkleRoot(transactions.map(tx => tx.createHash()), sha256d);
}

// A block: an 80-byte Bitcoin header (version, previous hash, merkle root, time in seconds,
// compact bits, nonce) committing to its transactions through the root. `difficulty` is
// the number of leading hex zeros `bits` demands, the unit the UI speaks in.
export class Block {
  // Private like the txid of a Transaction: an unchanged block costs no SHA-256.
  #hash = lastResult();

  /** @param {number} time @param {Transaction[]} transactions @param {string} previousHash @param {Bits} bits */
  constructor(time, transactions, previousHash, bits) {
    this.version = BLOCK_VERSION;
    this.time = time;
    this.transactions = transactions;
    this.previousHash = previousHash;
    this.bits = bits;
    this.difficulty = zerosOfTarget(bits);
    this.txRoot = transactionRoot(transactions);
    this.nonce = 0;
    this.hash = this.createHash();
  }

  // The header as mined, with the stored root.
  header() {
    return { version: this.version, previousHash: this.previousHash, merkleRoot: this.txRoot,
      time: this.time, bits: this.bits, nonce: this.nonce };
  }

  // Recomputes the root from the current transactions, so editing any
  // transaction after mining changes this hash.
  createHash() {
    const txids = this.transactions.map(tx => tx.createHash());
    const header = this.header();
    return this.#hash(txids + headerHex(header),
      () => displayHash(headerHex({ ...header, merkleRoot: merkleRoot(txids, sha256d) }), sha256d));
  }

  isValid() {
    return this.hash === this.createHash();
  }
}

/**
 * What the chain adds to a block it accepted or loaded. Types only: a field declared on the class
 * would become part of every block.
 * @typedef {Block & { halved?: boolean, subsidy?: Satoshis, retarget?: Retarget | null, seconds?: number | null }} MinedBlock
 * @typedef {ReturnType<Blockchain['prepareCandidate']>} Candidate
 * @typedef {Extract<ReturnType<Blockchain['prepareRemine']>, { success: true }>['candidate']} RemineCandidate
 * @typedef {{ bits: Bits, header: string }} Work  All that a proof depends on.
 * @typedef {'hash-mismatch' | 'target-miss'} ProofProblem
 * @typedef {'valid' | 'hash-mismatch' | 'link-broken' | 'signature-invalid' | 'transaction-invalid' | 'built-on-broken'} BlockStatus
 * What inspectBlocks says about a block. `status` names only the first problem; the views show every check.
 * @typedef {{ index: number, storedHash: string, computedHash: string, hashMatches: boolean, meetsTarget: boolean, linkIntact: boolean,
 *   signaturesValid: boolean, builtOnBroken: boolean, status: BlockStatus, issue: BlockIssue | null, fees: Satoshis | null }} BlockCheck
 * The coins, change and fee a transfer would use, all in satoshis.
 * @typedef {{ funded: false, balance: Satoshis, required: Satoshis }
 *   | { funded: true, coins: Coin[], amount: Satoshis, fee: Satoshis, change: Satoshis }} Plan
 * @typedef {'invalid' | 'unchanged' | 'needs-reset' | 'applied'} SettingOutcome
 * @typedef {ReturnType<Blockchain['toSaved']>} SavedChain
 * @typedef {import('./miningTarget').Retarget} Retarget
 */

export const GENESIS = genesis;

export function createGenesisBlock() {
  const { header } = genesis;
  const block = new Block(header.time, [Transaction.parse(genesis.coinbaseHex)], genesis.anchor.hash, header.bits);
  block.version = header.version;
  block.nonce = header.nonce;
  block.hash = block.createHash();
  return block;
}

// Hash of a candidate block at a given nonce; equals Block.createHash for the
// block that acceptBlock builds from the same candidate and nonce.
export function candidateHash(/** @type {{ header: string }} */ candidate, /** @type {number} */ nonce) {
  return hashAtNonce(candidate.header, nonce);
}

// Why a claimed proof for `candidate` fails, or null.
/** @type {(candidate: Work, nonce: number, hash: string) => ProofProblem | null} */
function proofProblem(candidate, nonce, hash) {
  if (!isNonce(nonce) || hash !== candidateHash(candidate, nonce)) return 'hash-mismatch';
  return meetsTarget(hash, candidate.bits) ? null : 'target-miss';
}

const WALLET_NAME = /^[A-Za-z0-9]{2,16}$/;
// Race lanes stay readable in the Next block card up to this many miners.
export const MAX_MINERS = 6;
export const MIN_HALVING_INTERVAL = 2;
export const MAX_HALVING_INTERVAL = 100;
// The factory default. The setter answers `invalid` for it (it is not the interval a learner
// sets); `fromSaved` admits exactly this value so a save from a config that left halvingEvent
// out keeps loading, without opening the range to any other out-of-range setting.
export const DEFAULT_HALVING_INTERVAL = 210000;
// The target block time a learner may set, in seconds; the retarget steers towards it.
export const DEFAULT_TARGET_SECONDS = 10;
export const MIN_TARGET_SECONDS = 1;
export const MAX_TARGET_SECONDS = 600;
// Hashpower is a weight of 1–100; a learner sets a miner's share of the enabled miners'
// hashpower in percent, between MIN_SHARE and MAX_SHARE.
export const MAX_HASHPOWER = 100;
export const MIN_SHARE = 5;
export const MAX_SHARE = 90;
const clampHashpower = (/** @type {number} */ value) => Math.max(1, Math.min(MAX_HASHPOWER, Math.round(Number(value) || 5)));
export const DEFAULT_FEE = 0.00000001;
// Bytes of a legacy transaction with P2PKH inputs and outputs: version, counts and locktime,
// each input with a signature of at most 72 bytes and a compressed key, each output. A memo
// adds an OP_RETURN output. Used to price a transfer at a fee rate before it is signed.
const INPUT_BYTES = 148;
const estimateSize = (/** @type {{ inputs: number, change: boolean, memoBytes: number }} */ { inputs, change, memoBytes }) => 10 + INPUT_BYTES * inputs + 34 * (change ? 2 : 1) +
  (memoBytes ? 10 + (memoBytes > 75 ? 2 : 1) + memoBytes : 0);
/** @type {(coins: number) => Satoshis} */
const satoshis = coins => Math.round(coins * 1e8);

// Price the same amounts we can actually send. A fraction of a satoshi must never round to zero.
export const validPaymentAmount = (/** @type {number} */ amount) =>
  Number.isFinite(amount) && amount > 0 && Number(amount.toFixed(8)) === amount;
const walletScript = (/** @type {PublicKey} */ publicKey) => p2pkhScript(hash160(publicKey));
/** @type {(coins: { value: Satoshis }[]) => Satoshis} */
const sumValues = coins => coins.reduce((sum, coin) => sum + coin.value, 0);
// Integer satoshis of a block reward in coins, the coinbase subsidy.
/** @type {(reward: number) => Satoshis} */
const subsidyOf = reward => Math.floor(reward * 1e8);

// The saved form (lib/chainStore.js adds the storage key and version around it).
const HASH = /^[0-9a-f]{64}$/;
const HEX = /^(?:[0-9a-f]{2})+$/;
const isCount = (/** @type {number} */ value) => Number.isSafeInteger(value) && value >= 0;
/** @type {(reason: string) => never} */
const fail = reason => { throw new Error(`Saved chain refused: ${reason}`); };
const isDifficulty = (/** @type {number} */ n) => Number.isInteger(n) && n >= MIN_DIFFICULTY && n <= MAX_DIFFICULTY;
// The halving interval a learner may set, in blocks; one predicate for the setter and fromSaved.
const isHalvingInterval = (/** @type {number} */ n) => Number.isInteger(n) && n >= MIN_HALVING_INTERVAL && n <= MAX_HALVING_INTERVAL;
const isTargetSeconds = (/** @type {number | null | undefined} */ n) => typeof n === 'number' && Number.isFinite(n) && n >= MIN_TARGET_SECONDS && n <= MAX_TARGET_SECONDS;
// A recorded retarget as saved: `{ from, to }`, with the targets before and after, and the target
// block time and pace the check used, when plausible (an older save carries neither, or not yet `expected`).
/** @type {(record: Retarget | null) => Retarget | null} */
const retargetOf = record => {
  if (!(record && isDifficulty(record.from) && isDifficulty(record.to))) return null;
  const { from, to, fromBits, toBits } = record;
  const bits = fromBits && toBits && validBits(fromBits) && validBits(toBits) && fromBits !== toBits
    && zerosOfTarget(fromBits) === from && zerosOfTarget(toBits) === to ? { fromBits, toBits } : null;
  if (from === to && !bits) return null;
  const facts = isTargetSeconds(record.targetSeconds) && typeof record.seconds === 'number' && Number.isFinite(record.seconds) && record.seconds >= 0
    ? { targetSeconds: record.targetSeconds, seconds: record.seconds, ...(record.measured === true && { measured: true }),
      ...(typeof record.expected === 'number' && Number.isFinite(record.expected) && record.expected >= 0 && { expected: record.expected }) } : {};
  return /** @type {Retarget} of a save, checked above */ ({ from, to, ...bits, ...facts });
};

// The block reward, in coins, of a block at `height` after the newest one and up to the
// next halving: half the newest block's reward at a halving height. The one reward rule
// of the candidate (prepareCandidate) and of what the views show (nextBlock).
function rewardAt(/** @type {Blockchain} */ chain, /** @type {number} */ height) {
  return height % chain.halvingEvent === 0 ? chain.blockReward / 2 : chain.blockReward;
}

// The pace the check at `height` measures: average seconds per block over its window.
function checkPaceAt(/** @type {Blockchain} */ chain, /** @type {number} */ height) {
  return averagePace(chain.blockArray, checkWindowStart(height), height);
}

// The difficulty after the block at `height` of `chain`: at a check height the pace of the
// blocks the check measures moves it towards the target block time (lib/difficulty.js).
function retargetAt(/** @type {Blockchain} */ chain, /** @type {number} */ height, /** @type {Zeros} */ current) {
  if (!isCheckHeight(height)) return current;
  return adjustedDifficulty(current, checkPaceAt(chain, height), chain.targetSeconds);
}

export function blockRecord(/** @type {MinedBlock} */ block) {
  return {
    version: block.version, time: block.time, previousHash: block.previousHash, bits: block.bits, difficulty: block.difficulty,
    txRoot: block.txRoot, nonce: block.nonce, hash: block.hash, halved: block.halved === true,
    // Written for older pages still open; a load derives it from `halved` (Blockchain.fromSaved).
    subsidy: block.subsidy ?? null, retarget: block.retarget ?? null, seconds: block.seconds ?? null,
    transactions: block.transactions.map(tx => tx.serialize())
  };
}

// Blockchain class - the main chain management
export class Blockchain {
  /** @param {string} name @param {Zeros} [miningDifficulty] */
  constructor(name, miningDifficulty = 3, blockReward = 3.125, halvingEvent = DEFAULT_HALVING_INTERVAL, targetSeconds = DEFAULT_TARGET_SECONDS) {
    this.name = name;
    /** @type {Zeros} */
    this.miningDifficulty = miningDifficulty;
    // The reward of the newest block; the next block pays it, or half of it at a halving height (rewardAt).
    this.blockReward = blockReward;
    this.halvingEvent = halvingEvent;
    // The target block time the retarget in acceptBlock steers towards, in seconds.
    this.targetSeconds = targetSeconds;
    /** @type {Sample[]} */
    this.samples = [];
    this.autoBits = bitsOfZeros(miningDifficulty);
    this.challenge = false;
    /** @type {Member[]} */
    this.participants = [];
    /** @type {MinedBlock[]} */
    this.blockArray = [this.createGenesisBlock()];
    /** @type {Transaction[]} */
    this.memPool = [];
    /** @type {{ blockNumber: number, nonce: number, hash: string }[]} */
    this.miningLog = [];
    // Script verification results by "txid:input"; a txid commits to everything they depend on.
    /** @type {Verified} */
    this.verified = new Map();
    // Bumped by every change to blocks or mempool, so one state is walked once.
    this.revision = 0;
    /** @type {{ revision: number, ledger: Ledger | null }} */
    this.walked = { revision: -1, ledger: null };
    // Original values of tampered outputs, keyed "block:tx"; set once per edit.
    /** @type {Map<string, { blockIndex: number, txIndex: number, value: Satoshis }>} */
    this.tamperedOriginals = new Map();
    // Set by every change to an already mined block (tamper, undo, re-mine).
    this.historyEdited = false;
    // Last change per historical height in this session, for incremental saves.
    /** @type {Map<number, number>} */
    this.editedAt = new Map();
  }

  recordEdit(/** @type {number} */ height) {
    this.historyEdited = true;
    this.editedAt.set(Number(height), ++this.revision);
  }

  // Whether a new block may be appended. acceptBlock only extends a valid tip,
  // so the chain can only turn invalid through an edit of its history; the full
  // re-validation (every hash and signature) is needed only after one.
  canExtend() {
    return !this.historyEdited || this.isChainValid();
  }

  // The fixed genesis block of proofofwork.fyi (shared/genesis.json): built on a
  // Bitcoin block of its launch day, with one unspendable coinbase carrying its
  // memo, like Satoshi's. Every chain and every pool proof starts from this hash.
  createGenesisBlock() {
    return createGenesisBlock();
  }

  addParticipant(/** @type {string} */ name, isMiner = false) {
    const participant = new Participant(name, isMiner);
    const key = participant.colorKey;
    const member = withColor(participant, isMiner ? minerKey(key) : walletKey(key, this.participants));
    this.participants.push(member);
    return member;
  }

  // A wallet the learner creates: a non-miner participant that starts without coins.
  addWallet(/** @type {string} */ name) {
    return this.addNamed(name, false);
  }

  // Whether one more miner may join the race (MAX_MINERS).
  canAddMiner() {
    return this.participants.filter(p => p.isMiner).length < MAX_MINERS;
  }

  // A miner the learner creates: a wallet that races from the next block on with the
  // default hashpower. Miners and wallets share one name space.
  /** @type {(name: string) => MemberResult} */
  addMiner(name) {
    if (!this.canAddMiner()) {
      return { success: false, error: `At most ${MAX_MINERS} miners race in this simulation.` };
    }
    // The new miner joins with the average hashpower of the enabled miners: an equal share.
    const racing = this.getActiveMiners();
    const result = this.addNamed(name, true);
    // Give added miners distinct colors that survive a rename or reload.
    if (result.success) {
      const used = new Set(this.participants.filter(p => p.isMiner).map(p => p.colorKey));
      result.participant.colorKey = /** @type {const} */ (['spare', 'sea', 'rose']).find(key => !used.has(key)) ?? 'spare';
      if (racing.length) result.participant.hashpower = clampHashpower(racing.reduce((sum, p) => sum + p.hashpower, 0) / racing.length);
    }
    return result;
  }

  /** @type {(name: string, isMiner: boolean) => MemberResult} */
  addNamed(name, isMiner) {
    const checked = this.checkName(name, isMiner ? 'miner' : 'wallet');
    if (checked.success === false) return checked;
    const participant = this.addParticipant(checked.name, isMiner);
    return { success: true, error: null, participant };
  }

  // The shared name rule: 2–16 letters or digits, unique regardless of letter case.
  /** @type {(name: string, noun: string, except?: Participant | null) => { success: true, error: null, name: string } | Refused} */
  checkName(name, noun, except = null) {
    const trimmed = typeof name === 'string' ? name.trim() : '';
    if (!WALLET_NAME.test(trimmed)) return { success: false, error: `Use 2–16 letters or digits for the ${noun} name.` };
    const taken = this.participants.some(p => p !== except && p.name.toLowerCase() === trimmed.toLowerCase());
    if (taken) return { success: false, error: `A wallet named ${trimmed} already exists.` };
    return { success: true, error: null, name: trimmed };
  }

  // A new display name for a participant. Blocks and transactions store scripts, not
  // names, so every view shows the new name; the participant keeps its keys and color.
  /** @type {(name: string, next: string) => MemberResult} */
  renameParticipant(name, next) {
    const participant = this.getParticipantByName(name);
    if (!participant) return { success: false, error: `${name} does not exist.` };
    const checked = this.checkName(next, participant.isMiner ? 'miner' : 'wallet', participant);
    if (checked.success === false) return checked;
    participant.name = checked.name;
    return { success: true, error: null, participant };
  }

  getParticipantByName(/** @type {string} */ name) {
    return this.participants.find(p => p.name === name);
  }

  setMiner(/** @type {string} */ name) {
    const participant = this.getParticipantByName(name);
    if (participant) {
      participant.isMiner = true;
      participant.activeMiner = true;
    }
    return participant;
  }

  getActiveMiner() {
    // Legacy: return first active miner
    return this.participants.find(p => p.isMiner && p.minerEnabled);
  }

  getActiveMiners() {
    // Return all enabled miners
    return this.participants.filter(p => p.isMiner && p.minerEnabled);
  }

  toggleMiner(/** @type {string} */ name) {
    const participant = this.getParticipantByName(name);
    if (participant && participant.isMiner) {
      participant.minerEnabled = !participant.minerEnabled;
    }
    return participant;
  }

  // Gives an enabled miner `percent` of the enabled miners' hashpower (MIN_SHARE–MAX_SHARE).
  // The others share the rest in their previous proportion; the weights then add up to 100.
  // Returns the new weights by name, or null when the miner does not race or races alone.
  setMinerShare(/** @type {string} */ name, /** @type {number | string} */ percent) {
    const racing = this.getActiveMiners();
    const miner = racing.find(p => p.name === name);
    if (!miner || racing.length < 2 || !Number.isFinite(Number(percent))) return null;
    const share = Math.max(MIN_SHARE, Math.min(MAX_SHARE, Math.round(Number(percent))));
    const others = racing.filter(p => p !== miner);
    const rest = MAX_HASHPOWER - share;
    const before = others.reduce((sum, p) => sum + p.hashpower, 0);
    // Largest remainders keep the sum exact; every other miner keeps at least weight 1.
    const exact = others.map(p => (before > 0 ? p.hashpower / before : 1 / others.length) * rest);
    const weights = exact.map(value => Math.max(1, Math.floor(value)));
    let left = rest - weights.reduce((sum, w) => sum + w, 0);
    const order = exact.map((value, i) => i).sort((a, b) => (exact[b] - Math.floor(exact[b])) - (exact[a] - Math.floor(exact[a])));
    for (let k = 0; left > 0; k++, left--) weights[order[k % order.length]]++;
    for (let k = 0; left < 0; k++) { const i = order[order.length - 1 - (k % order.length)]; if (weights[i] > 1) { weights[i]--; left++; } }
    miner.hashpower = share;
    others.forEach((p, i) => { p.hashpower = weights[i]; });
    return Object.fromEntries(racing.map(p => [p.name, p.hashpower]));
  }

  incrementBlocksWon(/** @type {PublicKey} */ minerPublicKey) {
    const participant = this.participants.find(p => p.publicKey === minerPublicKey);
    if (participant) {
      participant.blocksWon++;
    }
    return participant;
  }

  // The UTXO set and every rule check, computed from the blocks and the mempool (./tx/utxo.js).
  ledger() {
    let { revision, ledger } = this.walked;
    if (!ledger || revision !== this.revision) {
      ledger = validateChain(this.blockArray, this.memPool, this.verified);
      this.walked = { revision: this.revision, ledger };
    }
    return ledger;
  }

  // Unspent outputs a key can spend; `pending` includes the mempool, which also spends coins.
  coinsOf(/** @type {PublicKey} */ publicKey, { pending = false } = {}) {
    const script = walletScript(publicKey);
    const ledger = this.ledger();
    return [...(pending ? ledger.pending : ledger.confirmed).values()].filter(coin => coin.scriptPubKey === script);
  }

  // Balance including pending mempool transactions, what a wallet can still spend.
  // In coins, so to read only: planSpend decides in satoshis whether a payment is covered.
  calculateBalance(/** @type {PublicKey} */ publicKey) {
    return coinsOf(sumValues(this.coinsOf(publicKey, { pending: true })));
  }

  // Confirmed balance only (for display): the sum of the wallet's unspent outputs.
  calculateConfirmedBalance(/** @type {PublicKey} */ publicKey) {
    return coinsOf(sumValues(this.coinsOf(publicKey)));
  }

  getAllBalances() {
    const { confirmed } = this.ledger();
    /** @type {Map<string, Coin[]>} */
    const byScript = new Map();
    for (const coin of confirmed.values()) {
      const group = byScript.get(coin.scriptPubKey);
      if (group) group.push(coin);
      else byScript.set(coin.scriptPubKey, [coin]);
    }
    return this.participants.map(p => {
      const coins = byScript.get(p.scriptPubKey)?.slice() ?? [];
      return { name: p.name, publicKey: p.publicKey, balance: coinsOf(sumValues(coins)), coins, isMiner: p.isMiner && p.minerEnabled };
    });
  }

  // The most satoshis one payment with a `reference` can move and still fit into a block: the
  // largest coins, as many as BLOCK_SPACE has room for. A wallet of many small coins holds more.
  largestSpend(/** @type {PublicKey} */ publicKey, reference = '') {
    const memoBytes = utf8Hex(reference).length / 2;
    const room = BLOCK_SPACE - estimateSize({ inputs: 0, change: true, memoBytes });
    return sumValues(this.coinsOf(publicKey, { pending: true }).sort((a, b) => b.value - a.value)
      .slice(0, Math.floor(room / INPUT_BYTES)));
  }

  // The coins, change and fee a transfer would use; nothing is created. Reads the coins including the mempool.
  /** @type {(sender: Participant, amount: Satoshis, fee: Satoshis) => Plan} */
  planSpend(sender, amount, fee) {
    const coins = this.coinsOf(sender.publicKey, { pending: true });
    const selection = selectCoins(coins, amount + fee);
    if (!selection) return { funded: false, balance: sumValues(coins), required: amount + fee };
    return { funded: true, coins: selection.coins, amount, fee, change: selection.total - amount - fee };
  }

  // What the transaction form shows before anything is signed.
  previewTransaction(/** @type {string} */ senderName, /** @type {number} */ amount, transactionFee = DEFAULT_FEE) {
    const sender = this.getParticipantByName(senderName);
    if (!sender || !validPaymentAmount(amount)) return null;
    return this.planSpend(sender, satoshis(amount), satoshis(transactionFee));
  }

  // A transfer priced at `feeRate` satoshis per byte: the fee follows the size, the size
  // follows the coins it needs, so the plan settles in a few rounds. `size` is the
  // estimate the fee was priced on; a signature one byte shorter leaves the rate a little higher.
  planAtRate(/** @type {string} */ senderName, /** @type {number} */ amount, feeRate = DEFAULT_FEE_RATE, reference = '') {
    const sender = this.getParticipantByName(senderName);
    if (!sender || !validPaymentAmount(amount) || !Number.isFinite(feeRate) || feeRate < 0) return null;
    const value = satoshis(amount);
    const memoBytes = reference ? utf8Hex(reference).length / 2 : 0;
    if (memoBytes > MAX_MEMO_BYTES) return null;
    let inputs = 1;
    /** @type {Plan | null} */
    let plan = null;
    for (let round = 0; round < 8; round++) {
      const withChange = estimateSize({ inputs, change: true, memoBytes });
      plan = this.planSpend(sender, value, Math.ceil(feeRate * withChange));
      if (!plan.funded) return { ...plan, feeRate };
      if (plan.coins.length !== inputs) { inputs = plan.coins.length; continue; }
      // Without change the transaction is smaller; the same coins pay that size's fee.
      const size = plan.change > 0 ? withChange : estimateSize({ inputs, change: false, memoBytes });
      return { ...plan, size, feeRate };
    }
    return plan && { ...plan, feeRate };
  }

  /** @param {string} senderName @param {string} recipientName @param {number} amount @param {number} [feeRate] @param {string} [reference] */
  createTransactionAtRate(senderName, recipientName, amount, feeRate = DEFAULT_FEE_RATE, reference) {
    if (!Number.isFinite(feeRate) || feeRate < 0) throw new Error('Fee rate must be zero or more satoshis per byte.');
    const plan = this.planAtRate(senderName, amount, feeRate, reference);
    if (plan?.funded === false) throw new Error(`Insufficient funds. Balance: ${plan.balance / 1e8}, Required: ${plan.required / 1e8}`);
    // Without a plan (unknown sender or invalid amount) createTransaction names the problem.
    return this.createTransaction(senderName, recipientName, amount, plan ? plan.fee / 1e8 : 0, reference);
  }

  // Which pending transactions the next block has room for, as a miner chooses them, like
  // Bitcoin Core: a transaction goes in together with the pending ones it spends from (its
  // package), and the package with the highest fee per byte that still fits into BLOCK_SPACE
  // goes first. So a child with a high fee pulls its cheap parent along (child pays for
  // parent). `included` holds mempool indices in block order, parents before children;
  // `waiting` explains every other entry: `full` (no room left), `parent` (it spends a pending
  // transaction that has no room), `invalid` (an edit of history orphaned it) or `late` (it is not
  // among the first `closed` entries, from which a running search took its payments). `rate` is a
  // transaction's own fee per byte, in satoshis.
  blockTemplate(space = BLOCK_SPACE, closed = this.memPool.length) {
    const ledger = this.ledger();
    const position = new Map(this.memPool.map((tx, index) => [tx.createHash(), index]));
    const payments = this.memPool.map((tx, index) => {
      const { valid, fee } = ledger.memPool[index];
      const parents = [...new Set(tx.inputs.map(input => position.get(input.txid)).filter(parent => parent !== undefined))];
      return { size: tx.size, fee, valid, parents };
    });
    return selectPayments(payments, space, closed);
  }

  // Mempool policy: the transaction must spend existing unspent coins with valid scripts and
  // create no value. A coin already spent by a pending transaction is a double spend. One larger
  // than BLOCK_SPACE would wait forever, so it is refused, like Bitcoin Core's size limit.
  /** @type {(tx: Transaction) => { success: true, reason: null } | { success: false, reason: IssueReason | 'too-large' }} */
  acceptToMempool(tx) {
    if (tx.size > BLOCK_SPACE) return { success: false, reason: 'too-large' };
    const check = checkNext(tx, this.ledger(), this.verified);
    if (!check.valid) return { success: false, reason: check.issues[0].reason };
    this.memPool.push(tx);
    this.revision++;
    return { success: true, reason: null };
  }

  /** @param {string} senderName @param {string} recipientName @param {number} amount @param {number} transactionFee @param {string} [reference] */
  createTransaction(senderName, recipientName, amount, transactionFee, reference) {
    if (!validPaymentAmount(amount)) {
      throw new Error('Amount must be greater than zero with up to 8 decimal places.');
    }
    if (!Number.isFinite(transactionFee) || transactionFee < 0 || Number(transactionFee.toFixed(8)) !== transactionFee) {
      throw new Error('Fee must be zero or more with up to 8 decimal places.');
    }
    if (senderName === recipientName) throw new Error('Sender and recipient must be different wallets.');
    const sender = this.getParticipantByName(senderName);
    const recipient = this.getParticipantByName(recipientName);

    if (!sender || !recipient) {
      throw new Error('Sender or recipient not found. Choose an existing wallet.');
    }
    const memo = reference ? utf8Hex(reference) : '';
    if (memo.length / 2 > MAX_MEMO_BYTES) throw new Error(`Reference must fit in ${MAX_MEMO_BYTES} bytes`);

    const plan = this.planSpend(sender, satoshis(amount), satoshis(transactionFee));
    if (plan.funded === false) {
      throw new Error(`Insufficient funds. Balance: ${plan.balance / 1e8}, Required: ${plan.required / 1e8}`);
    }
    const outputs = [{ value: plan.amount, scriptPubKey: recipient.scriptPubKey }];
    if (plan.change > 0) outputs.push({ value: plan.change, scriptPubKey: sender.scriptPubKey });
    if (memo) outputs.push({ value: 0, scriptPubKey: opReturnScript(memo) });
    const tx = new Transaction({ inputs: plan.coins.map(({ txid, vout }) => ({ txid, vout })), outputs });
    plan.coins.forEach((coin, index) => tx.signInput(index, sender.keyPair, coin.scriptPubKey));
    const accepted = this.acceptToMempool(tx);
    if (!accepted.success) throw new Error(`Transaction rejected: ${accepted.reason}`);
    return tx;
  }

  // A header's time may equal its predecessor's, never run behind it.
  nextBlockTime() {
    return Math.max(Math.floor(Date.now() / 1000), this.tip.time);
  }

  // The newest block; genesis is always there.
  get tip() {
    return this.blockArray[this.blockArray.length - 1];
  }

  // What the chain says about the next block it will accept: its height, its subsidy in
  // satoshis (halved at a halving height), the difficulty and bits it must meet, and how far
  // the next halving (with the subsidy the block there pays) and the next difficulty check
  // are. `in` counts the blocks still to be mined up to and including the one at `at`, so
  // `in` is 1 when the next block is that block.
  nextBlock() {
    const tip = this.blockArray.length - 1;
    const height = tip + 1;
    const halvingAt = Math.ceil(height / this.halvingEvent) * this.halvingEvent;
    const checkAt = nextCheckAfter(tip);
    return {
      height,
      subsidy: subsidyOf(rewardAt(this, height)),
      difficulty: this.miningDifficulty,
      bits: this.currentBits,
      halving: { at: halvingAt, in: halvingAt - tip, subsidy: subsidyOf(rewardAt(this, halvingAt)) },
      check: { at: checkAt, in: checkAt - tip }
    };
  }

  get currentBits() {
    return this.challenge ? bitsOfZeros(this.miningDifficulty) : this.autoBits;
  }

  resumeAdjustment() {
    if (!this.challenge) return false;
    this.challenge = false;
    this.miningDifficulty = zerosOfTarget(this.autoBits);
    this.samples = [];
    return true;
  }

  // Whether lowering the difficulty starts a new chain (ADR 0004): as soon as a block
  // follows genesis, a chain of easier blocks could otherwise outgrow one of more work.
  loweringStartsNewChain() {
    return this.blockArray.length > 1;
  }

  // A difficulty for the next blocks. `needs-reset` leaves the chain unchanged: the learner
  // lowers it only together with a new chain (ADR 0004); the automatic adjustment ('auto') may lower.
  /** @type {(value: number | string, options?: { source?: 'manual' | 'auto' | 'challenge' | null }) => { outcome: SettingOutcome }} */
  requestDifficulty(value, { source = null } = {}) {
    const n = Number(value);
    if (!isDifficulty(n)) return { outcome: 'invalid' };
    const challenge = source === 'challenge';
    if (challenge && n < MIN_CHALLENGE) return { outcome: 'invalid' };
    if (n === this.miningDifficulty && challenge === this.challenge) return { outcome: 'unchanged' };
    if (bitsOfZeros(n) > this.currentBits && source !== 'auto' && this.loweringStartsNewChain()) return { outcome: 'needs-reset' };
    this.challenge = challenge;
    if (!challenge) this.autoBits = bitsOfZeros(n);
    this.samples = [];
    this.miningDifficulty = n;
    return { outcome: 'applied' };
  }

  // A new halving interval (MIN_HALVING_INTERVAL–MAX_HALVING_INTERVAL blocks) from the next block on.
  /** @type {(value: number | string) => { outcome: SettingOutcome }} */
  setHalvingInterval(value) {
    const n = Number(value);
    if (!isHalvingInterval(n)) return { outcome: 'invalid' };
    if (n === this.halvingEvent) return { outcome: 'unchanged' };
    this.halvingEvent = n;
    return { outcome: 'applied' };
  }

  // A new target block time (MIN_TARGET_SECONDS–MAX_TARGET_SECONDS) for the next difficulty checks.
  /** @type {(value: number | string) => { outcome: SettingOutcome }} */
  setTargetSeconds(value) {
    const n = Number(value);
    if (!isTargetSeconds(n)) return { outcome: 'invalid' };
    if (n === this.targetSeconds) return { outcome: 'unchanged' };
    // A shorter preset must not leave the learner waiting through ten slow blocks.
    // Reuse the last measured rate, never making the target harder on a speed-up.
    if (!this.challenge && n < this.targetSeconds && this.samples.length) {
      const reached = nextTarget(this.autoBits, this.samples, n);
      if (reached > this.autoBits) this.autoBits = reached;
      this.miningDifficulty = zerosOfTarget(this.autoBits);
    }
    this.targetSeconds = n;
    return { outcome: 'applied' };
  }

  // Freeze the work for one miner: everything except the nonce is fixed here, so a
  // search only varies the last four header bytes. A further extraNonce changes the
  // coinbase and with it the root, which opens a fresh nonce space. A `signature` writes
  // the miner's name into the coinbase and commits it to a leaderboard round. `closed` keeps the
  // payments of a search that goes on with a fresh nonce space: what came later stays out.
  /**
   * @param {Pick<Participant, 'scriptPubKey' | 'publicKey'>} miner
   * @param {{ time?: number, extraNonce?: number, closed?: number, signature?: Pick<import('./poolProof').Signature, 'name' | 'commitment'> | null }} [options]
   */
  prepareCandidate(miner, { time = this.nextBlockTime(), extraNonce = 0, closed, signature = null } = {}) {
    const height = this.blockArray.length;
    const reward = rewardAt(this, height);
    // The block takes what fits, highest fee rate first (blockTemplate). An edit of history can
    // orphan a pending transaction; it stays for an undo but stays out of the block.
    const template = this.blockTemplate(BLOCK_SPACE, closed);
    const included = template.included.map(index => this.memPool[index]);
    const fees = template.fees;
    const subsidy = subsidyOf(reward);
    const difficulty = this.miningDifficulty;
    const bits = this.currentBits;
    const coinbase = createCoinbase({ height, value: subsidy + fees, recipientScript: miner.scriptPubKey, extraNonce,
      ...(signature ? { tag: signature.name, commitment: signature.commitment } : {}) });
    const transactions = Object.freeze([coinbase, ...included]);
    const previousHash = this.blockArray[height - 1].hash;
    const txRoot = transactionRoot(transactions);
    return Object.freeze({
      previousHash,
      time,
      difficulty,
      bits,
      extraNonce,
      reward,
      subsidy,
      halved: reward !== this.blockReward,
      transactions,
      minerPublicKey: miner.publicKey,
      height,
      txRoot,
      header: headerPrefix({ version: BLOCK_VERSION, previousHash, merkleRoot: txRoot, time, bits })
    });
  }

  // Append a solved candidate. Nothing changes unless the proof is valid and
  // the candidate still extends the current tip. At a check height the block ends a
  // difficulty check (retargetAt): a changed target applies from the next block on and is
  // recorded on this block as `retarget: { from, to, fromBits, toBits, targetSeconds, seconds }`:
  // leading zeros (often the same) and target before and after, with the target block time
  // and the measured pace the check used; null when the target stays. A later
  // setting or re-mine leaves the record as it was (issue #110).
  // `slowMs`: how long the search ran in slow motion. It belongs to the time of the block and not to the sample.
  /**
   * @type {(candidate: Candidate, nonce: number, hash: string, sample?: Sample | null, slowMs?: number) => { status: 'rejected', reason: ProofProblem }
   *   | { status: 'stale' } | { status: 'accepted', block: MinedBlock, retarget: Retarget | null }}
   */
  acceptBlock(candidate, nonce, hash, sample = null, slowMs = 0) {
    const problem = proofProblem(candidate, nonce, hash);
    if (problem) return { status: 'rejected', reason: problem };
    if (this.blockArray.length !== candidate.height || this.tip.hash !== candidate.previousHash) {
      return { status: 'stale' };
    }
    if (candidate.bits !== this.currentBits) return { status: 'stale' };
    /** @type {MinedBlock} */
    const block = new Block(candidate.time, [...candidate.transactions], candidate.previousHash, candidate.bits);
    block.nonce = nonce;
    block.hash = hash;
    block.halved = candidate.halved;
    block.subsidy = candidate.subsidy;
    this.blockArray.push(block);
    // The block may spend the coin of an edited reward. An undo would take that coin away for good,
    // so from here on the edit is part of the history.
    const parents = new Set(block.transactions.flatMap(tx => tx.inputs.map(input => input.txid)));
    for (const [key, { blockIndex, txIndex }] of this.tamperedOriginals) {
      if (parents.has(this.blockArray[blockIndex].transactions[txIndex].createHash())) this.tamperedOriginals.delete(key);
    }
    this.revision++;
    // Everything the block spent, and every entry it invalidated, leaves the mempool.
    const { memPool } = this.ledger();
    this.memPool = this.memPool.filter((_, i) => memPool[i].valid);
    this.revision++;
    this.blockReward = candidate.reward;
    this.incrementBlocksWon(candidate.minerPublicKey);
    this.miningLog.push({ blockNumber: candidate.height, nonce, hash });
    const from = this.miningDifficulty;
    if (sample) {
      this.samples = [...this.samples.slice(1 - CHECK_EVERY), sample];
      // The header is stamped when its search starts, so only the race knows how long the block took.
      block.seconds = Math.round((sample.ms + slowMs + sample.pause) / 100) / 10;
    }
    if (!this.challenge && isCheckHeight(candidate.height)) {
      // A caller without search metrics (e.g. historical replay) only has header times.
      this.autoBits = sample ? nextTarget(candidate.bits, this.samples, this.targetSeconds)
        : bitsOfZeros(retargetAt(this, candidate.height, from));
    }
    const to = zerosOfTarget(this.currentBits);
    const toBits = this.currentBits;
    const retarget = targetChange(candidate.bits, toBits, { from, to, targetSeconds: this.targetSeconds,
      ...(sample && { measured: true, expected: expectedSeconds(candidate.bits, this.samples, this.targetSeconds) }),
      seconds: sample ? meanSeconds(this.samples) : checkPaceAt(this, candidate.height) });
    this.miningDifficulty = to;
    block.retarget = retarget;
    return { status: 'accepted', block, retarget };
  }

  // Halving epoch of the block at `height`: the number of halvings applied up
  // to and including it (0 before the first halving).
  epochAt(/** @type {number} */ height) {
    return this.blockArray.slice(1, height + 1).filter(block => block.halved === true).length;
  }

  // Freeze the work to re-mine historical block `index`: it is re-linked to its
  // predecessor's current stored hash and needs the current target; its
  // transactions stay as they are, so the coinbase cannot open a fresh nonce space; a
  // positive `timeRoll` moves the header's time forward instead. Every earlier block must
  // be valid.
  prepareRemine(/** @type {number} */ index, { difficulty = this.miningDifficulty, timeRoll = 0 } = {}) {
    if (!Number.isInteger(index) || index < 1 || index >= this.blockArray.length) {
      return /** @type {const} */ ({ success: false, code: 'invalid_block', error: 'Choose a mined block after the genesis block to re-mine.' });
    }
    const broken = this.firstBrokenBlock();
    if (broken !== null && broken < index) {
      return /** @type {const} */ ({ success: false, code: 'repair_first', repairFirst: broken, error: `Re-mine block #${broken} first.` });
    }
    const block = this.blockArray[index];
    const previousHash = this.blockArray[index - 1].hash;
    const txRoot = transactionRoot(block.transactions);
    const bits = difficulty === this.miningDifficulty ? this.currentBits : bitsOfZeros(difficulty);
    const time = block.time + timeRoll;
    return {
      success: /** @type {const} */ (true),
      candidate: Object.freeze({
        index, previousHash, time, difficulty, bits, txRoot,
        header: headerPrefix({ version: block.version, previousHash, merkleRoot: txRoot, time, bits })
      })
    };
  }

  // Store a re-mining proof. Nothing changes unless the proof is valid and the
  // block, its predecessor and every earlier block are as they were prepared.
  /**
   * @type {(candidate: RemineCandidate, nonce: number, hash: string) => { status: 'rejected', reason: ProofProblem }
   *   | { status: 'stale' } | { status: 'accepted', block: MinedBlock }}
   */
  acceptRemine(candidate, nonce, hash) {
    const problem = proofProblem(candidate, nonce, hash);
    if (problem) return { status: 'rejected', reason: problem };
    const block = this.blockArray[candidate.index];
    const broken = this.firstBrokenBlock();
    if (!block || this.blockArray[candidate.index - 1].hash !== candidate.previousHash ||
      transactionRoot(block.transactions) !== candidate.txRoot || (broken !== null && broken < candidate.index)) {
      return { status: 'stale' };
    }
    block.previousHash = candidate.previousHash;
    block.txRoot = candidate.txRoot;
    block.time = candidate.time;
    block.bits = candidate.bits;
    block.difficulty = candidate.difficulty;
    block.nonce = nonce;
    block.hash = hash;
    this.recordEdit(candidate.index);
    return { status: 'accepted', block };
  }

  // Per-block checks for the chain health view. A block's own status:
  // `hash-mismatch` when its content no longer produces the stored hash or the
  // stored hash misses its target; `link-broken` when its stored previous hash
  // differs from the predecessor's stored hash; `signature-invalid` when hash
  // and link are fine but a spend no longer matches its signature;
  // `transaction-invalid` when hash and link are fine but the block breaks another
  // ledger rule (`issue` names it); `built-on-broken` when the block itself is fine
  // but an earlier block is broken; otherwise `valid`. Re-mining repairs hashes and
  // links, never transactions, so `issue` is set as soon as the rule is broken,
  // also while a hash mismatch still decides the status.
  /** @type {() => BlockCheck[]} */
  inspectBlocks() {
    const ledger = this.ledger();
    let brokenBefore = false;
    return this.blockArray.map((block, index) => {
      const storedHash = block.hash;
      const computedHash = block.createHash();
      const hashMatches = storedHash === computedHash;
      const hashMeetsTarget = meetsTarget(storedHash, block.bits);
      // Genesis has no predecessor; its link is intact by definition.
      const linkIntact = index === 0 || block.previousHash === this.blockArray[index - 1].hash;
      const { issues, fees } = ledger.blocks[index];
      const signaturesValid = !issues.some(issue => issue.reason === 'signature');
      const builtOnBroken = brokenBefore;
      const status = !hashMatches || !hashMeetsTarget ? 'hash-mismatch'
        : !linkIntact ? 'link-broken'
          : !signaturesValid ? 'signature-invalid'
            : issues.length ? 'transaction-invalid'
              : builtOnBroken ? 'built-on-broken' : 'valid';
      if (status !== 'valid') brokenBefore = true;
      return { index, storedHash, computedHash, hashMatches, meetsTarget: hashMeetsTarget, linkIntact, signaturesValid, builtOnBroken, status,
        issue: issues[0] ?? null, fees };
    });
  }

  // Index of the first block whose status is not `valid`, or null.
  firstBrokenBlock() {
    return this.inspectBlocks().find(check => check.status !== 'valid')?.index ?? null;
  }

  // One validity rule (#109): the chain is valid exactly when every block status
  // of inspectBlocks is `valid` — hashes, links, targets and the ledger together.
  isChainValid() {
    return this.inspectBlocks().every(check => check.status === 'valid');
  }

  // Tamper with a transaction (for demo purposes): changes the value of its first
  // output, the payment or the reward. The first edit of a transaction remembers the
  // original value; setting that value again ends the edit.
  // Returns { applied, reason }: `no-output` or `invalid-amount` when nothing changed.
  /** @type {(blockIndex: number, txIndex: number, newAmount: number) => { applied: true, reason: null } | { applied: false, reason: 'no-output' | 'invalid-amount' }} */
  tamperTransaction(blockIndex, txIndex, newAmount) {
    const output = this.blockArray[blockIndex]?.transactions[txIndex]?.outputs[0];
    if (!output) return { applied: false, reason: 'no-output' };
    const value = satoshis(newAmount);
    if (!Number.isSafeInteger(value) || value < 0 || value > MAX_MONEY || value / 1e8 !== newAmount) return { applied: false, reason: 'invalid-amount' };
    const key = `${blockIndex}:${txIndex}`;
    if (!this.tamperedOriginals.has(key)) this.tamperedOriginals.set(key, { blockIndex, txIndex, value: output.value });
    output.value = value;
    this.recordEdit(blockIndex);
    if (this.tamperedOriginals.get(key)?.value === value) this.tamperedOriginals.delete(key);
    return { applied: true, reason: null };
  }

  // Restore the original values of every edited transaction in one block.
  undoTamper(/** @type {number} */ blockIndex) {
    let restored = 0;
    for (const [key, edit] of this.tamperedOriginals) {
      if (edit.blockIndex !== blockIndex) continue;
      this.blockArray[edit.blockIndex].transactions[edit.txIndex].outputs[0].value = edit.value;
      this.tamperedOriginals.delete(key);
      this.recordEdit(blockIndex);
      restored++;
    }
    return { success: restored > 0, restored };
  }

  // Current edits, ordered by block and transaction: amount `from` → `to`.
  getTamperedEdits() {
    return [...this.tamperedOriginals.values()]
      .map(({ blockIndex, txIndex, value }) => ({ blockIndex, txIndex, from: coinsOf(value),
        to: coinsOf(this.blockArray[blockIndex].transactions[txIndex].outputs[0].value) }))
      .sort((a, b) => a.blockIndex - b.blockIndex || a.txIndex - b.txIndex);
  }

  // describe(tx) for the UI over the current chain and mempool (./tx/describe.js).
  describer() {
    const names = new Map(this.participants.map(p => [p.scriptPubKey, p.name]));
    names.set(p2pkScript(genesis.coinbase.pubkey), genesis.coinbase.recipient);
    return createDescriber({ blocks: this.blockArray, memPool: this.memPool, ledger: this.ledger(), names, verified: this.verified });
  }

  // The saved form of this chain, a plain JSON object: everything it cannot recompute, the
  // blocks as stored (header fields and the raw bytes of every transaction, including edits),
  // the mempool, the participants with their recovery phrases, the open edits and the settings.
  // `from` leaves out the blocks up to that height. `badSignatures` names the inputs in blocks
  // whose signature this browser found wrong; it checked all others (fromSaved, `trustSignatures`).
  toSaved(from = 0) {
    this.ledger();
    return {
      genesis: this.blockArray[0].hash,
      name: this.name, miningDifficulty: this.miningDifficulty, blockReward: this.blockReward, halvingEvent: this.halvingEvent,
      targetSeconds: this.targetSeconds, autoBits: this.autoBits, challenge: this.challenge, samples: this.samples,
      historyEdited: this.historyEdited,
      participants: this.participants.map(p => ({ name: p.name, colorKey: p.colorKey, seedPhrase: p.seedPhrase, isMiner: p.isMiner,
        hashpower: p.hashpower, minerEnabled: p.minerEnabled, blocksWon: p.blocksWon, activeMiner: p.activeMiner })),
      blocks: this.blockArray.slice(from + 1).map(blockRecord),
      memPool: this.memPool.map(tx => tx.serialize()),
      edits: [...this.tamperedOriginals.values()].map(({ blockIndex, txIndex, value }) => ({ blockIndex, txIndex, value })),
      badSignatures: [...this.verified].filter(([, good]) => !good).map(([input]) => input)
    };
  }

  // Takes the signatures this browser checked before it saved the chain as checked, except the
  // `bad` ones, as Bitcoin Core does below its `assumevalid` block: checking them again took over
  // 90 % of a load. Only in blocks whose hash still fits, since the hash covers the signatures.
  // Everything else is checked again, and so are the signatures of the mempool.
  trustSignatures(/** @type {Set<string>} */ bad) {
    for (const block of this.blockArray) {
      if (!block.isValid()) continue;
      for (const tx of block.transactions) {
        const txid = tx.createHash();
        tx.inputs.forEach((_, index) => {
          const input = outpoint(txid, index);
          if (!tx.isCoinbase && !bad.has(input)) this.verified.set(input, true);
        });
      }
    }
  }

  /**
   * The chain `saved` (toSaved) describes; throws an Error naming why it cannot be. It must
   * start at this site's genesis, and a chain that was never edited must still be valid; an
   * edited one may be invalid, exactly as it was left. The UTXO set, statuses and balances are
   * derived again, so a saved state is checked by the same rules as a live one. A block's
   * subsidy is never read from the save: it follows from the genesis reward and the blocks
   * marked `halved`, so a coinbase that claims more shows as `coinbase-overclaim`. A save
   * without a target block time (written before it was saved) gets DEFAULT_TARGET_SECONDS, and a
   * halving interval the setter would refuse but the factory default writes gets DEFAULT_HALVING_INTERVAL.
   * Signatures are not checked twice: see `trustSignatures`.
   * @param {SavedChain | null} saved  What `toSaved` writes today; an older save lacks some of it.
   */
  static fromSaved(saved) {
    if (!saved) fail('shape');
    const targetSeconds = saved.targetSeconds === undefined ? DEFAULT_TARGET_SECONDS : saved.targetSeconds;
    // The factory default is not the interval a learner sets (setHalvingInterval answers
    // `invalid` for it), but a save from a config that left halvingEvent out carries it; it
    // is admitted exactly so that save keeps loading, without widening the setter's range.
    if (typeof saved.name !== 'string' || !isDifficulty(saved.miningDifficulty) || !isTargetSeconds(targetSeconds)
      || !(saved.halvingEvent === DEFAULT_HALVING_INTERVAL || isHalvingInterval(saved.halvingEvent))) fail('settings');
    const chain = new Blockchain(saved.name, saved.miningDifficulty, genesis.coinbase.amount, saved.halvingEvent, targetSeconds);
    if (saved.autoBits !== undefined) {
      if (!validBits(saved.autoBits) || typeof saved.challenge !== 'boolean' ||
          (saved.challenge ? saved.miningDifficulty < MIN_CHALLENGE : zerosOfTarget(saved.autoBits) !== saved.miningDifficulty)) fail('target');
      chain.autoBits = saved.autoBits;
      chain.challenge = saved.challenge;
      if (!Array.isArray(saved.samples) || saved.samples.length > CHECK_EVERY || !saved.samples.every(s =>
        isCount(s?.attempts) && s.attempts > 0 && Number.isFinite(s.ms) && s.ms > 0 && isCount(s.pause))) fail('timing');
      chain.samples = saved.samples;
    }
    if (saved.genesis !== chain.blockArray[0].hash) fail('another genesis');
    if (!Array.isArray(saved.participants) || !Array.isArray(saved.blocks) || !Array.isArray(saved.memPool) || !Array.isArray(saved.edits)) fail('shape');
    for (const record of saved.participants) {
      const fresh = new Participant(record.name, record.isMiner === true, record.seedPhrase);
      if (fresh.seedPhrase !== record.seedPhrase) fail('recovery phrase');
      const key = String(record.colorKey ?? record.name).toLowerCase();
      const participant = withColor(fresh, fresh.isMiner ? minerKey(key) : walletKey(key, chain.participants));
      participant.hashpower = clampHashpower(record.hashpower);
      participant.minerEnabled = record.minerEnabled !== false;
      participant.blocksWon = isCount(record.blocksWon) ? record.blocksWon : 0;
      participant.activeMiner = record.activeMiner === true;
      chain.participants.push(participant);
    }
    let reward = chain.blockReward;
    saved.blocks.forEach((record, offset) => {
      if (!Array.isArray(record?.transactions) || !record.transactions.length || !record.transactions.every(hex => typeof hex === 'string' && HEX.test(hex))) fail(`block ${offset + 1}`);
      if (![record.previousHash, record.txRoot, record.hash].every(hash => HASH.test(hash ?? '')) || !isCount(record.time) || !isCount(record.nonce) ||
        !isCount(record.bits) || !isCount(record.version)) fail(`block ${offset + 1}`);
      /** @type {MinedBlock} */
      const block = new Block(record.time, record.transactions.map(hex => Transaction.parse(hex)), record.previousHash, record.bits);
      // The stored header fields win over what the constructor recomputes: an edited block keeps its old hash.
      block.version = record.version;
      const root = block.txRoot;
      block.txRoot = record.txRoot;
      block.nonce = record.nonce;
      block.hash = record.hash;
      // A block whose hash still fits its transactions was mined with exactly their root.
      if (block.isValid()) block.txRoot = root;
      block.halved = record.halved === true;
      if (block.halved) reward /= 2;
      block.subsidy = subsidyOf(reward);
      block.retarget = retargetOf(record.retarget);
      block.seconds = record.seconds !== null && Number.isFinite(record.seconds) && record.seconds >= 0 ? record.seconds : null;
      chain.blockArray.push(block);
    });
    chain.blockReward = reward;
    // A save written before retargets were recorded: mark the checks whose result shows in the
    // next difficulty, measured against the target block time it is loaded with.
    if (saved.blocks.some(record => !('retarget' in record))) {
      chain.blockArray.forEach((block, height) => {
        if (height === 0 || 'retarget' in saved.blocks[height - 1] || !isCheckHeight(height)) return;
        const to = chain.blockArray[height + 1]?.difficulty ?? chain.miningDifficulty;
        block.retarget = to !== block.difficulty && retargetAt(chain, height, block.difficulty) === to ? /** @type {Retarget} derived for a save without them */ ({ from: block.difficulty, to }) : null;
      });
    }
    chain.memPool = saved.memPool.map(hex => {
      if (typeof hex !== 'string' || !HEX.test(hex)) fail('mempool');
      return Transaction.parse(hex);
    });
    // An older save can hold a payment larger than a block: it leaves with the ones that spend from it.
    /** @type {Set<string>} */
    const gone = new Set();
    chain.memPool = chain.memPool.filter(tx => {
      if (tx.size <= BLOCK_SPACE && !tx.inputs.some(input => gone.has(input.txid))) return true;
      gone.add(tx.createHash());
      return false;
    });
    for (const { blockIndex, txIndex, value } of saved.edits) {
      if (!chain.blockArray[blockIndex]?.transactions[txIndex] || !isCount(value)) fail('edit');
      chain.tamperedOriginals.set(`${blockIndex}:${txIndex}`, { blockIndex, txIndex, value });
    }
    chain.historyEdited = saved.historyEdited === true;
    chain.miningLog = chain.blockArray.slice(1).map(({ nonce, hash }, offset) => ({ blockNumber: offset + 1, nonce, hash }));
    if (Array.isArray(saved.badSignatures)) chain.trustSignatures(new Set(saved.badSignatures));
    chain.revision++;
    if (!chain.historyEdited && !chain.isChainValid()) fail('invalid chain');
    // Without an edit every reward was paid in full, so a wrong `halved` shows.
    if (!chain.historyEdited && !chain.ledger().blocks.every(({ fees }, height) => {
      const { transactions, subsidy = 0 } = chain.blockArray[height];
      return height === 0 || sumValues(transactions[0].outputs) === subsidy + fees;
    })) fail('rewards');
    if (chain.memPool.length && !chain.ledger().memPool.every(entry => entry.valid) && !chain.historyEdited) fail('invalid mempool');
    return chain;
  }
}

/**
 * @typedef {{ name?: string, miningDifficulty?: Zeros, blockReward?: number, halvingEvent?: number, targetSeconds?: number,
 *   participants?: string[], miners?: string[] }} ChainConfig
 */

// Factory function for easy initialization
export function createBlockchain(/** @type {ChainConfig} */ config = {}) {
  const {
    name = DEFAULT_COIN_NAME,
    miningDifficulty = 1,
    blockReward = 3.125,
    halvingEvent = DEFAULT_HALVING_INTERVAL,
    targetSeconds = DEFAULT_TARGET_SECONDS,
    participants = ['Alice', 'Bob', 'Chris', 'Hal', 'Dorian', 'Laszlo'],
    miners = ['Hal', 'Dorian', 'Laszlo']
  } = config;

  const blockchain = new Blockchain(name, miningDifficulty, blockReward, halvingEvent, targetSeconds);

  // Add participants, marking miners accordingly
  participants.forEach(pName => {
    const isMiner = miners.includes(pName);
    blockchain.addParticipant(pName, isMiner);
  });

  // Set first miner as legacy activeMiner for compatibility
  if (miners.length > 0) {
    blockchain.setMiner(miners[0]);
  }

  return blockchain;
}
