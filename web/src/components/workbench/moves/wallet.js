import { travel, visibleBox } from '../motion';
import { leaveDialog } from './dialog';

/**
 * The wallet goes back into its row: its initial flies home while the window leaves like the others.
 * Without its row in sight there is no flight.
 * @param {HTMLDialogElement} dialog
 */
export function leaveWallet(dialog) {
  const initial = /** @type {HTMLElement} */ (dialog.querySelector('.details-modal-av'));
  const name = initial.nextElementSibling.textContent;
  const start = initial.getBoundingClientRect();
  const size = initial.offsetWidth;
  const { font, letterSpacing, borderRadius } = getComputedStyle(initial);
  leaveDialog(dialog, { also(image) {
    const row = document.querySelector(`.wallets-card-row[data-wallet="${CSS.escape(name)}"]`);
    const home = row?.querySelector('.card-kit-av');
    const end = visibleBox(home);
    // A window that stays open or a bar of the page can cover the row.
    if (!end || !row.contains(document.elementFromPoint(end.left + end.width / 2, end.top + end.height / 2))) return;
    const old = /** @type {HTMLElement} */ (image.querySelector('.details-modal-av'));
    const flyer = /** @type {HTMLElement} */ (old.cloneNode(true));
    old.style.visibility = 'hidden';
    // The panel would clip the flight and fade with it.
    Object.assign(flyer.style, { position: 'fixed', transform: 'none', opacity: 1, font, letterSpacing, borderRadius,
      left: `${start.left + (start.width - size) / 2}px`, top: `${start.top + (start.height - size) / 2}px`, width: `${size}px`, height: `${size}px` });
    image.append(flyer);
    const x = end.left - start.left + (end.width - start.width) / 2;
    const y = end.top - start.top + (end.height - start.height) / 2;
    home.animate([{ opacity: 0 }, { opacity: 0, offset: .92 }, { opacity: 1 }], 280);
    row.animate([{}, { offset: .25, backgroundColor: 'color-mix(in srgb, var(--blue) 12%, transparent)' }, {}],
      { duration: 480, delay: 200, easing: 'ease-out' });
    return flyer.animate([{ transform: `scale(${start.width / size})` }, { transform: `translate(${x}px, ${y}px) scale(${end.width / size})` }],
      { duration: 270, easing: travel, fill: 'forwards' });
  } });
}
