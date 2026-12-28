import { inertCopy } from '../motion';

/** Down and out: how a window leaves unless it says something else. */
const FALL = { to: { transform: 'translateY(12px) scale(.98)', opacity: 0 }, duration: 170, easing: 'cubic-bezier(.5,0,.8,.5)' };
const DIM = 220;

/**
 * The window itself closes at once, so the focus, Escape and every click belong to the page again.
 * Only its picture leaves. A popover stands above everything, also above a window that stays open,
 * and keeps the styles of the place where the window was. Call this before `dialog.close()`.
 * @param {HTMLDialogElement} dialog
 * @param {{ to?: Keyframe, duration?: number, easing?: string, also?: (image: HTMLElement) => void }} [how]
 *   also: moves what goes its own way, once the picture stands
 */
export function leaveDialog(dialog, how) {
  const { to, duration, easing, also } = { ...FALL, ...how };
  const home = dialog.parentNode;
  const style = getComputedStyle(dialog);
  // A window that faded out by itself, such as a block that went back to its tile, is gone already.
  if (document.hidden || style.opacity === '0' || !dialog.showPopover) return;
  const overlay = dialog.matches('.modal-overlay');
  const now = getComputedStyle(overlay ? dialog.firstElementChild : dialog);
  const start = { transform: now.transform, opacity: now.opacity };
  const { display } = style;
  const dim = getComputedStyle(dialog, '::backdrop').opacity;
  const image = inertCopy(dialog);
  const parts = [...dialog.querySelectorAll('*')];
  const scrolled = parts.flatMap(({ scrollTop }, i) => scrollTop ? [[i, scrollTop]] : []);
  const chosen = parts.flatMap((node, i) => node instanceof HTMLSelectElement ? [[i, node.selectedIndex]] : []);
  const open = new Set(document.querySelectorAll('dialog[open]'));
  // React also cleans up when a component is only mounted again during development.
  queueMicrotask(() => {
    if (dialog.isConnected || !home.isConnected) return;
    // Another window took its place.
    if ([...document.querySelectorAll('dialog[open]')].some(other => !open.has(other))) return;
    // Without `open`, which would tell the page that a window is there.
    image.removeAttribute('open');
    image.style.display = display;
    image.popover = 'manual';
    home.append(image);
    image.showPopover();
    const copies = image.querySelectorAll('*');
    for (const [i, top] of scrolled) copies[i].scrollTop = top;
    for (const [i, index] of chosen) /** @type {HTMLSelectElement} */ (copies[i]).selectedIndex = index;
    const panel = overlay ? image.firstElementChild : image;
    const timing = { duration: DIM, easing: 'ease-out', fill: /** @type {const} */ ('forwards') };
    const light = overlay ? image.animate([{}, { backgroundColor: 'transparent' }], timing)
      : image.animate([{ opacity: dim }, { opacity: 0 }], { ...timing, pseudoElement: '::backdrop' });
    const exit = panel.animate([start, to], { duration, easing, fill: 'forwards' });
    also?.(image);
    const gone = () => image.remove();
    Promise.all([light.finished, exit.finished]).then(gone, gone);
  });
}
