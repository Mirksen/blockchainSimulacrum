// A Bitcoin transaction in its legacy serialisation: version, inputs, outputs, locktime. The txid is
// the double SHA-256 of these bytes, signatures use SIGHASH_ALL over the legacy preimage.

import { displayHash, le, push, reverseHex, utf8Hex, varint } from '../../../../shared/bitcoin-block.mjs';
import { lastResult, sha256d } from '../blockHeader';
import { signDigest, verifyDigest } from '../secp256k1';
import { hexUtf8 } from './encoding';
import { evaluateScript, memoOf, opReturnScript, p2pkhScriptSig, parseScript, scriptNumberPush } from './script';

export const SIGHASH_ALL = 1;
const ZERO_HASH = '0'.repeat(64);
const COINBASE_INDEX = 0xffffffff;
const FINAL_SEQUENCE = 0xffffffff;
const COINBASE_TAG = 'Mining Reward';

/**
 * @import { Satoshis } from '../../../../shared/bitcoin-block.mjs'
 * @import { KeyPair } from '../secp256k1'
 * An input spends output `vout` of the transaction `txid` (display order).
 * @typedef {{ txid: string, vout: number, scriptSig: string, sequence: number }} TxInput
 * @typedef {{ value: Satoshis, scriptPubKey: string }} TxOutput
 */

/** @type {(input: TxInput) => string} */
const serializeInput = ({ txid, vout, scriptSig, sequence }) =>
  reverseHex(txid) + le(vout, 4) + varint(scriptSig.length / 2) + scriptSig + le(sequence, 4);
/** @type {(output: TxOutput) => string} */
const serializeOutput = ({ value, scriptPubKey }) => le(value, 8) + varint(scriptPubKey.length / 2) + scriptPubKey;

// SIGHASH_NONE, SIGHASH_SINGLE and ANYONECANPAY are not implemented, so they never verify.
const isSigHashAll = (/** @type {number} */ hashType) => (hashType & 0x1f) !== 2 && (hashType & 0x1f) !== 3 && (hashType & 0x80) === 0;

class Reader {
  constructor(/** @type {string} */ hex) { this.hex = hex; this.at = 0; }
  bytes(/** @type {number} */ count) {
    const end = this.at + count * 2;
    if (end > this.hex.length) throw new Error('Transaction bytes end too early');
    const part = this.hex.slice(this.at, end);
    this.at = end;
    return part;
  }
  uint(/** @type {number} */ count) { return Number(BigInt(`0x${reverseHex(this.bytes(count))}`)); }
  varint() {
    const first = this.uint(1);
    if (first < 0xfd) return first;
    return this.uint(first === 0xfd ? 2 : first === 0xfe ? 4 : 8);
  }
}

export class Transaction {
  // Private, so it never shows in Object.keys, JSON or a saved chain (issue #113).
  #txid = lastResult();

  /** @param {{ version?: number, inputs?: (Pick<TxInput, 'txid' | 'vout'> & Partial<TxInput>)[], outputs?: TxOutput[], locktime?: number }} [fields] */
  constructor({ version = 1, inputs = [], outputs = [], locktime = 0 } = {}) {
    this.version = version;
    /** @type {TxInput[]} */
    this.inputs = inputs.map(input => ({ scriptSig: '', sequence: FINAL_SEQUENCE, ...input }));
    this.outputs = outputs.map(output => ({ ...output }));
    this.locktime = locktime;
  }

  static parse(/** @type {string} */ hex) {
    const reader = new Reader(hex);
    const version = reader.uint(4);
    const inputs = Array.from({ length: reader.varint() }, () => ({
      txid: reverseHex(reader.bytes(32)), vout: reader.uint(4), scriptSig: reader.bytes(reader.varint()), sequence: reader.uint(4)
    }));
    const outputs = Array.from({ length: reader.varint() }, () => ({ value: reader.uint(8), scriptPubKey: reader.bytes(reader.varint()) }));
    const locktime = reader.uint(4);
    if (reader.at !== hex.length) throw new Error('Transaction has trailing bytes');
    return new Transaction({ version, inputs, outputs, locktime });
  }

  get isCoinbase() {
    return this.inputs.length === 1 && this.inputs[0].txid === ZERO_HASH && this.inputs[0].vout === COINBASE_INDEX;
  }

  serialize(inputs = this.inputs) {
    return le(this.version, 4) + varint(inputs.length) + inputs.map(serializeInput).join('') +
      varint(this.outputs.length) + this.outputs.map(serializeOutput).join('') + le(this.locktime, 4);
  }

  /**
   * The txid in display order; the only thing the block layer reads from a transaction.
   * Hashes only when the serialisation differs from the one hashed last.
   * @returns {string}
   */
  createHash() {
    const bytes = this.serialize();
    return this.#txid(bytes, () => displayHash(bytes, sha256d));
  }

  /** Legacy signature hash of one input: every scriptSig blanked, this one set to the output script it spends. */
  sigHash(/** @type {number} */ index, /** @type {string} */ scriptCode, hashType = SIGHASH_ALL) {
    const inputs = this.inputs.map((input, i) => ({ ...input, scriptSig: i === index ? scriptCode : '' }));
    return sha256d(this.serialize(inputs) + le(hashType >>> 0, 4));
  }

  /** Signs input `index`, which spends a P2PKH output with `scriptCode`, and sets its scriptSig. */
  signInput(/** @type {number} */ index, /** @type {KeyPair} */ keyPair, /** @type {string} */ scriptCode) {
    const der = signDigest(this.sigHash(index, scriptCode), keyPair.privateKey);
    this.inputs[index].scriptSig = p2pkhScriptSig(der + le(SIGHASH_ALL, 1), keyPair.publicKey);
  }

  /** Runs input `index` against the output script it spends. */
  verifyInput(/** @type {number} */ index, /** @type {string} */ scriptPubKey) {
    /** @type {import('./script').CheckSignature} */
    const checkSignature = (signature, pubkey) => {
      if (signature.length < 2) return false;
      const hashType = parseInt(signature.slice(-2), 16);
      return isSigHashAll(hashType) && verifyDigest(this.sigHash(index, scriptPubKey, hashType), signature.slice(0, -2), pubkey);
    };
    return evaluateScript(this.inputs[index].scriptSig, scriptPubKey, checkSignature);
  }

  /** Bytes of the serialisation. */
  get size() {
    return this.serialize().length / 2;
  }

  /** The memo text: the last push of a coinbase scriptSig, otherwise the first OP_RETURN output. */
  get memo() {
    if (this.isCoinbase) {
      const last = parseScript(this.inputs[0].scriptSig)?.at(-1);
      return last?.data ? hexUtf8(last.data) : null;
    }
    for (const { scriptPubKey } of this.outputs) {
      const memo = memoOf(scriptPubKey);
      if (memo !== null) return memo;
    }
    return null;
  }
}

/** The coinbase of the block at `height` (BIP34): scriptSig = <height> <extraNonce> <tag>, one output paying `value`. */
// `commitment` adds a last, unspendable output: what a leaderboard proof commits to (poolProof.js).
/** @param {{ height: number, value: Satoshis, recipientScript: string, extraNonce?: number, tag?: string, commitment?: string }} fields */
export function createCoinbase({ height, value, recipientScript, extraNonce = 0, tag = COINBASE_TAG, commitment = undefined }) {
  const scriptSig = scriptNumberPush(height) + push(le(extraNonce, 8)) + push(utf8Hex(tag));
  const outputs = [{ value, scriptPubKey: recipientScript }];
  if (commitment) outputs.push({ value: 0, scriptPubKey: opReturnScript(commitment) });
  return new Transaction({ inputs: [{ txid: ZERO_HASH, vout: COINBASE_INDEX, scriptSig }], outputs });
}
