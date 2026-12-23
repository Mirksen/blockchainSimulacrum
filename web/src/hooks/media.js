// The arguments for useSyncExternalStore that follow a media query: `useSyncExternalStore(...media(text))`.
// Build them once, outside the component. Without matchMedia (jsdom) a query never matches.
export const media = text => [notify => {
  const query = globalThis.matchMedia?.(text);
  query?.addEventListener?.('change', notify);
  return () => query?.removeEventListener?.('change', notify);
}, () => Boolean(globalThis.matchMedia?.(text).matches), () => false];
export const PHONE = media('(max-width: 767.98px)');
