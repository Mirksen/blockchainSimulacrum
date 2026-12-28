// The rules for a phone on its side stay out of the start styles (scripts/check-bundle.mjs).
// A phone loads them right away in either orientation, so turning it needs no request. Only a
// phone that already lies on its side waits for them, at most two seconds. A larger window
// loads them once it shrinks. Without them the page works as in any narrow window.
const SMALL = '(max-width: 480px), (max-height: 480px)';
const SIDEWAYS = '(orientation: landscape) and (max-height: 480px) and (max-width: 1023.98px)';
const PATIENCE = 2000;
const styles = () => import('../components/workbench/PhoneLandscape.css');

export function preparePhoneLandscape(match = (/** @type {string} */ query) => globalThis.matchMedia?.(query), load = styles) {
  const small = match(SMALL);
  if (!small) return null;
  const start = () => load().catch(() => {});
  if (small.matches) {
    const ready = start();
    return match(SIDEWAYS)?.matches ? Promise.race([ready, new Promise(resolve => { setTimeout(resolve, PATIENCE); })]) : null;
  }
  small.addEventListener('change', start, { once: true });
  return null;
}
