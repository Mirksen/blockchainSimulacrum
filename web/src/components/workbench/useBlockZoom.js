import { useLayoutEffect, useRef, useState } from 'react';
import { canMove, fromBox } from './motion';

// Both inspectors are native dialogs. Measure after Modal has put the panel
// in the top layer, and resolve the tile again after a resize or scroll.
export function useBlockZoom(origin, onClose, network = false) {
  // A lazy details panel can be much taller than its loading message.
  // Wait for the facts before measuring the zoom destination.
  const [facts, setFacts] = useState(null);
  const opening = useRef(null);
  const leaving = useRef(false);
  useLayoutEffect(() => {
    leaving.current = false;
    const model = facts?.parentElement.querySelector(network ? '.net-display' : '.pan-model');
    if (!canMove(model)) return;
    const source = () => typeof origin === 'string' ? document.querySelector(origin) : origin;
    const tile = source();
    const start = fromBox(tile, model);
    if (!start) return;
    const disc = model.querySelector('.seal-disc');
    const list = tile.closest('.chain-timeline-row');
    const duration = network ? 520 : list ? 455 : 580;
    const timing = { duration, easing: 'cubic-bezier(.25,.78,.26,1)', fill: 'both' };
    const zoom = model.animate([{ transform: start, zIndex: 1 }, { transform: 'none', zIndex: 1 }], timing);
    const veil = list && model.closest('dialog').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 134, easing: 'ease-out' });
    const turn = disc?.animate([{ rotate: '0deg' }, { rotate: '180deg' }], timing);
    const reveal = network ? null : facts.animate([{ opacity: 0 }, { opacity: 1 }],
      list ? { ...timing, duration: 180, delay: 157 } : timing);
    opening.current = { source, model, disc, zoom };
    return () => {
      opening.current.exit?.forEach(animation => animation.cancel());
      opening.current = null;
      veil?.cancel();
      zoom.cancel();
      turn?.cancel();
      reveal?.cancel();
    };
  }, [origin, network, facts]);

  function close() {
    if (leaving.current) return;
    leaving.current = true;
    const current = opening.current;
    if (!canMove(current?.model)) return onClose();
    const { source, model, disc, zoom } = current;
    // Capture the visible transform, then measure the untransformed destination.
    // Measuring a moving box as if it were the full-size panel causes a jump.
    const transform = getComputedStyle(model).transform;
    const interrupted = zoom.playState !== 'finished';
    zoom.cancel();
    const end = fromBox(source(), model);
    if (!end) return onClose();
    const duration = interrupted ? 218 : network ? 340 : 390;
    const timing = { duration, fill: 'both', easing: interrupted ? 'cubic-bezier(.2,.52,.22,1)' : 'ease-in-out' };
    const turn = disc?.animate([{ rotate: getComputedStyle(disc).rotate }, { rotate: '0deg' }], timing);
    const fade = facts.animate([{ opacity: getComputedStyle(facts).opacity }, { opacity: 0 }], { ...timing, duration: duration * .67 });
    const veil = model.closest('dialog').animate([{ opacity: 1 }, { opacity: 0 }],
      { delay: duration * .38, duration: duration * .62, fill: 'forwards' });
    const exit = model.animate([{ transform, zIndex: 1 }, { transform: end, zIndex: 1 }], timing);
    current.exit = [turn, fade, veil, exit].filter(Boolean);
    const finish = () => {
      if (opening.current === current) onClose();
    };
    exit.finished.then(finish, finish);
  }
  return [setFacts, close];
}
