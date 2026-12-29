import { inertCopy } from '../motion';
import { settle } from './enter';

const EDGES = /** @type {const} */ (['paddingTop', 'paddingBottom', 'marginTop', 'marginBottom', 'borderTopWidth', 'borderBottomWidth']);

/** Takes away the picture that folds, or is about to, by the element above it. @type {WeakMap<Element, () => Keyframe[] | void>} */
const leaving = new WeakMap();
/** The element above a picture. @type {WeakMap<Element, Element>} */
const owners = new WeakMap();
// React puts details that open again behind the picture of the old ones.
function anchorOf(node) {
  const above = node.previousElementSibling ?? node.parentElement;
  return owners.get(above) ?? above;
}

// A table row has no height of its own: its cells give up their padding and the content its height.
const partsOf = node => node.tagName === 'TR' ? [...node.cells].flatMap(cell => [cell, cell.firstElementChild]) : [node];

function sizeOf(part) {
  const style = getComputedStyle(part);
  const size = /** @type {Record<string, string>} */ ({ overflow: 'clip' });
  if (part.tagName !== 'TD') size.height = style.height;
  for (const edge of EDGES) size[edge] = style[edge];
  return size;
}
/** @returns {Record<string, string>} */
const none = size => ({ ...Object.fromEntries(Object.keys(size).map(key => [key, '0px'])), overflow: 'clip' });

/** Details under a row take their room step by step, and what follows makes way. */
export function unfold(node) {
  if (!node.offsetHeight) return;
  // Opened again while the old picture still folds: go on from there.
  const left = dropPicture(anchorOf(node));
  const parts = partsOf(node);
  const effects = parts.map((part, i) => {
    const size = sizeOf(part);
    return part.animate([left?.[i] ?? none(size), size], { duration: 260, easing: settle });
  });
  const lines = left ? [] : [...parts.at(-1).children].map((line, i) => line.animate(
    [{ opacity: 0, transform: 'translateY(-5px)' }, { opacity: 1, transform: 'none' }],
    { duration: 170, delay: 70 + i * 34, easing: 'ease-out', fill: 'backwards' }));
  return () => { for (const effect of [...effects, ...lines]) effect.cancel(); };
}

/** For a row that moves or shows something else now: no picture of its old details, also none that this change would leave. */
export function dropPicture(above) {
  return leaving.get(above)?.();
}

/** The details are gone at once. A picture of them gives the room back. Call this before they are removed. */
export function foldAway(node) {
  if (document.hidden || !node.offsetHeight) return;
  const { parentNode: home, nextSibling: next } = node;
  const above = anchorOf(node);
  const sizes = partsOf(node).map(sizeOf);
  const image = inertCopy(node);
  dropPicture(above);
  const drop = () => { leaving.delete(above); };
  leaving.set(above, drop);
  // React also cleans up when a component is only mounted again during development.
  queueMicrotask(() => {
    if (node.isConnected || !home.isConnected || !above.isConnected || leaving.get(above) !== drop) return;
    owners.set(image, above);
    home.insertBefore(image, next?.parentNode === home ? next : null);
    const parts = partsOf(image);
    const timing = { duration: 220, easing: settle, fill: /** @type {const} */ ('forwards') };
    const effects = parts.map((part, i) => part.animate([{ ...sizes[i], opacity: 1 }, { ...none(sizes[i]), opacity: 0 }], timing));
    const clear = () => {
      const left = parts.map(part => ({ ...sizeOf(part), opacity: getComputedStyle(part).opacity }));
      leaving.delete(above);
      image.remove();
      return left;
    };
    leaving.set(above, clear);
    effects[0].onfinish = () => { if (leaving.get(above) === clear) clear(); };
  });
}
