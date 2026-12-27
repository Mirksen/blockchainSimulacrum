// Switches somebody set, kept in this browser: 1 is on, 0 is off, anything else was never set.
/** The missions beside the workbench are folded away. */
export const RAIL_KEY = 'proofofwork-rail-collapsed';
/** Step by step instead of free play. */
export const STEPS_KEY = 'proofofwork-step-by-step';
/** M presses the main action of the next block; on until somebody switches it off. */
export const SHORTCUT_KEY = 'proofofwork-mining-shortcut';

/** @type {(key: string, fallback?: boolean) => boolean} */
export function readFlag(key, fallback = false) {
  try {
    const stored = globalThis.localStorage?.getItem(key);
    return stored === '1' ? true : stored === '0' ? false : fallback;
  } catch { return fallback; }
}
/** @type {(key: string) => boolean} */
export function hasFlag(key) {
  try { return globalThis.localStorage?.getItem(key) != null; } catch { return false; }
}
/** @type {(key: string, value: boolean) => void} */
export function writeFlag(key, value) {
  try { globalThis.localStorage?.setItem(key, value ? '1' : '0'); } catch { /* storage may be blocked */ }
}
