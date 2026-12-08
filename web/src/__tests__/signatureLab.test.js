import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createKeyPair, messageHash, signMessage, verifyMessage } from '../lib/signatureLab';

// Synthetic fixture keys: the private keys 1 and 2.
const ONE = '0'.repeat(63) + '1';
const TWO = '0'.repeat(63) + '2';
const ORDER = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const TEXT = 'Alice pays Bob 5 coins';

// The S value of a DER signature 30 len 02 rlen r 02 slen s.
function sOf(der) {
  const rLength = parseInt(der.slice(6, 8), 16) * 2;
  const at = 8 + rLength;
  return BigInt(`0x${der.slice(at + 4, at + 4 + parseInt(der.slice(at + 2, at + 4), 16) * 2)}`);
}

describe('signatureLab', () => {
  it('derives the known compressed public key of private key 1', () => {
    expect(createKeyPair(ONE)).toEqual({ privateKey: ONE,
      publicKey: '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798' });
  });

  it('creates a random key pair when no private key is given', () => {
    const first = createKeyPair();
    const second = createKeyPair();
    expect(first.privateKey).toMatch(/^[0-9a-f]{64}$/);
    expect(first.publicKey).toMatch(/^0[23][0-9a-f]{64}$/);
    expect(first.privateKey).not.toBe(second.privateKey);
    expect(createKeyPair(first.privateKey)).toEqual(first);
  });

  it('rejects private keys outside the curve range', () => {
    expect(() => createKeyPair('0'.repeat(64))).toThrow(RangeError);
    expect(() => createKeyPair(ORDER.toString(16))).toThrow(RangeError);
    expect(() => createKeyPair('abc')).toThrow(RangeError);
    expect(() => signMessage('xyz', TEXT)).toThrow(RangeError);
  });

  it('hashes the UTF-8 bytes of the text with SHA-256', () => {
    expect(messageHash('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(messageHash('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    const text = 'Alice pays Bob 5 coins · ü €';
    expect(messageHash(text)).toBe(createHash('sha256').update(text, 'utf8').digest('hex'));
  });

  it('signs with a low-S DER signature that the matching public key accepts', () => {
    const alice = createKeyPair(ONE);
    const signature = signMessage(alice.privateKey, TEXT);
    expect(signature).toMatch(/^30[0-9a-f]+$/);
    expect(sOf(signature) <= ORDER / 2n).toBe(true);
    expect(verifyMessage(alice.publicKey, TEXT, signature)).toBe(true);
    expect(verifyMessage(alice.publicKey, TEXT, signature.toUpperCase())).toBe(true);
  });

  it('fails for one changed character, another key or an edited signature', () => {
    const alice = createKeyPair(ONE);
    const bob = createKeyPair(TWO);
    const signature = signMessage(alice.privateKey, TEXT);
    expect(verifyMessage(alice.publicKey, 'Alice pays Bob 6 coins', signature)).toBe(false);
    expect(verifyMessage(bob.publicKey, TEXT, signature)).toBe(false);
    expect(verifyMessage(alice.publicKey, TEXT, signMessage(bob.privateKey, TEXT))).toBe(false);
    const last = signature.at(-1) === '0' ? '1' : '0';
    expect(verifyMessage(alice.publicKey, TEXT, signature.slice(0, -1) + last)).toBe(false);
  });

  it('returns false for malformed input instead of throwing', () => {
    const alice = createKeyPair(ONE);
    const signature = signMessage(alice.privateKey, TEXT);
    for (const bad of ['', 'zz', '0', '00', '30', '3006020101020101', `${signature}00`, `${signature.slice(0, 10)} ${signature.slice(10)}`]) {
      expect(verifyMessage(alice.publicKey, TEXT, bad)).toBe(false);
    }
    for (const key of ['', 'not a key', alice.publicKey.slice(2), `05${alice.publicKey.slice(2)}`, `04${'0'.repeat(128)}`, null]) {
      expect(verifyMessage(key, TEXT, signature)).toBe(false);
    }
    expect(verifyMessage(alice.publicKey, null, signature)).toBe(false);
    expect(verifyMessage(alice.publicKey, TEXT, null)).toBe(false);
  });
});
