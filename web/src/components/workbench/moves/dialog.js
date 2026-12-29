import { inertCopy } from '../motion';

/** Down and out: how a window leaves unless it says something else. */
const FALL = { to: { transform: 'translateY(12px) scale(.98)', opacity: 0 }, duration: 170, easing: 'cubic-bezier(.5,0,.8,.5)' };
const DIM = 220;

/**
 * The small windows open as the settings do. The others grow out of what was pressed or bring an opening of their own.
 * The window fills the page here, so its panel moves and the page behind it dims in place.
 * @param {HTMLDialogElement} dialog
 */
export function enterModal(dialog) {
  const panel = dialog.firstElementChild;
  if (!panel.matches('.pan-dialog')) return;
  panel.animate([{ transform: 'translateY(-15px) scale(.978)', opacity: 0 }, { transform: 'none', opacity: 1 }],
    { duration: 240, easing: 'cubic-bezier(.27,.75,.19,1)' });
  dialog.animate([{ backgroundColor: 'transparent' }, {}], { duration: 160, easing: 'ease-out' });
}

// The picture of a window as it stands now, with what a copy of its elements leaves out.
function pictureOf(dialog) {
  const image = inertCopy(dialog);
  const parts = [dialog, ...dialog.querySelectorAll('*')];
  const copies = [image, ...image.querySelectorAll('*')];
  // Closed while it still opened: every part goes on from where it is.
  for (const { effect } of dialog.getAnimations({ subtree: true })) {
    const { target, pseudoElement } = /** @type {KeyframeEffect} */ (effect);
    if (pseudoElement) continue;
    const { transform, translate, rotate, scale, opacity } = getComputedStyle(target);
    Object.assign(copies[parts.indexOf(target)].style, { transform, translate, rotate, scale, opacity });
  }
  // This window, and one that is open on top of it and closes with it.
  const layers = [];
  const scrolled = [];
  parts.forEach((part, i) => {
    const copy = copies[i];
    if (part.scrollTop || part.scrollLeft) scrolled.push([copy, { top: part.scrollTop, left: part.scrollLeft, behavior: 'instant' }]);
    if (part instanceof HTMLSelectElement) copy.selectedIndex = part.selectedIndex;
    // A drawing finds its clip by the id.
    if (part.id && part instanceof SVGElement) copy.id = part.id;
    if (!part.matches('dialog[open]')) return;
    const { display, backgroundColor } = getComputedStyle(part);
    Object.assign(copy.style, { display, backgroundColor });
    // `open` would tell the page that a window is there.
    copy.removeAttribute('open');
    layers.push(copy);
  });
  function show(home) {
    image.popover = 'manual';
    home.append(image);
    image.showPopover();
    for (const [copy, place] of scrolled) copy.scrollTo(place);
    // The picture of a window that has just left this one.
    for (const copy of copies) if (copy !== image && copy.matches('[popover][inert]')) copy.remove();
    // What the styles let appear did so when the window opened.
    for (const animation of image.getAnimations({ subtree: true })) {
      if (animation.effect.getComputedTiming().endTime !== Infinity) animation.finish();
    }
  }
  return { image, layers, show };
}

/**
 * The window itself closes at once, so the focus, Escape and every click belong to the page again.
 * Only its picture leaves. A popover stands above everything, also above a window that stays open,
 * and keeps the styles of the place where the window was. Call this before `dialog.close()`.
 * @param {HTMLDialogElement} dialog
 * @param {{ to?: Keyframe, duration?: number, easing?: string, also?: (image: HTMLElement) => Animation | undefined }} [how]
 *   also: moves what goes its own way once the picture stands; the picture stays until that has arrived
 */
export function leaveDialog(dialog, how) {
  const { to, duration, easing, also } = { ...FALL, ...how };
  const home = dialog.parentNode;
  // A window that faded out by itself, such as a block that went back to its tile, is gone already.
  if (document.hidden || !dialog.showPopover || getComputedStyle(dialog).opacity === '0') return;
  const overlay = dialog.matches('.modal-overlay');
  const dim = overlay ? 0 : getComputedStyle(dialog, '::backdrop').opacity;
  const { image, layers, show } = pictureOf(dialog);
  const open = new Set(document.querySelectorAll('dialog[open]'));
  queueMicrotask(() => {
    // It is open again when its component was only mounted again during development.
    if (dialog.open || !home.isConnected) return;
    // Another window took its place, or the block of the welcome flies off and takes its page along.
    if ([...document.querySelectorAll('dialog[open]')].some(other => !open.has(other)) || document.querySelector('.genesis-landing')) return;
    show(home);
    const fill = /** @type {const} */ ('forwards');
    const timing = { duration: DIM, easing: 'ease-out', fill };
    const moves = layers.flatMap(layer => [
      overlay ? layer.animate([{}, { backgroundColor: 'transparent', backdropFilter: 'none' }], timing)
        : layer.animate([{ opacity: dim }, { opacity: 0 }], { ...timing, pseudoElement: '::backdrop' }),
      (overlay ? layer.firstElementChild : layer).animate([{}, to], { duration, easing, fill })
    ]);
    moves.push(also?.(image));
    const gone = () => image.remove();
    Promise.all(moves.map(move => move?.finished)).then(gone, gone);
  });
}
