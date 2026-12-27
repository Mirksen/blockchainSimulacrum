import { DEFAULT_WALLET_KEYS, isOneOf, MINER_KEYS, WALLET_KEYS } from '../../lib/walletColors';

/** @type {readonly import('../../lib/walletColors').ColorKey[]} */
export const COLOR_KEYS = Object.freeze([...MINER_KEYS, ...DEFAULT_WALLET_KEYS, ...WALLET_KEYS]);

export function colorKeyOf(/** @type {string | null | undefined} */ key) {
  const lower = String(key ?? '').toLowerCase();
  return isOneOf(COLOR_KEYS, lower) ? lower : null;
}

// A CSS color for a color key, or null for a participant without one.
export function colorOf(/** @type {string | null | undefined} */ key) {
  const known = colorKeyOf(key);
  return known ? `var(--${known})` : null;
}
