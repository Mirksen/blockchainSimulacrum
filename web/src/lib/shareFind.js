import { locale, t } from '../i18n.js';
import { copyText } from './clipboard';
import { minerProfileHash } from './poolApi';
import { formatDifficulty, leadingZeros } from './poolProof';

/**
 * How sharing ended. Every end has its own text.
 * @typedef {'shared' | 'cancelled' | 'copied' | 'failed'} ShareResult
 * @typedef {{ name: string, bestHash: string }} Find
 * @typedef {{ navigator?: Navigator, location?: Location }} Page
 */

// Keep the same thresholds and precision for finds on the board, profile and ticker.
export function formatFindDifficulty(/** @type {number} */ value) {
  if (locale() !== 'de' || !Number.isFinite(value)) return formatDifficulty(value);
  for (const [size, unit] of /** @type {[number, string][]} */ ([[1e12, 'Bio.'], [1e9, 'Mrd.'], [1e6, 'Mio.']])) {
    if (value >= size) return `${(value / size).toFixed(value / size >= 100 ? 0 : 1).replace('.', ',')} ${unit}`;
  }
  return value.toLocaleString('de-DE', { maximumFractionDigits: value < 10 ? 2 : 0 });
}

// The profile keeps the outcome, not the language that was active when sharing finished.
/** @returns {string} */
export function shareMessage(/** @type {ShareResult} */ result) {
  switch (result) {
    case 'shared': return t('Find shared.');
    case 'cancelled': return t('Sharing cancelled.');
    case 'copied': return t('Find and link copied.');
    case 'failed': return t('Could not copy. The address bar holds the profile link.');
  }
}

export async function shareFind(/** @type {Find} */ find, /** @type {Page} */ options = {}) {
  return shareMessage(await shareFindResult(find, options));
}

/** @type {(find: Find, page?: Page) => Promise<ShareResult>} */
export async function shareFindResult({ name, bestHash }, { navigator = globalThis.navigator, location = globalThis.location } = {}) {
  const url = `${location.origin}${location.pathname}${minerProfileHash(name)}`;
  const zeros = leadingZeros(bestHash);
  const text = zeros === 1
    ? t('{name} found a block with 1 leading zero on proofofwork.fyi. Hash: {bestHash}', { name, bestHash })
    : t('{name} found a block with {zeros} leading zeros on proofofwork.fyi. Hash: {bestHash}', { name, zeros, bestHash });
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: t('A proof of work'), text, url });
      return 'shared';
    } catch (error) {
      if (error?.name === 'AbortError') return 'cancelled';
    }
  }
  return await copyText(`${text}\n${url}`, navigator) ? 'copied' : 'failed';
}
