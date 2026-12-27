/**
 * Calls `follow` in the frame after one of `elements` got its first or another size; returns the
 * cleanup. Safari reports a resize loop when a ResizeObserver callback itself measures, scrolls
 * or sets state, so nobody else observes sizes.
 * @param {Iterable<Element>} elements
 * @param {() => void} follow
 */
export function onResize(elements, follow) {
  if (typeof ResizeObserver !== 'function') return () => {};
  let frame = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => follow());
  });
  for (const element of elements) observer.observe(element);
  return () => { observer.disconnect(); cancelAnimationFrame(frame); };
}
