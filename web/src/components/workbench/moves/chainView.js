import { travel, visibleBox } from '../motion';
import { BLOCKS, blockOf, edgeOf, moveEdge } from './checks';

/** The housings in view, by their block. Of a long chain only the blocks around the view are in the page. */
function housingsIn(band) {
  const housings = new Map();
  for (const item of band.querySelectorAll(BLOCKS)) {
    const model = item.querySelector('.block-assembly');
    const box = visibleBox(model);
    if (box) housings.set(blockOf(item), { item, model, box });
  }
  return housings;
}

/** What stands around `kept` inside `node`, in the largest pieces. @returns {Element[]} */
const around = (node, kept) => [...node.children].flatMap(child =>
  kept.includes(child) ? [] : kept.some(part => child.contains(part)) ? around(child, kept) : [child]);

const appear = (node, duration, delay, start = {}) =>
  node.animate([{ opacity: 0, ...start }, {}], { duration, delay, easing: 'ease-out', fill: 'backwards' });
/** The line between two marks. Older engines ignore the pseudo-element and would fade the whole row. */
const rail = (item, delay) => {
  if (!globalThis.KeyframeEffect || !('pseudoElement' in KeyframeEffect.prototype)) return;
  item.animate([{ opacity: 0 }, {}], { duration: 190, delay, easing: 'ease-out', fill: 'backwards', pseudoElement: '::before' });
};
/** The ground under a housing or the held number would lie on the housings that still fly. */
const ground = (node, delay) =>
  node.animate([{ backgroundColor: 'transparent', boxShadow: 'none' }, {}], { duration: 190, delay, easing: 'ease-out', fill: 'backwards' });

/** @param {DOMRect} from @param {DOMRect} to */
const between = (from, to) => `translate(${from.left - to.left + (from.width - to.width) / 2}px, ${
  from.top - to.top + (from.height - to.height) / 2}px) scale(${from.width / to.width})`;

/** The row cuts off what leaves it and fades at its ends. Housings that come from the list arrive from there. */
function openRow(row, boxes, duration) {
  const style = getComputedStyle(row);
  const more = Math.max(0, Math.max(...boxes.map(box => box.bottom)) - row.getBoundingClientRect().bottom);
  const both = value => [`${value}px`, `${value}px`];
  row.animate({ paddingBottom: both(parseFloat(style.paddingBottom) + more), marginBottom: both(parseFloat(style.marginBottom) - more) }, duration);
  row.animate(['--fade-l', '--fade-r'].reduce((ends, end) => ({ ...ends, [end]: ['0px', style.getPropertyValue(end) || '0px'] }), {}),
    { duration, easing: 'ease-in' });
}

/**
 * The chain changes between row and list, and a block that is in view in both goes to its new place.
 * Call this before the page changes and the result right after.
 * @param {HTMLElement} band
 */
export function turnChain(band) {
  const from = edgeOf(band.firstElementChild);
  const was = housingsIn(band);
  if (!from || !was.size) return;
  return () => {
    const section = /** @type {HTMLElement} */ (band.firstElementChild);
    const housings = [...housingsIn(band)];
    if (!housings.length) return;
    const timing = { duration: 380, easing: travel };
    moveEdge(section, from, timing);
    const row = section.querySelector('.chain-band-scroll');
    const starts = housings.flatMap(([block]) => was.get(block)?.box ?? []);
    if (row && starts.length) openRow(row, starts, timing.duration + 22 * housings.length);
    // The number of the held block carries its own mark (Workbench.jsx).
    const number = section.querySelector('.chain-timeline-row.is-selected .chain-timeline-n, :is(.is-selected, .is-current) .chain-band-mini-num');
    const height = block => block === 'next' ? Infinity : Number(block);
    housings.sort(([a], [b]) => height(b) - height(a)).forEach(([block, { item, model, box }], i) => {
      const old = was.get(block);
      const mark = model.closest('.chain-timeline-mark');
      if (old) {
        model.animate({ transform: [between(old.box, box), 'none'] }, { ...timing, delay: i * 22, fill: 'backwards' });
        if (mark) ground(mark, 190 + i * 22);
      } else appear(mark ?? model, 200, 150 + i * 26, { transform: 'translateY(-8px) scale(.9)' });
      if (mark) rail(item, 150 + i * 20);
      for (const text of around(item, [model, number])) if (visibleBox(text)) appear(text, 190, 150 + i * 20);
    });
    const held = number?.closest('.chain-timeline-sum');
    if (held) ground(held, 150);
    around(section, [section.querySelector('.chain-band-row, .chain-timeline-list')])
      .forEach((part, i) => appear(part, 170, i ? 80 : 40));
  };
}
