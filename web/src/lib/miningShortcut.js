import { useSyncExternalStore } from 'react';
import { SHORTCUT_KEY } from './storedFlags';

/** @type {Set<() => void>} */
const listeners = new Set();
let fallback = true;
/** @type {boolean | null} */
let volatile = null;
const read = () => {
  if (volatile !== null) return volatile;
  try { return globalThis.localStorage ? localStorage.getItem(SHORTCUT_KEY) !== '0' : fallback; }
  catch { return fallback; }
};
const subscribe = (/** @type {() => void} */ notify) => {
  listeners.add(notify);
  globalThis.addEventListener?.('storage', notify);
  return () => { listeners.delete(notify); globalThis.removeEventListener?.('storage', notify); };
};
export function setMiningShortcut(/** @type {boolean} */ enabled) {
  fallback = Boolean(enabled);
  try { globalThis.localStorage?.setItem(SHORTCUT_KEY, enabled ? '1' : '0'); volatile = null; }
  catch { volatile = fallback; }
  for (const notify of listeners) notify();
}
export const useMiningShortcut = () => useSyncExternalStore(subscribe, read, () => true);
