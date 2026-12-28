// A tab that was open during a release still asks for the code parts of its own version, and
// those are gone from the server. Reloading brings the new version; the chain is saved after
// every change, so the learner continues where they were.
const TRIED_KEY = 'proofofwork-reloaded-for';
const lost = new WeakSet();

/** Remembers which errors mean "a code part did not load" (Vite reports each before it throws). */
export function watchLostParts(target = globalThis.window) {
  const note = (/** @type {Event & { payload?: object }} Vite's own event */ event) => { if (event.payload && typeof event.payload === 'object') lost.add(event.payload); };
  target.addEventListener('vite:preloadError', note);
  return () => target.removeEventListener('vite:preloadError', note);
}

export const isLostPart = (/** @type {unknown} */ error) => typeof error === 'object' && error !== null && lost.has(error);

const runningEntry = () => new URL(/** @type {HTMLScriptElement} */ (document.querySelector('script[type="module"][src]')).src).pathname;

/**
 * Reloads when the server has another version than this tab, and says whether it did. Without a
 * connection, on an unchanged version or after one try for that version it does nothing, so the
 * caller shows and reports the error as usual.
 */
export async function reloadIfOutdated({ entry = runningEntry, storage = () => globalThis.sessionStorage,
  request = /** @param {Parameters<typeof fetch>} args */ (...args) => globalThis.fetch(...args), reload = () => globalThis.location.reload() } = {}) {
  try {
    const response = await request('/', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    const next = response.ok && (await response.text()).match(/\/assets\/index-[\w-]+\.js/)?.[0];
    if (!next || next === entry() || storage().getItem(TRIED_KEY) === next) return false;
    storage().setItem(TRIED_KEY, next);
    reload();
    return true;
  } catch { return false; }
}
