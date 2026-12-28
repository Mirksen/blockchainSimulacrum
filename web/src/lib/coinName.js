import { NAME_RE } from '../../../shared/pool-proof.mjs';

export const DEFAULT_COIN_NAME = 'powfyicoin';
// The longest miner name (20) plus "scoin".
export const MAX_COIN_NAME = 25;

/**
 * The coin of the visitor's own chain: RogerThat's coin is "RogerThatscoin". Like the chain
 * title, a generated or unfinished miner name does not count as a chosen one.
 * @param {{ signingName: string | null, generated: boolean }} identity
 */
export function coinNameFor({ signingName, generated }) {
  if (generated || !signingName || !NAME_RE.test(signingName)) return DEFAULT_COIN_NAME;
  return `${signingName}${/s$/i.test(signingName) ? '' : 's'}coin`;
}
