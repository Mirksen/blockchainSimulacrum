export const DEFAULT_WALLET_KEYS = Object.freeze(['alice', 'bob', 'chris']);
export const WALLET_KEYS = Object.freeze(Array.from({ length: 8 }, (_, i) => `wallet-${i + 1}`));

// Creation order is stable across renames and saves. Older saves used the
// original wallet name as the key, even when it had no matching color.
export function walletKey(key, participants) {
  if (WALLET_KEYS.includes(key)) return key;
  if (DEFAULT_WALLET_KEYS.includes(key) && !participants.some(p => p.colorKey === key)) return key;
  const count = participants.filter(p => WALLET_KEYS.includes(p.colorKey)).length;
  return WALLET_KEYS[count % WALLET_KEYS.length];
}
