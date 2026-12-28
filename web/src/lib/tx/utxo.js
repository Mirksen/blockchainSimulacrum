// The ledger rules: a walk over every block that builds the UTXO set, and the only validator of
// chain and mempool. Nothing is stored between walks, so an edit of history cannot leave a stale set.

import { classifyScript } from './script';

export const MAX_MONEY = 21_000_000 * 1e8;

/**
 * @import { Satoshis } from '../../../../shared/bitcoin-block.mjs'
 * @import { Transaction } from './transaction'
 * An unspent output; `blockIndex` is null while its transaction waits in the mempool.
 * @typedef {{ txid: string, vout: number, value: Satoshis, scriptPubKey: string, blockIndex: number | null }} Coin
 * @typedef {'signature' | 'missing-input' | 'double-spend' | 'overspend' | 'coinbase-overclaim' | 'coinbase-missing' | 'coinbase-misplaced'} IssueReason
 * A ledger rule a transaction breaks; `input` names the input it is about.
 * @typedef {{ reason: IssueReason, input?: number }} SpendIssue
 * @typedef {SpendIssue & { txIndex: number }} BlockIssue
 * @typedef {Map<string, { txid: string, blockIndex: number | null }>} Spenders  By outpoint.
 * @typedef {Map<string, boolean>} Verified  Results of script checks by "txid:input".
 * @typedef {{ transactions: readonly Transaction[], subsidy?: Satoshis }} LedgerBlock
 * @typedef {ReturnType<typeof validateChain>} Ledger
 */

/** @type {(txid: string, vout: number) => string} */
export const outpoint = (txid, vout) => `${txid}:${vout}`;

// Largest coins first until `target` satoshis are covered; null when the coins do not reach it.
export function selectCoins(/** @type {Coin[]} */ coins, /** @type {Satoshis} */ target) {
  /** @type {Coin[]} */
  const picked = [];
  let total = 0;
  for (const coin of [...coins].sort((a, b) => b.value - a.value)) {
    if (total >= target) break;
    picked.push(coin);
    total += coin.value;
  }
  return total >= target ? { coins: picked, total } : null;
}

/** @param {Transaction} tx @param {string} txid @param {Map<string, Coin>} utxo @param {{ blockIndex: number | null }} origin */
function addOutputs(tx, txid, utxo, origin) {
  tx.outputs.forEach(({ value, scriptPubKey }, vout) => {
    // OP_RETURN can never be spent, so it never enters the set.
    if (classifyScript(scriptPubKey).type !== 'memo') {
      utxo.set(outpoint(txid, vout), { txid, vout, value, scriptPubKey, ...origin });
    }
  });
}

// Checks a spend against `utxo` without changing anything. Verification results are cached per
// input: a change to the transaction changes its txid, a change to its parent removes the coin.
/** @param {Transaction} tx @param {string} txid @param {Map<string, Coin>} utxo @param {Spenders} spenders @param {Verified} verified */
function checkSpend(tx, txid, utxo, spenders, verified) {
  /** @type {SpendIssue[]} */
  const issues = [];
  let inputs = 0;
  let complete = true;
  const seen = new Set();
  tx.inputs.forEach((input, index) => {
    const key = outpoint(input.txid, input.vout);
    const coin = seen.has(key) ? null : utxo.get(key);
    seen.add(key);
    if (!coin) {
      complete = false;
      issues.push({ reason: spenders.has(key) || seen.size <= index ? 'double-spend' : 'missing-input', input: index });
      return;
    }
    inputs += coin.value;
    const cacheKey = outpoint(txid, index);
    if (!verified.has(cacheKey)) verified.set(cacheKey, tx.verifyInput(index, coin.scriptPubKey));
    if (!verified.get(cacheKey)) issues.push({ reason: 'signature', input: index });
  });
  const outputs = tx.outputs.reduce((sum, output) => sum + output.value, 0);
  if ((complete && outputs > inputs) || outputs > MAX_MONEY) issues.push({ reason: 'overspend' });
  return { issues, fee: complete ? inputs - outputs : null };
}

/** @param {Transaction} tx @param {string} txid @param {Map<string, Coin>} utxo @param {Spenders} spenders @param {{ blockIndex: number | null }} origin */
function spend(tx, txid, utxo, spenders, origin) {
  for (const input of tx.inputs) {
    const key = outpoint(input.txid, input.vout);
    if (utxo.delete(key)) spenders.set(key, { txid, ...origin });
  }
  addOutputs(tx, txid, utxo, origin);
}

/** @param {LedgerBlock} block @param {number} index @param {Map<string, Coin>} utxo @param {Spenders} spenders @param {Verified} verified */
function checkBlock(block, index, utxo, spenders, verified) {
  /** @type {BlockIssue[]} */
  const issues = [];
  const report = (/** @type {number} */ txIndex, /** @type {SpendIssue[]} */ found) => found.forEach(issue => issues.push({ ...issue, txIndex }));
  const [coinbase, ...spends] = block.transactions;
  if (!coinbase?.isCoinbase) issues.push({ reason: 'coinbase-missing', txIndex: 0 });
  // Null once a fee is unknown, because a coin it depends on is missing.
  /** @type {number | null} */
  let fees = 0;
  spends.forEach((tx, i) => {
    const txid = tx.createHash();
    if (tx.isCoinbase) issues.push({ reason: 'coinbase-misplaced', txIndex: i + 1 });
    else {
      const { issues: found, fee } = checkSpend(tx, txid, utxo, spenders, verified);
      report(i + 1, found);
      fees = fee === null || fees === null ? null : fees + fee;
    }
    spend(tx, txid, utxo, spenders, { blockIndex: index });
  });
  if (coinbase?.isCoinbase) {
    const claimed = coinbase.outputs.reduce((sum, output) => sum + output.value, 0);
    if (fees !== null && block.subsidy !== undefined && claimed > block.subsidy + fees) issues.push({ reason: 'coinbase-overclaim', txIndex: 0 });
    addOutputs(coinbase, coinbase.createHash(), utxo, { blockIndex: index });
  }
  return { issues, fees };
}

/**
 * Walks `blocks`, then `memPool` as the virtual next block.
 * Returns { confirmed, pending, spenders, blocks: [{ issues, fees }], memPool: [{ valid, issues, fee }] }:
 * `confirmed` is the UTXO set of the chain, `pending` adds the valid mempool entries, `spenders` maps an
 * outpoint to its spender. An issue is { reason, txIndex, input? }, with reason one of signature,
 * missing-input, double-spend, overspend, coinbase-overclaim, coinbase-missing or coinbase-misplaced.
 *
 * The genesis output is skipped: like Satoshi's, it cannot be spent. Block transactions enter the set
 * even when invalid, so one broken spend is reported once and not again for every descendant.
 * @param {LedgerBlock[]} blocks
 * @param {Transaction[]} [memPool]
 * @param {Verified} [verified]
 */
export function validateChain(blocks, memPool = [], verified = new Map()) {
  /** @type {Map<string, Coin>} */
  const utxo = new Map();
  /** @type {Spenders} */
  const spenders = new Map();
  const results = blocks.map((block, index) => (index === 0 ? { issues: [], fees: 0 } : checkBlock(block, index, utxo, spenders, verified)));
  const confirmed = new Map(utxo);
  const pending = memPool.map(tx => {
    const entry = checkNext(tx, { pending: utxo, spenders }, verified);
    if (entry.valid) spend(tx, tx.createHash(), utxo, spenders, { blockIndex: null });
    return entry;
  });
  return { confirmed, pending: utxo, spenders, blocks: results, memPool: pending };
}

/**
 * Checks `tx` as the next mempool entry behind the `pending` coins and `spenders` of a
 * validateChain walk, without walking again.
 * @param {Transaction} tx
 * @param {{ pending: Map<string, Coin>, spenders: Spenders }} ledger
 * @param {Verified} verified
 */
export function checkNext(tx, { pending, spenders }, verified) {
  const { issues, fee } = checkSpend(tx, tx.createHash(), pending, spenders, verified);
  return { valid: issues.length === 0, issues, fee };
}
