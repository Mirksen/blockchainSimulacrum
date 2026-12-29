import { canMove, travel } from './motion';

// How ring and card of the arrival tour (WorkbenchTour.jsx) get from stop to stop. Their inline
// place is always the final one; a movement only starts somewhere else.

const RIDE = { duration: 430, easing: travel };
const GLOW = '0 0 0 2px var(--coach), 0 0 0 10px var(--coach-ring), 0 0 34px var(--coach-glow)';

/** @param {HTMLElement} ring @param {HTMLElement} card */
export function tourMotion(ring, card) {
  /** @type {Map<HTMLElement, Animation>} */
  const rides = new Map();
  /** @type {Animation[]} */
  const effects = [];
  const able = () => canMove(ring) && !document.hidden;

  return {
    /** Where `node` is right now, in the middle of a ride too. */
    spot: (/** @type {HTMLElement} */ node) => {
      const { left, top, width, height } = node.getBoundingClientRect();
      return { left, top, width, height, boxShadow: getComputedStyle(node).boxShadow };
    },
    riding: (/** @type {HTMLElement} */ node) => rides.get(node)?.playState === 'running',

    /**
     * From an earlier spot to the place `node` has. Without a last keyframe that is always the
     * current one, so whatever moves the region on the way moves the goal and not the picture.
     */
    ride(node, { left, top, width, height, boxShadow }) {
      if (!able() || !width || !height || !node.getBoundingClientRect().width) return;
      rides.get(node)?.cancel();
      const place = { left: `${left}px`, top: `${top}px` };
      // The ring takes its size along instead of a scale, which would distort its line, and a glow
      // from the stop before.
      rides.set(node, node.animate([node === ring ? { ...place, width: `${width}px`, height: `${height}px`, boxShadow } : place, {}], RIDE));
    },

    /** The new words, one line after the other. */
    read() {
      if (!able() || !card.getBoundingClientRect().height) return;
      card.querySelectorAll(':scope > :not(.workbench-tour-actions)').forEach((line, i) => effects.push(line.animate(
        [{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }],
        { duration: 170, delay: 30 + i * 35, easing: 'ease-out', fill: 'backwards' })));
    },

    /** On a phone the page went to the region, so the ring does not cross the screen. */
    appear() {
      if (!able() || !ring.getBoundingClientRect().width) return;
      effects.push(ring.animate([{ opacity: 0, transform: 'scale(1.025)' }, { opacity: 1, transform: 'none' }],
        { duration: 260, delay: 60, easing: 'cubic-bezier(.22,.76,.22,1)', fill: 'backwards' }));
    },

    /** Once, when the ring arrives. */
    glow() {
      if (!able() || !ring.getBoundingClientRect().width) return;
      effects.push(ring.animate([{}, { boxShadow: GLOW, offset: .35 }, {}], { duration: 480, delay: 380, easing: 'ease-out' }));
    },

    stop() { for (const effect of [...rides.values(), ...effects]) effect.cancel(); }
  };
}
