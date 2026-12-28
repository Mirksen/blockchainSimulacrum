import { focusIsFree } from '../../lib/keepFocus';

/**
 * Gives the focus back to the element that opened a dialog. WebKit can ignore focus after
 * dialog.close() while the first mission question's stylesheet loads. Stop waiting on
 * navigation or a new focus.
 */
export function returnFocus(button) {
  if (!button) return;
  const focus = () => button.focus({ preventScroll: true });
  focus();
  if (!focusIsFree()) return;
  const pending = [.../** @type {NodeListOf<HTMLLinkElement>} */ (document.querySelectorAll('link[rel="stylesheet"]'))].filter(link => !link.sheet);
  if (!pending.length) return;
  const controller = new AbortController();
  const stop = () => controller.abort();
  const options = { once: true, signal: controller.signal };
  document.addEventListener('focusin', stop, options);
  window.addEventListener('hashchange', stop, options);
  for (const link of pending) {
    link.addEventListener('load', focus, options);
    link.addEventListener('error', focus, options);
  }
  return stop;
}
