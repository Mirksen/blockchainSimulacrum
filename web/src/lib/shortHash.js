// Keep the same identifying suffix on every abbreviated hash.
export function shortHash(/** @type {string | null | undefined} */ hash, prefix = 6) {
  if (typeof hash !== 'string') return '';
  return hash.length <= prefix + 5 ? hash : `${hash.slice(0, prefix)}…${hash.slice(-4)}`;
}
