// The view of a transaction the UI reads: who paid whom, which coins it spent, what came back as
// change and what was left as fee. Everything is derived from the bytes and the chain.

import { addressOf } from './encoding';
import { classifyScript, memoOf, parseScript, pubKeyHashOf, scriptAsm } from './script';
import { coinsOf } from '../money';
import { outpoint } from './utxo';

/**
 * @import { Transaction, TxInput } from './transaction'
 * @typedef {ReturnType<ReturnType<typeof createDescriber>>} TxView  A transaction as the views show it.
 * @typedef {Map<string, { tx: Transaction, blockIndex: number | null }>} Known  Every transaction by its txid.
 * @typedef {'commitment' | 'memo' | 'reward' | 'change' | 'payment'} OutputKind
 */

function addressFor(/** @type {string} */ scriptPubKey) {
  const hash = pubKeyHashOf(scriptPubKey);
  return hash ? addressOf(hash) : null;
}

const pushes = (/** @type {string} */ hex) => (parseScript(hex) ?? []).filter(op => op.data !== undefined).map(op => op.data);

// A signed P2PKH input proves its key; the owner is whoever that key hashes to.
/** @param {TxInput} input @param {number} index @param {string} txid @param {Known} known
 * @param {(script: string) => string | null} ownerOf @param {import('./utxo').Verified} verified */
function inputView(input, index, txid, known, ownerOf, verified) {
  const parent = known.get(input.txid);
  const coin = parent?.tx.outputs[input.vout] ?? null;
  const state = verified.get(outpoint(txid, index));
  return {
    txid: input.txid, vout: input.vout, value: coin ? coinsOf(coin.value) : null, satoshis: coin?.value ?? null, owner: coin ? ownerOf(coin.scriptPubKey) : null,
    address: coin ? addressFor(coin.scriptPubKey) : null, blockIndex: parent?.blockIndex ?? null,
    scriptSig: input.scriptSig, scriptAsm: scriptAsm(input.scriptSig), signature: pushes(input.scriptSig)[0] ?? null,
    pubkey: pushes(input.scriptSig)[1] ?? null, lockAsm: coin ? scriptAsm(coin.scriptPubKey) : null,
    verified: coin && state !== undefined ? state : null
  };
}

/** @type {(tx: Transaction, scriptPubKey: string, firstInputScript: string | undefined) => OutputKind} */
function outputKind(tx, scriptPubKey, firstInputScript) {
  if (classifyScript(scriptPubKey).type === 'memo') return tx.isCoinbase ? 'commitment' : 'memo';
  if (tx.isCoinbase) return 'reward';
  return scriptPubKey === firstInputScript ? 'change' : 'payment';
}

/**
 * Builds describe(tx) over a validateChain result. `blocks` and `memPool` resolve spent coins, `names`
 * maps an output script to a wallet name. Views are cached per transaction for one describer.
 * @param {{ blocks: readonly { transactions: readonly Transaction[] }[], memPool: readonly Transaction[],
 *   ledger: Pick<import('./utxo').Ledger, 'spenders'>, names: Map<string, string>, verified: import('./utxo').Verified }} chain
 */
export function createDescriber({ blocks, memPool, ledger, names, verified }) {
  /** @type {Known} */
  const known = new Map();
  blocks.forEach((block, blockIndex) => block.transactions.forEach(tx => known.set(tx.createHash(), { tx, blockIndex })));
  memPool.forEach(tx => known.set(tx.createHash(), { tx, blockIndex: null }));
  const ownerOf = (/** @type {string} */ script) => names.get(script) ?? null;
  /** @type {Map<Transaction, ReturnType<typeof build>>} */
  const views = new Map();

  const build = (/** @type {Transaction} */ tx) => {
    const txid = tx.createHash();
    const inputs = tx.isCoinbase ? [] : tx.inputs.map((input, index) => inputView(input, index, txid, known, ownerOf, verified));
    const firstParent = tx.isCoinbase ? null : known.get(tx.inputs[0]?.txid)?.tx.outputs[tx.inputs[0].vout];
    const outputs = tx.outputs.map(({ value, scriptPubKey }, index) => {
      const kind = outputKind(tx, scriptPubKey, firstParent?.scriptPubKey);
      const spender = ledger.spenders.get(outpoint(txid, index));
      return { index, value: coinsOf(value), satoshis: value, kind, owner: ownerOf(scriptPubKey), address: addressFor(scriptPubKey),
        scriptAsm: scriptAsm(scriptPubKey), memo: kind === 'memo' ? memoOf(scriptPubKey) : null,
        spentIn: spender ? spender.blockIndex : undefined, spent: Boolean(spender) };
    });
    const inputTotal = inputs.reduce((/** @type {number | null} */ sum, input) =>
      (sum === null || input.satoshis === null ? null : sum + input.satoshis), 0);
    const outputTotal = tx.outputs.reduce((sum, output) => sum + output.value, 0);
    const main = outputs[0];
    const change = coinsOf(outputs.filter(output => output.kind === 'change').reduce((sum, output) => sum + output.satoshis, 0));
    return {
      txid, coinbase: tx.isCoinbase, hex: tx.serialize(), size: tx.size, version: tx.version, locktime: tx.locktime,
      inputs, outputs,
      coinbaseScriptAsm: tx.isCoinbase ? scriptAsm(tx.inputs[0].scriptSig) : null,
      from: tx.isCoinbase ? null : (inputs[0]?.owner ?? 'Unknown'),
      to: main?.owner ?? 'Unknown', amount: main?.value ?? coinsOf(0), memo: tx.memo, change,
      fee: inputTotal === null || tx.isCoinbase ? null : coinsOf(inputTotal - outputTotal),
      signed: tx.isCoinbase ? null : inputs.every(input => input.verified === true)
    };
  };

  return (/** @type {Transaction} */ tx) => {
    const view = views.get(tx) ?? build(tx);
    views.set(tx, view);
    return view;
  };
}
