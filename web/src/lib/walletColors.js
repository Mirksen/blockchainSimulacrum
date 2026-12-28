/**
 * A color has a token of its name in every theme, so its key is one of these and never the name of
 * a wallet: a name without a token would show every new wallet in the same neutral color.
 * @typedef {`wallet-${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`} WalletKey
 * @typedef {typeof MINER_KEYS[number] | typeof DEFAULT_WALLET_KEYS[number] | WalletKey} ColorKey
 * A miner of a hand-made configuration may have a name without a color; it is drawn in the neutral one.
 * @typedef {string & { readonly unit: 'no color' }} Uncolored
 */
export const MINER_KEYS = Object.freeze(/** @type {const} */ (['hal', 'dorian', 'laszlo', 'spare', 'sea', 'rose']));
export const DEFAULT_WALLET_KEYS = Object.freeze(/** @type {const} */ (['alice', 'bob', 'chris']));
export const WALLET_KEYS = Object.freeze(Array.from({ length: 8 }, (_, i) => /** @type {WalletKey} 1 to 8 */ (`wallet-${i + 1}`)));

/** Whether `key` is one of `keys`. @template {string} T @param {readonly T[]} keys @param {string} key @returns {key is T} */
export const isOneOf = (keys, key) => /** @type {readonly string[]} includes() takes only a T */ (keys).includes(key);

/** The key of a miner is its name in small letters, also in a save. @type {(key: string) => ColorKey | Uncolored} */
export const minerKey = key => /** @type {ColorKey | Uncolored} a name without a color is Uncolored */ (key);

// Creation order is stable across renames and saves. Older saves used the
// original wallet name as the key, even when it had no matching color.
/** @type {(key: string, participants: { colorKey: string }[]) => ColorKey} */
export function walletKey(key, participants) {
  if (isOneOf(WALLET_KEYS, key)) return key;
  if (isOneOf(DEFAULT_WALLET_KEYS, key) && !participants.some(p => p.colorKey === key)) return key;
  const count = participants.filter(p => isOneOf(WALLET_KEYS, p.colorKey)).length;
  return WALLET_KEYS[count % WALLET_KEYS.length];
}
