import CryptoJS from 'crypto-js/core.js';
import 'crypto-js/sha256.js';
import { runSearch } from './powSearch';

// Exactly the visible text, encoded as UTF-8, once through SHA-256.
export const textHash = (/** @type {string} */ text) => CryptoJS.SHA256(text.toWellFormed()).toString();
export const textTargetMet = (/** @type {string} */ hash, /** @type {number} */ zeros) => hash.startsWith('0'.repeat(zeros));

export const averageTries = (/** @type {number} */ zeros) => 16 ** zeros;
// Keep the original budget for easy targets. Allow eight times the mean for harder ones.
export const textSearchLimit = (/** @type {number} */ zeros) => Math.max(50_000, 8 * averageTries(zeros));

/** @param {{ text: string, zeros: number, signal?: AbortSignal, onProgress: (progress: import('./powSearch').SearchProgress & { prefix: string }) => void }} options */
export function searchText({ text, zeros, signal, onProgress }) {
  // The displayed prefix includes its space; there is no hidden header or suffix.
  const prefix = `${text.toWellFormed().replace(/ \d+$/, '')} `;
  return runSearch({ entrants: [{ id: 'text', prefix, startNonce: 1 }], target: '0'.repeat(zeros),
    limit: textSearchLimit(zeros), signal, onProgress: progress => onProgress({ ...progress, prefix }) })
    .then(result => ({ ...result, prefix }));
}
