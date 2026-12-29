import { useCallback, useLayoutEffect, useRef } from 'react';
import { focusVisible } from '../lib/focusVisible';
import { late } from './workbench/lateMotion';
import { canMove, travel } from './workbench/motion';

const DURATION = 300;

// Within the row, so that a row that scrolls its choice into view does not count as a movement.
function placeOf(row, node) {
  const { left, width } = node.getBoundingClientRect();
  return { left: left - row.querySelector('button').getBoundingClientRect().left, width };
}

/** The mark lies under the names and takes no room: what follows starts where the mark starts. */
function slideMark(row, from) {
  const chosen = row.querySelector('[aria-pressed="true"]');
  const to = placeOf(row, chosen);
  if (!from.width || !to.width) return;
  const look = getComputedStyle(chosen);
  const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
  // The ring of the keyboard stays with the button.
  const ring = focusVisible(chosen);
  const mark = document.createElement('i');
  mark.dataset.mark = '';
  mark.setAttribute('aria-hidden', 'true');
  Object.assign(mark.style, { flex: 'none', pointerEvents: 'none', borderRadius: look.borderRadius, backgroundColor: look.backgroundColor,
    boxShadow: look.boxShadow, ...(!ring && { outline: look.outline, outlineOffset: look.outlineOffset }) });
  const at = ({ left, width }) => ({ transform: `translateX(${left}px)`, width: `${width}px`, marginRight: `${-width - gap}px` });
  const bare = { backgroundColor: 'transparent', boxShadow: 'none', ...(!ring && { outlineColor: 'transparent' }) };
  row.prepend(mark);
  const effects = [
    mark.animate([at(from), at(to)], { duration: DURATION, easing: travel, fill: 'both' }),
    chosen.animate([bare, bare], DURATION)
  ];
  // The Hash lab also underlines its choice. Where there is no such line, Safari would make room for one.
  if (!['', 'none', 'normal'].includes(getComputedStyle(chosen, '::after').content)) {
    effects.push(chosen.animate([{ opacity: 0 }, { opacity: 0, offset: .6 }, {}], { duration: DURATION, pseudoElement: '::after' }));
  }
  function stop() {
    for (const effect of effects) effect.cancel();
    mark.remove();
  }
  effects[0].onfinish = stop;
  return stop;
}

/**
 * The mark of a row of choices (`.stage-seg`) slides to the new choice, and what follows the row comes in
 * from that side. Spread the result on the row.
 * @param {number} chosen  place of the choice in its row
 */
export function useSlidingChoice(chosen) {
  const ref = useRef(null);
  const shown = useRef(chosen);
  const pressed = useRef(null);
  // The chosen name is bolder, so its width is only known before the change. A mark on its way goes on from there.
  const onClickCapture = useCallback(() => {
    const row = ref.current;
    pressed.current = placeOf(row, row.querySelector('[data-mark]') ?? row.querySelector('[aria-pressed="true"]'));
  }, []);
  useLayoutEffect(() => {
    const row = ref.current;
    const old = shown.current;
    const side = Math.sign(chosen - old);
    shown.current = chosen;
    if (!row || !side || document.hidden) return;
    // Back and Forward change the choice without a press.
    const from = pressed.current ?? placeOf(row, row.children[old]);
    pressed.current = null;
    const stop = canMove(row) ? slideMark(row, from) : undefined;
    const siblings = [...row.parentElement.children];
    const views = siblings.slice(siblings.indexOf(row) + 1).filter(view => view.offsetHeight);
    const entering = late(row, moves => {
      const page = row.closest('.wb-view');
      // On a phone the way in starts beyond the edge of the window, which must not grow for it.
      const clip = { overflowX: 'clip' };
      return [...moves.enterFrom(views, side, 24), page?.animate([clip, clip], DURATION)];
    });
    return () => {
      stop?.();
      for (const effect of entering ?? []) effect?.cancel();
    };
  }, [chosen]);
  return { ref, onClickCapture };
}
