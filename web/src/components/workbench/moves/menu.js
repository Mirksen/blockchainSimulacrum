import { inertCopy } from '../motion';

const OPEN = 'inset(0 0 0% 0 round 20px)';
/** Back to the button: the way the menu came (TopBar.jsx). */
const AWAY = { transform: 'translateY(-5px) scale(.972)', opacity: 0, clipPath: 'inset(0 0 38% 0 round 20px)' };

let drop = () => {};
/** Another view comes in without a menu over it. */
export const dropMenu = () => drop();

/**
 * Every computed value, so that `node` looks like this without the rules it came from. The browsers' own
 * values stay out: one of them paints all text inside in the colour of `node`.
 */
function wear(node, style) {
  node.style.cssText = Array.from(style).filter(key => !key.startsWith('-')).map(key => `${key}:${style.getPropertyValue(key)}`).join(';');
}

/**
 * The menu is gone at once. Its picture goes back to the button. Call this before it is removed.
 * @param {HTMLElement} menu
 */
export function leaveMenu(menu) {
  drop();
  if (document.hidden || !menu.offsetHeight) return;
  const { parentNode: home, scrollTop } = menu;
  const image = inertCopy(menu);
  // Without its class, which would tell the page that a menu is open.
  image.removeAttribute('class');
  const now = getComputedStyle(menu);
  wear(image, now);
  image.style.pointerEvents = 'none';
  // The mark of the current view hangs on that class too.
  const current = menu.querySelector('[aria-current]');
  if (current) {
    const mark = document.createElement('i');
    wear(mark, getComputedStyle(current, '::after'));
    image.querySelector('[aria-current]').append(mark);
  }
  // A menu that was still opening turns around where it is.
  const start = { transform: now.transform, opacity: now.opacity, clipPath: now.clipPath === 'none' ? OPEN : now.clipPath };
  let dropped = false;
  drop = () => {
    dropped = true;
    image.remove();
  };
  // React also lets go when a component is only mounted again during development.
  queueMicrotask(() => {
    if (dropped || menu.isConnected || !home.isConnected) return;
    home.append(image);
    image.scrollTop = scrollTop;
    const gone = () => image.remove();
    image.animate([start, AWAY], { duration: 125, easing: 'ease-in', fill: 'forwards' }).finished.then(gone, gone);
  });
}
