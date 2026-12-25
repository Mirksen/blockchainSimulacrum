import { useCallback, useLayoutEffect, useRef } from 'react';

// Only the picture is replayed. A new observation, an edit or leaving the
// page discards the old motion without holding back the accessible result.
export function useLabReplay(observation, draw) {
  const picture = useRef(null);
  const animations = useRef([]);
  function finish() {
    for (const animation of animations.current) animation.cancel();
    animations.current = [];
  }
  const play = useCallback(() => {
    finish();
    const root = picture.current;
    if (!root?.animate || document.hidden || !window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) return;
    draw(root, (element, frames, options) => {
      animations.current.push(element.animate(frames, { easing: 'ease-out', fill: 'backwards', ...options }));
    });
  }, [draw]);
  useLayoutEffect(() => {
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const root = picture.current;
    motion?.addEventListener?.('change', finish);
    document.addEventListener('visibilitychange', finish);
    root.addEventListener('focusin', finish);
    root.addEventListener('pointerdown', finish);
    return () => {
      finish();
      motion?.removeEventListener?.('change', finish);
      document.removeEventListener('visibilitychange', finish);
      root.removeEventListener('focusin', finish);
      root.removeEventListener('pointerdown', finish);
    };
  }, []);
  useLayoutEffect(() => {
    if (observation) play();
    return finish;
  }, [observation, play]);

  function replay() {
    const root = picture.current;
    root.focus({ preventScroll: true });
    root.scrollIntoView?.({ block: 'center', behavior: 'instant' });
    play();
  }
  return { picture, replay, finish };
}

// The delivery order is local to each node, even when both share one clock.
export function showArrivals(root, animate) {
  for (const tile of root.querySelectorAll('[data-arrival]')) {
    animate(tile, [
      { transform: 'translateY(-10px)', opacity: 0 },
      { transform: 'translateY(2px)', offset: .75 },
      { transform: 'none', opacity: 1 }
    ], { delay: Number(tile.dataset.arrival) * 420, duration: 420 });
  }
}
