// The pointer that is pressed right now. A click belongs to the element under both the press and
// the release, so a page that scrolls or rearranges itself in between loses it.
let pressed = false;
/** @type {Set<() => void>} */
const waiting = new Set();
/** @type {(event: Event) => void} */
const release = () => {
  if (!pressed) return;
  pressed = false;
  // The click comes right after the release, and before the next frame.
  for (const go of [...waiting]) requestAnimationFrame(go);
  waiting.clear();
};
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', () => { pressed = true; }, true);
  // A menu, a drag or a scrolling finger ends the press without a release.
  for (const end of ['pointerup', 'pointercancel', 'contextmenu', 'dragstart']) document.addEventListener(end, release, true);
}

/**
 * Calls `follow` in the frame after one of `elements` got its first or another size, but not while a
 * pointer is pressed; returns the cleanup. Safari reports a resize loop when a ResizeObserver callback
 * itself measures, scrolls or sets state, so nobody else observes sizes.
 * @param {Iterable<Element>} elements
 * @param {() => void} follow
 */
export function onResize(elements, follow) {
  if (typeof ResizeObserver !== 'function') return () => {};
  let frame = 0;
  let stopped = false;
  const run = () => {
    if (stopped) return;
    if (pressed) waiting.add(run);
    else follow();
  };
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(run);
  });
  for (const element of elements) observer.observe(element);
  return () => { stopped = true; waiting.delete(run); observer.disconnect(); cancelAnimationFrame(frame); };
}
