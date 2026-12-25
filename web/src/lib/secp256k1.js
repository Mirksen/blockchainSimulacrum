// ECDSA on secp256k1 as Bitcoin uses it: keys and digests as hex, signatures as DER hex. The
// wallets derive their keys with @scure/bip32, which brings the same curve code along.

import { secp256k1 } from '@noble/curves/secp256k1.js';
import { bytesToHex, hexToBytes } from '@noble/curves/utils.js';

/** The key pair of a private key in bytes, random without one. Throws outside 1 to the curve order. */
export function keyPairOf(secret = secp256k1.utils.randomSecretKey()) {
  return Object.freeze({ privateKey: bytesToHex(secret), publicKey: bytesToHex(secp256k1.getPublicKey(secret, true)) });
}

/** Signs a 32-byte digest with an RFC 6979 nonce and a low S. */
export const signDigest = (digest, privateKey) =>
  bytesToHex(secp256k1.sign(hexToBytes(digest), hexToBytes(privateKey), { prehash: false, format: 'der' }));

/** Whether a signature fits the digest and key. Old blocks hold signatures with a high S, so both pass. */
export function verifyDigest(digest, signature, publicKey) {
  try {
    return secp256k1.verify(hexToBytes(signature), hexToBytes(digest), hexToBytes(publicKey), { prehash: false, lowS: false, format: 'der' });
  } catch {
    return false; // Malformed key or signature encoding.
  }
}
