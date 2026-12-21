import { DEFAULT_WALLET_KEYS, WALLET_KEYS } from '../../lib/walletColors';

export const COLOR_KEYS = Object.freeze([
  'hal', 'dorian', 'laszlo', 'spare', 'sea', 'rose', ...DEFAULT_WALLET_KEYS, ...WALLET_KEYS
]);

export function colorKeyOf(key) {
  const lower = String(key ?? '').toLowerCase();
  return COLOR_KEYS.includes(lower) ? lower : null;
}

// A CSS color for a color key, or null for a participant without one.
export function colorOf(key) {
  const known = colorKeyOf(key);
  return known ? `var(--${known})` : null;
}
