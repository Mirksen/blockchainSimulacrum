// Sign a payment (Chain lab): ECDSA on secp256k1 over the SHA-256 of a payment text's UTF-8
// bytes. Pure functions on hex strings; the keys never leave the caller.

import { hexToBytes } from '@noble/curves/utils.js';
import { keyPairOf, signDigest, verifyDigest } from './secp256k1';
import { textHash } from './textHash';

const PRIVATE_KEY = /^[0-9a-f]{64}$/i;

/** SHA-256 of the text's UTF-8 bytes, as 64 hex characters. */
export const messageHash = (/** @type {string} */ text) => textHash(String(text));

/**
 * A secp256k1 key pair: `privateKey` as 64 hex characters, `publicKey` compressed
 * (66 hex characters). Without an argument the private key is random.
 */
export function createKeyPair(/** @type {string | undefined} */ privateKeyHex = undefined) {
  if (privateKeyHex === undefined) return { ...keyPairOf() };
  if (typeof privateKeyHex !== 'string' || !PRIVATE_KEY.test(privateKeyHex)) throw new RangeError('A private key is 64 hexadecimal characters.');
  try {
    return { ...keyPairOf(hexToBytes(privateKeyHex)) };
  } catch {
    throw new RangeError('The private key must be between 1 and the curve order.');
  }
}

/** The DER signature (hex, low S) of the text's SHA-256 with a private key. */
export const signMessage = (/** @type {string} */ privateKey, /** @type {string} */ text) => signDigest(messageHash(text), createKeyPair(privateKey).privateKey);

/** Whether a DER signature (hex) fits this public key and exactly this text. Never throws. @type {(publicKey: string, text: string, signatureHex: string) => boolean} */
export const verifyMessage = (publicKey, text, signatureHex) =>
  typeof text === 'string' && verifyDigest(messageHash(text), signatureHex, publicKey);
