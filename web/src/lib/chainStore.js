// The simulator chain saved in this browser, so a reload continues where the learner was.
// The chain module owns the saved form (Blockchain#toSaved, Blockchain.fromSaved: what is
// saved, how it is checked on load); this module owns where it lives. A chain up to
// MAX_SAVED_CHARS is one text in localStorage. A longer one lives in IndexedDB
// (lib/longChainStore.js, loaded when needed), and localStorage holds a marker instead.
// The localStorage key always names the save that counts, and it changes only after the new
// save is complete, so growing past the limit never leaves the learner without one.
//
// All tabs of a browser share this one chain. Every save leaves the stamp of its tab, and a tab
// never saves over a stamp it has not seen: it takes the newer chain over first (`takeOver`).
import { Blockchain } from './blockchain';
import { telemetry } from './telemetry';

export const CHAIN_KEY = 'proofofwork-chain';
export const CHAIN_VERSION = 1;
// localStorage holds about 5 MB per site, in Safari 2 bytes per character.
export const MAX_SAVED_CHARS = 2_000_000;
// What localStorage holds while the chain is in IndexedDB; a version older pages refuse.
export const LONG_MARKER = '{"version":2}';
// Which save counts, as `<number>.<tab>`. A key of its own: earlier releases keep reading the rest.
export const STAMP_KEY = 'proofofwork-chain-stamp';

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
const TAB = Math.random().toString(36).slice(2);
/** @type {string | null} */
let seen = null;      // The stamp of the save this tab last read or wrote.
/** @type {string | null} */
let passed = null;    // What localStorage still said when that save was read from IndexedDB.

const stampIn = (/** @type {ChainStorage | null | undefined} */ storage) => { try { return storage?.getItem(STAMP_KEY) ?? null; } catch { return null; } };

const numberOf = (/** @type {string | null} */ of) => parseInt(of ?? '') || 0;
const tabOf = (/** @type {string | null} */ of) => of?.split('.')[1];

/** The stamp of this tab's next save. Counts on from the save before, so no two in a row look the same. */
export const nextStamp = () => `${numberOf(seen) + 1}.${TAB}`;

/** Marks the save just completed as this tab's. */
export function stamp(/** @type {ChainStorage} */ storage, own = nextStamp()) {
  try { storage.setItem(STAMP_KEY, own); seen = own; } catch { /* No room for it: the stamp before stays. */ }
}

/** Whether another tab has saved a chain that this one has not seen. */
export function isOutdated(/** @type {ChainStorage | null | undefined} */ storage) {
  const latest = stampIn(storage);
  if (latest === null || latest === seen || latest === passed) return false;
  // On its way here is only a save the same tab made before the one already read.
  return tabOf(latest) !== tabOf(seen) || numberOf(latest) > numberOf(seen);
}

/**
 * Calls `listener(hidden)` when another tab has saved, and again when this tab comes back into view.
 * @type {(storage: ChainStorage | null, listener: (hidden: boolean) => void) => () => void}
 */
export function watchTabs(storage, listener) {
  const { document } = globalThis;
  if (!storage || !document) return () => {};
  const look = () => { if (isOutdated(storage)) listener(document.hidden); };
  globalThis.addEventListener('storage', look);
  document.addEventListener('visibilitychange', look);
  return () => {
    globalThis.removeEventListener('storage', look);
    document.removeEventListener('visibilitychange', look);
  };
}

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
 * Another tab's newer save stays too: 'saving', and `isOutdated` says to take that one over.
 * @type {(storage: ChainStorage | null | undefined, chain: Blockchain) => SaveState}
 */
export function saveChain(storage, chain) {
  if (!storage) return 'unavailable';
  if (unread) {
    unread.chain ??= chain;
    if (unread.chain === chain) return 'unavailable';
    unread = null;
  }
  if (isOutdated(storage)) return 'saving';
  if (long?.holds(chain)) return long.save();
  try {
    const text = JSON.stringify(serializeChain(chain));
    if (text.length > MAX_SAVED_CHARS) return grow(storage, chain);
    storage.setItem(CHAIN_KEY, text);
  } catch (error) {
    return error?.name === 'QuotaExceededError' ? grow(storage, chain) : 'unavailable';
  }
  growing = null;
  stamp(storage);
  long?.clear();
  return 'saved';
}

/** The learner restarted the chain: the next save may replace one this version refused or this tab has not seen. */
export function endRefusal(/** @type {ChainStorage | null} */ storage) {
  unread = null;
  seen = stampIn(storage);
}

const savedText = (/** @type {ChainStorage | null | undefined} */ storage) => { try { return storage?.getItem(CHAIN_KEY) ?? null; } catch { return null; } };

/** Reads a long chain from IndexedDB so that loadChain finds it; call it once before the app starts. */
export async function prepareChain(/** @type {ChainStorage | null | undefined} */ storage) {
  // The stamp first: a save that arrives while this one is read still counts as not seen.
  const latest = stampIn(storage);
  if (!storage || savedText(storage) !== LONG_MARKER) return;
  seen = latest;
  // Nothing there (the browser cleared it): start fresh. Not readable now: it may be next time.
  try {
    const read = await (await longStore()).read();
    // IndexedDB can be ahead of localStorage: the save read may be newer than the stamp found there.
    if (read) { seen = read; passed = latest; }
    if (read === null && savedText(storage) === LONG_MARKER) storage.removeItem(CHAIN_KEY);
  } catch { unread = {}; }
}

/** The chain another tab saved last, or null when there is none or this version cannot use it. */
export async function takeOver(/** @type {ChainStorage | null} */ storage) {
  growing = null;
  unread = null;
  await prepareChain(storage);
  return loadChain(storage);
}

/**
 * The saved chain, or null when there is none or it cannot be used. A refused save is reported
 * and stays until the learner restarts the chain; only text no version can read is removed.
 * @type {(storage: ChainStorage | null | undefined) => Blockchain | null}
 */
export function loadChain(storage) {
  const latest = stampIn(storage);
  const text = savedText(storage);
  if (text !== LONG_MARKER) seen = latest;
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
