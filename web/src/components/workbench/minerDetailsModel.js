import { locale, t } from '../../i18n.js';
import { colorOf } from './minerColors';

// Figures of the miner details (MinerDetails.jsx), apart so the components file exports only components.

// A miner's share of `miners`' hashpower in whole percent: its chance to find the next block.
export const shareOf = (miner, miners) => {
  const total = miners.reduce((sum, m) => sum + (Number(m.hashpower) || 0), 0);
  return total > 0 ? Math.round((Number(miner.hashpower) || 0) / total * 100) : 0;
};
// The one color rule for a wallet or miner: an explicit `color`, else its color key, else
// its name; null for one without a color.
export const colorFor = ({ color, colorKey, name }) => color ?? colorOf(colorKey ?? name);
// A CSS color for a miner, which always has one: without its own, the third text color.
export const minerColor = miner => colorFor(miner) ?? 'var(--text-3)';
// Attempts per second: the current rate the race measures, else the average so far; 0 before any.
export const rateOf = progress => progress?.rate ?? (progress?.iterations && progress.elapsedMs ? progress.iterations / (progress.elapsedMs / 1000) : 0);
// Keep the same rounding and trailing zeros in both languages.
export function fixed(value, digits = 1) {
  const text = value.toFixed(digits);
  return locale() === 'de' ? text.replace('.', ',') : text;
}

/**
 * The time a search is expected to take. Only timeFor() makes one, from the work that the exact target demands:
 * the number of zeros is no measure of work, one zero covers targets that differ by a factor of 16.
 * @typedef {number & { readonly unit: 'seconds' }} Seconds
 */
export const timeFor = (/** @type {import('../../lib/miningTarget').Work} */ work, /** @type {number} */ perSecond) =>
  /** @type {Seconds} made here */ (work / perSecond);

// A rough duration for an expected time: seconds, minutes, hours or days.
export function duration(/** @type {Seconds} */ seconds) {
  if (!Number.isFinite(seconds)) return '–';
  if (seconds < 90) return `${fixed(seconds, seconds < 10 ? 1 : 0)}\u00a0s`;
  if (seconds < 5400) return `${fixed(seconds / 60)}\u00a0min`;
  if (seconds < 172800) return `${fixed(seconds / 3600)}\u00a0h`;
  // eslint-disable-next-line pow/plural-by-count -- two days or more, see the line above
  return t('{n} days', { n: Math.round(seconds / 86400).toLocaleString(locale()) });
}

