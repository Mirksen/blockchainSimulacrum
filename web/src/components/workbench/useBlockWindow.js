import { useCallback, useEffect, useState } from 'react';

// Which blocks of the chain are in the page (web/DESIGN.md, "Chain band"). A browser lays
// out and layers every element it holds on every frame, so a chain of 1000 full tiles
// stutters. The row and the list hold the blocks in view, some on either side and the newest
// end; one empty spacer stands for each stretch between them, so positions stay the same.

// The newest end stays in the page: a new block, and the way back to it, need no wait.
export const NEWEST = 24;
// Blocks kept ready on either side of the view, and the step the window moves in: a multiple
// of 2 and 3, so a grid of two or three columns only skips whole rows.
const AHEAD = 8;
const STEP = 12;

/**
 * The slots of a chain of `count` positions: a number is a block's position, `{ skip, at }`
 * a spacer for `skip` positions from `at`. `range` is the window [from, to), `newestLast`
 * says at which end the newest block is, `keep` names positions that stay in any case.
 */
export function blockSlots(count, { range = null, newestLast = false, keep = [] } = {}) {
  const spans = [newestLast ? [count - NEWEST, count] : [0, NEWEST], range ?? [0, 0], ...keep.map(position => [position, position + 1])]
    .map(([from, to]) => [Math.max(0, from), Math.min(count, to)])
    .filter(([from, to]) => from < to).sort((a, b) => a[0] - b[0]);
  const slots = [];
  let next = 0;
  for (const [from, to] of spans) {
    if (from > next) slots.push({ skip: from - next, at: next });
    for (let position = Math.max(from, next); position < to; position++) slots.push(position);
    next = Math.max(next, to);
  }
  if (next < count) slots.push({ skip: count - next, at: next });
  return slots;
}

/** The window for the positions `first` to `last` in view (fractions allowed). */
export function windowAround(first, last) {
  return [Math.max(0, Math.floor((first - AHEAD) / STEP) * STEP), Math.max(0, Math.ceil((last + AHEAD) / STEP) * STEP)];
}

/**
 * Follows what is in view of the element in `ref`. `measure(element)` returns the first and last position in view and
 * the pixels one position takes, or null while nothing is laid out. The returned `follow`
 * belongs on the element's own onScroll; with `page` the element scrolls with the page.
 */
export function useBlockWindow(ref, measure, { page = false } = {}) {
  const [view, setView] = useState({ range: null, size: null });
  const follow = useCallback(() => {
    const seen = ref.current && measure(ref.current);
    if (!seen) return;
    const [first, last, size] = seen;
    const range = windowAround(first, last);
    setView(now => (now.size === size && now.range?.every((edge, i) => edge === range[i]) ? now : { range, size }));
  }, [ref, measure]);
  useEffect(() => {
    // The first report comes right after observing, so this also measures on arrival. Measure
    // after its delivery: new blocks inside it would change the size again (WebKit's resize loop).
    let frame = 0;
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(follow);
    }) : null;
    observer?.observe(ref.current);
    if (page) addEventListener('scroll', follow, { passive: true, capture: true });
    return () => { observer?.disconnect(); cancelAnimationFrame(frame); removeEventListener('scroll', follow, { capture: true }); };
  }, [ref, follow, page]);
  return { ...view, follow };
}

/** The block with keyboard focus: it stays in the page while the view moves on. */
export function useFocusedBlock() {
  const [focused, setFocused] = useState(null);
  return /** @type {const} */ ([focused, {
    onFocus: event => { const item = event.target.closest('[data-index]'); setFocused(item ? Number(item.dataset.index) : null); },
    onBlur: () => setFocused(null)
  }]);
}
