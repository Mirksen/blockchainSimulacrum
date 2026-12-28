/** Copies `text`; false when the browser has no clipboard or refuses. The only place that uses it. */
export async function copyText(/** @type {string} */ text, navigator = globalThis.navigator) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
