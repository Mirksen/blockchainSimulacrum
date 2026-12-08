// Sign a payment (Chain lab): ECDSA on secp256k1 over the SHA-256 of a payment text's UTF-8
// bytes. Pure functions on hex strings; the keys never leave the caller.

import { ec as EC } from 'elliptic';
import { textHash } from './textHash';

const ec = new EC('secp256k1');
const HEX = /^(?:[0-9a-f]{2})+$/i;
const PRIVATE_KEY = /^[0-9a-f]{64}$/i;
const PUBLIC_KEY = /^(?:0[23][0-9a-f]{64}|04[0-9a-f]{128})$/i;

/** SHA-256 of the text's UTF-8 bytes, as 64 hex characters. */
export const messageHash = text => textHash(String(text));

/**
 * A secp256k1 key pair: `privateKey` as 64 hex characters, `publicKey` compressed
 * (66 hex characters). Without an argument the private key is random.
 */
export function createKeyPair(privateKeyHex) {
  let key;
  if (privateKeyHex === undefined) key = ec.genKeyPair();
  else {
    if (typeof privateKeyHex !== 'string' || !PRIVATE_KEY.test(privateKeyHex)) throw new RangeError('A private key is 64 hexadecimal characters.');
    key = ec.keyFromPrivate(privateKeyHex, 'hex');
    // elliptic reduces a key modulo the curve order; a reduced or zero key is out of range.
    if (!key.validate().result || key.getPrivate('hex').padStart(64, '0') !== privateKeyHex.toLowerCase()) throw new RangeError('The private key must be between 1 and the curve order.');
  }
  return { privateKey: key.getPrivate('hex').padStart(64, '0'), publicKey: key.getPublic(true, 'hex') };
}

/** The DER signature (hex, low S) of the text's SHA-256 with a private key. */
export function signMessage(privateKey, text) {
  const { privateKey: checked } = createKeyPair(privateKey);
  return ec.keyFromPrivate(checked, 'hex').sign(messageHash(text), { canonical: true }).toDER('hex');
}

/** Whether a DER signature (hex) fits this public key and exactly this text. Never throws. */
export function verifyMessage(publicKey, text, signatureHex) {
  if (typeof publicKey !== 'string' || !PUBLIC_KEY.test(publicKey) || typeof text !== 'string' ||
    typeof signatureHex !== 'string' || !HEX.test(signatureHex)) return false;
  try {
    const key = ec.keyFromPublic(publicKey, 'hex');
    if (!key.validate().result) return false;
    return key.verify(messageHash(text), signatureHex.toLowerCase());
  } catch {
    return false; // A point off the curve or a malformed DER encoding.
  }
}
