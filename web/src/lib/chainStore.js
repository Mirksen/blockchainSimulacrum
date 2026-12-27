// The simulator chain saved in this browser, so a reload continues where the learner was.
// The chain module owns the saved form (Blockchain#toSaved, Blockchain.fromSaved: what is
// saved, how it is checked on load); this module owns where it lives. A chain up to
// MAX_SAVED_CHARS is one text in localStorage. A longer one lives in IndexedDB
// (lib/longChainStore.js, loaded when needed), and localStorage holds a marker instead.
// The localStorage key always names the save that counts, and it changes only after the new
// save is complete, so growing past the limit never leaves the learner without one.
import { Blockchain } from './blockchain';
import { telemetry } from './telemetry';

export const CHAIN_KEY = 'proofofwork-chain';
export const CHAIN_VERSION = 1;
// localStorage holds about 5 MB per site, in Safari 2 bytes per character.
export const MAX_SAVED_CHARS = 2_000_000;
// What localStorage holds while the chain is in IndexedDB; a version older pages refuse.
export const LONG_MARKER = '{"version":2}';

/** @typedef {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>} ChainStorage */
/** @type {typeof import('./longChainStore') | null} */
let long = null;      // The loaded lib/longChainStore.js.
/** @type {Blockchain | null} */
let growing = null;   // The chain that waits for it.
// { chain } after a save could not be read or was refused: keep it, do not save over it. This
// version may be the one at fault (a bad release, a rollback), and the next one reads it again.
/** @type {{ chain?: Blockchain } | null} */
let unread = null;
/** @typedef {'saved' | 'saving' | 'too-large' | 'unavailable'} SaveState */
/** @type {(state: SaveState) => void} */
let onSaved = () => {};

/** Calls `listener(saveState)` when a save in the background ends; returns the unsubscriber. */
export function watchSaves(/** @type {(state: SaveState) => void} */ listener) {
  onSaved = listener;
  return () => { if (onSaved === listener) onSaved = () => {}; };
}

/** The saved form of `chain`, a plain JSON object with the blocks after `from`. */
export function serializeChain(/** @type {Blockchain} */ chain, from = 0) {
  return { version: CHAIN_VERSION, ...chain.toSaved(from) };
}

/** A Blockchain rebuilt from `saved`, or an Error naming why it cannot be (Blockchain.fromSaved). */
export function deserializeChain(/** @type {ReturnType<typeof serializeChain> | null} */ saved) {
  if (!saved || saved.version !== CHAIN_VERSION) throw new Error('Saved chain refused: unknown version');
  return Blockchain.fromSaved(saved);
}

const longStore = async () => (long ??= await import('./longChainStore'));

// Moves `chain` to IndexedDB. The save in localStorage stays until the long one is complete.
/** @type {(storage: ChainStorage, chain: Blockchain) => SaveState} */
function grow(storage, chain) {
  const waiting = growing;
  growing = chain;
  if (waiting !== chain) {
    longStore().then(store => {
      if (growing === chain) store.begin(chain, storage, state => onSaved(state));
    }, () => {
      if (growing === chain) onSaved('too-large');
    }).finally(() => { if (growing === chain) growing = null; });
  }
  return 'saving';
}

/**
 * Saves `chain`. Returns 'saved', 'saving' (a long chain on its way to IndexedDB; watchSaves
 * tells the end), 'too-large' (it did not fit; the last save that did stays) or 'unavailable'.
 * @type {(storage: ChainStorage | null | undefined, chain: Blockchain) => SaveState}
 */
export function saveChain(storage, chain) {
  if (!storage) return 'unavailable';
  if (unread) {
    unread.chain ??= chain;
    if (unread.chain === chain) return 'unavailable';
    unread = null;
  }
  if (long?.holds(chain)) return long.save();
  try {
    const text = JSON.stringify(serializeChain(chain));
    if (text.length > MAX_SAVED_CHARS) return grow(storage, chain);
    storage.setItem(CHAIN_KEY, text);
  } catch (error) {
    return error?.name === 'QuotaExceededError' ? grow(storage, chain) : 'unavailable';
  }
  growing = null;
  long?.clear();
  return 'saved';
}

/** The learner restarted the chain: the next save may replace one this version refused. */
export function endRefusal() { unread = null; }

const savedText = (/** @type {ChainStorage | null | undefined} */ storage) => { try { return storage?.getItem(CHAIN_KEY) ?? null; } catch { return null; } };

/** Reads a long chain from IndexedDB so that loadChain finds it; call it once before the app starts. */
export async function prepareChain(/** @type {ChainStorage | null | undefined} */ storage) {
  if (!storage || savedText(storage) !== LONG_MARKER) return;
  // Nothing there (the browser cleared it): start fresh. Not readable now: it may be next time.
  try { if (!await (await longStore()).read()) storage.removeItem(CHAIN_KEY); } catch { unread = {}; }
}

/**
 * The saved chain, or null when there is none or it cannot be used. A refused save is reported
 * and stays until the learner restarts the chain; only text no version can read is removed.
 * @type {(storage: ChainStorage | null | undefined) => Blockchain | null}
 */
export function loadChain(storage) {
  const text = savedText(storage);
  if (!storage || !text || unread) return null;
  let parsed;
  try { parsed = JSON.parse(text); } catch {
    try { storage.removeItem(CHAIN_KEY); } catch { /* Storage blocked: nothing to clean up. */ }
    return null;
  }
  try {
    if (text !== LONG_MARKER) return deserializeChain(parsed);
    const saved = long?.saved();
    if (!long || !saved) { unread = {}; return null; }
    const chain = deserializeChain(saved);
    long.hold(chain, storage, state => onSaved(state));
    return chain;
  } catch (error) {
    unread = {};
    void telemetry.reportError(error, 'saved-chain', true);
    return null;
  }
}

export function clearChain(/** @type {ChainStorage | null | undefined} */ storage) {
  try { storage?.removeItem(CHAIN_KEY); } catch { /* Storage blocked: nothing saved. */ }
}
