import { flushSync } from 'react-dom';

const SPREAD = 460;
/** The browser would fade both pictures into each other. */
const STILL = { opacity: [1, 1], mixBlendMode: ['normal', 'normal'] };

/** Ends the running circle: the page is the new one and takes every press. */
let finish;

/**
 * The new theme spreads from the button. Returns false when the browser cannot show that.
 * @param {HTMLElement} button
 * @param {() => void} change
 */
export function spreadTheme(button, change) {
  if (finish) {
    // Pressed again by script or screen reader, perhaps before the first change: then `change` still is
    // that one. The next press knows better, but a button takes none during its own.
    finish();
    queueMicrotask(() => button.click());
    return true;
  }
  if (document.hidden || !document.startViewTransition) return false;
  const { left, top, width, height } = button.getBoundingClientRect();
  if (!width) return false;
  const x = left + width / 2, y = top + height / 2;
  const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  let changed = false;
  const apply = () => {
    if (changed) return;
    changed = true;
    // With its effects: `data-theme` has to stand before the browser takes the new picture.
    flushSync(change);
  };
  const transition = document.startViewTransition(apply);
  const page = document.documentElement;
  const own = new AbortController();
  finish = () => {
    finish = undefined;
    own.abort();
    apply();
    transition.skipTransition();
  };
  // During the circle no control takes a press. Whoever presses anything wants to go on.
  const press = () => {
    finish();
    // The rest of this press still goes to the page. On the button itself it counts: twice is there and back.
    addEventListener('click', ({ target, clientX, clientY }) => {
      if (target === page && button.contains(document.elementFromPoint(clientX, clientY))) button.click();
    }, { capture: true, once: true });
  };
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, press, { capture: true, signal: own.signal });
  // The picture slips between pointer and button. For the hints the pointer never left the pressed button.
  addEventListener('pointerout', event => { if (button.contains(/** @type {Node} */ (event.target))) event.stopPropagation(); },
    { capture: true, signal: own.signal });
  transition.ready.then(() => {
    page.animate(STILL, { duration: SPREAD, pseudoElement: '::view-transition-old(root)' });
    page.animate({ ...STILL, clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${reach}px at ${x}px ${y}px)`] },
      { duration: SPREAD, easing: 'cubic-bezier(.4,.02,.3,1)', pseudoElement: '::view-transition-new(root)' });
  }).catch(() => {});
  const done = () => {
    if (own.signal.aborted) return;
    finish = undefined;
    own.abort();
  };
  transition.finished.then(done, done);
  return true;
}
