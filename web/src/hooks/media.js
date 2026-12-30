// The arguments for useSyncExternalStore that follow a media query: `useSyncExternalStore(...media(text))`.
// Build them once, outside the component. Without matchMedia (jsdom) a query never matches.
/** @returns {[subscribe: (notify: (event?: MediaQueryListEvent) => void) => () => void, matches: () => boolean, onServer: () => boolean]} */
export const media = (/** @type {string} */ text) => [notify => {
  const query = globalThis.matchMedia?.(text);
  query?.addEventListener?.('change', notify);
  return () => query?.removeEventListener?.('change', notify);
}, () => Boolean(globalThis.matchMedia?.(text).matches), () => false];
// Upright or on its side: a large phone is over 800 px wide then, but too low for the tabs.
export const PHONE = media('(max-width: 767.98px), (orientation: landscape) and (max-height: 480px) and (max-width: 1023.98px)');
// The cards of the desk stand one below the other (Panorama.css), and not side by side as on a phone on its side (PhoneLandscape.css).
export const STACKED = media('(max-width: 559.98px), (max-width: 740px) and (min-height: 480.02px)');
