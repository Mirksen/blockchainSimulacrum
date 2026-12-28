import { PHONE } from '../../hooks/media';

// The bubble of a menu entry has a place of its own below the folded menu (web/DESIGN.md, "Hints").
// Only windows that are narrow and tall enough have it; TopBar.css asks for the same sizes.
export const HINT_GAP = 10;
export const HINT_EDGE = 8;

const folds = () => window.innerWidth < 768;
export const menuHasRoom = () => folds() && window.innerHeight >= 480;
/** A phone on its side, or a narrow window as low: no place beside or below the menu. */
export const menuIsLow = () => !menuHasRoom() && (folds() || PHONE[1]());

/** The lower end of what a bubble may use: the banner of explain mode or the window. */
export const hintFloor = () => document.querySelector('.hint-help-banner')?.getBoundingClientRect().top || window.innerHeight;

/** Where the menu stands. getBoundingClientRect() would tell where its opening animation has it. */
export function menuBox(/** @type {HTMLElement} */ menu) {
  const around = menu.offsetParent?.getBoundingClientRect();
  const top = (around?.top ?? 0) + menu.offsetTop;
  return { left: (around?.left ?? 0) + menu.offsetLeft, top, bottom: top + menu.offsetHeight };
}

/** Shortens the menu by its tallest explanation, so its height stays the same from entry to entry. */
export function leaveHintRoom(/** @type {HTMLElement} */ menu) {
  const sample = document.createElement('div');
  sample.className = 'hint-layer';
  sample.style.visibility = 'hidden';
  const title = document.createElement('b'), text = document.createElement('span');
  title.className = 'hint-layer-title';
  text.className = 'hint-layer-text';
  sample.append(title, text);
  document.body.append(sample);
  let tallest = 0;
  for (const entry of menu.querySelectorAll('[data-hint]')) {
    title.textContent = entry.getAttribute('data-hint-title');
    text.textContent = entry.getAttribute('data-hint');
    tallest = Math.max(tallest, sample.offsetHeight);
  }
  sample.remove();
  // Two more: the browser rounds these heights and places, and the tallest bubble needs all of the room.
  menu.style.setProperty('--hint-room', `${2 + menuBox(menu).top + HINT_GAP + tallest + HINT_EDGE + window.innerHeight - hintFloor()}px`);
}
