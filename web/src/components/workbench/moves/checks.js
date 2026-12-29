import { inertCopy, visibleBox } from '../motion';
import { settle } from './enter';

/** The blocks of the row or the list that are in the page. */
export const BLOCKS = '.chain-band-row:not(.chain-band-strip) > .chain-band-item, .chain-timeline-row';
/** @param {HTMLElement} item */
export const blockOf = item => item.dataset.index ?? 'next';

/** Ends what still moves in a chain, by its section. True if a picture of its checks was there. @type {WeakMap<Element, () => boolean>} */
const running = new WeakMap();
/** Chains with open checks that still load. @type {WeakSet<Element>} */
const awaited = new WeakSet();
const FOLD = { duration: 285, easing: settle };
const by = (x, y) => ({ translate: [`${x}px ${y}px`, '0px 0px'] });
/** The row snaps to its blocks and looks for them, so they stay at their place. What is in them moves. */
const partsOf = node => node.matches('.chain-band-item') ? [...node.children] : [node];

/** The height of a chain down to the end of the window: nobody sees the rest of a long list move. */
export function edgeOf(section) {
  const { top, height } = section.getBoundingClientRect();
  return document.hidden || top + height <= 0 ? 0 : Math.min(height, Math.max(0, innerHeight - top));
}

/**
 * The lower edge of a chain goes from the height it had to the one it has now and takes the page below along.
 * Only the last part gives or takes room, so Details can open meanwhile. What is not inside yet, or not any more, is cut off.
 * @param {HTMLElement} section
 * @param {number} from
 * @param {{ duration: number, easing: string }} timing
 * @param {[home: Element, picture: Element][]} [pictures] of what is gone and leaves under the edge
 */
export function moveEdge(section, from, timing, pictures = []) {
  const to = edgeOf(section);
  for (const [home, picture] of pictures) {
    home.append(picture);
    // A picture would play its entry again.
    for (const entry of picture.getAnimations?.({ subtree: true }) ?? []) if (entry.effect.getComputedTiming().endTime !== Infinity) entry.finish();
  }
  let last = section.lastElementChild;
  while (getComputedStyle(last).display === 'contents') last = last.lastElementChild;
  const room = (parseFloat(getComputedStyle(last).marginBottom) || 0) - section.getBoundingClientRect().height;
  const round = getComputedStyle(section).borderBottomLeftRadius;
  const inside = `inset(-60px 0px 0px round 0px 0px ${round} ${round})`;
  const effects = [
    last.animate({ marginBottom: [`${room + from}px`, `${room + to}px`] }, { ...timing, fill: 'forwards' }),
    section.animate({ clipPath: [inside, inside] }, { ...timing, fill: 'forwards' })
  ];
  const stop = () => {
    for (const effect of effects) effect.cancel();
    for (const [, picture] of pictures) picture.remove();
    running.delete(section);
    return pictures.length > 0;
  };
  running.set(section, stop);
  effects[0].onfinish = stop;
  return effects;
}

/** Where the parts of the header stand, and the blocks, seen from the row or list that holds them. */
function placesIn(section) {
  const flow = section.querySelector('.chain-band-scroll, .chain-timeline-list');
  const { left, top } = flow.getBoundingClientRect();
  // The key figures end at the right, everything else starts at the left.
  const header = new Map([...section.querySelectorAll('.chain-band-header > *')].map(node => {
    const box = node.getBoundingClientRect();
    return [node, { x: node.matches('.chain-band-stats') ? box.right : box.left, y: box.top }];
  }));
  const blocks = [...flow.querySelectorAll(BLOCKS)].map(node => {
    const block = node.querySelector('.chain-band-tile, .chain-band-cand') ?? node;
    const box = block.getBoundingClientRect();
    return /** @type {const} */ ([blockOf(node), { node, x: box.left - left, y: box.top - top, seen: !!visibleBox(block), at: [...node.parentNode.children].indexOf(node) }]);
  });
  return { flow, top, header, blocks: new Map(blocks) };
}

/** The checks in view report one after the other, and their marks a moment later. An error never waits. */
function report(section) {
  [...section.querySelectorAll('.chain-band-chk')].filter(chip => visibleBox(chip)).forEach((chip, i) => {
    if (chip.matches('.is-broken')) return;
    chip.animate([{ opacity: 0, transform: 'translateY(-9px) scale(.96)' }, {}],
      { duration: 210, delay: 40 + i * 62, easing: settle, fill: 'backwards' });
    chip.querySelector('svg:not(.check-chevron)')?.animate([{ opacity: 0, scale: '.3' }, { opacity: 1, scale: '1.25', offset: .6 }, {}],
      { duration: 250, delay: 130 + i * 62, easing: 'ease-out', fill: 'backwards' });
  });
}

/**
 * The row of checks is in the page, and the first time later than the room for it. The blocks may still be on their
 * way, and the row has gone to an open check: from where they are they take their checks along.
 * @param {Element} strip
 * @param {number} from  where the row was scrolled to before that
 */
export function checksArrived(strip, from) {
  const section = strip.closest('.chain-band');
  if (!awaited.delete(section)) return;
  const row = strip.parentElement;
  const way = row.scrollLeft - from;
  const blocks = [...row.firstElementChild.children].flatMap((block, at) => {
    const lead = block.querySelector('.chain-band-tile, .chain-band-cand');
    return lead ? [{ lead, parts: [...block.children, ...strip.children[at].children], left: lead.getBoundingClientRect().left + way }] : [];
  });
  for (const glide of blocks.flatMap(({ parts }) => parts.flatMap(part => part.getAnimations?.() ?? []))) {
    if (/** @type {KeyframeEffect} */ (glide.effect).getKeyframes()[0]?.translate) glide.cancel();
  }
  for (const { lead, parts, left } of blocks) {
    const box = lead.getBoundingClientRect();
    const x = left - box.left;
    if (Math.abs(x) < .5 || !visibleBox(lead) && (left > innerWidth || left + box.width < 0)) continue;
    for (const part of parts) part.animate(by(x, 0), FOLD);
  }
  report(section);
}

/** The checks in the state they are in: some may still be on their way. */
function pictureOf(part) {
  const picture = inertCopy(part);
  const parts = '.chain-band-chk, .chain-band-chk svg, .chain-band-health-text > *';
  const copies = picture.querySelectorAll(parts);
  part.querySelectorAll(parts).forEach((node, i) => {
    const { opacity, transform, scale } = getComputedStyle(node);
    if (opacity !== '1') Object.assign(copies[i].style, { opacity, transform, scale });
  });
  return picture;
}

/** The counts have no place any more: their picture fades where they stood. */
function countsOf(section) {
  const counts = section.querySelector('.chain-band-health-text');
  if (!counts?.offsetWidth) return;
  const { left, top } = counts.getBoundingClientRect();
  const { width, flexWrap, gap, whiteSpace } = getComputedStyle(counts);
  const picture = pictureOf(counts);
  Object.assign(picture.style, { position: 'absolute', width, flexWrap, gap, whiteSpace });
  const fade = () => {
    const now = picture.getBoundingClientRect();
    picture.style.translate = `${left - now.left}px ${top - now.top}px`;
    return picture.animate([{}, { opacity: 0 }], { duration: 120, easing: 'ease-out', fill: 'forwards' });
  };
  return { place: /** @type {[Element, Element]} */ ([counts.closest('.chain-band-health'), picture]), fade };
}

/**
 * The checks open under the chain or close again. Call this before the page changes and the result right after.
 * @param {HTMLElement} band
 * @param {boolean} open  whether they open
 */
export function toggleChecks(band, open) {
  const section = /** @type {HTMLElement} */ (band.firstElementChild);
  const from = edgeOf(section);
  if (!from) return;
  const was = placesIn(section);
  const counts = open ? undefined : countsOf(section);
  const pictures = open ? [] : [...section.querySelectorAll('.chain-band-strip, .chain-band-inner > .chain-evidence')]
    .map(part => /** @type {[Element, Element]} */ ([part.parentElement, pictureOf(part)]));
  return () => {
    // Opened again before the old row was gone: it is still there for the eye and needs no second entry.
    const again = running.get(section)?.();
    awaited.delete(section);
    const now = placesIn(section);
    const effects = moveEdge(section, from, FOLD, counts ? [...pictures, counts.place] : pictures);
    if (counts) {
      counts.fade();
      // On a wide screen the key figures get the place back.
      section.querySelector('.chain-band-stats')?.animate([{ opacity: 0 }, {}], { duration: 160, delay: 100, easing: 'ease-out', fill: 'backwards' });
    }
    const glide = (nodes, x, y) => {
      if (Math.abs(x) + Math.abs(y) > .5) for (const node of nodes) effects.push(node.animate(by(x, y), FOLD));
    };
    // On a phone the counts take lines of their own: the rest of the header and the blocks make way.
    for (const [node, { x, y }] of now.header) {
      const old = was.header.get(node);
      if (old) glide([node], old.x - x, old.y - y);
    }
    glide([now.flow, ...section.querySelectorAll('.chain-band-inner > .chain-evidence')], 0, was.top - now.top);
    const strip = section.querySelector('.chain-band-strip');
    for (const [block, { node, x, y, seen, at }] of now.blocks) {
      const old = was.blocks.get(block);
      if (!old?.seen && !seen || !old) continue;
      glide(partsOf(node), old.x - x, old.y - y);
      // A check keeps under its block.
      const check = strip?.children[open ? at : old.at];
      if (check) glide(partsOf(check), old.x - x, 0);
    }
    if (!open || again) return;
    [...section.querySelectorAll('.chain-band-health-text > :not(.is-fail, .chain-cause)')].forEach((count, i) =>
      count.animate([{ opacity: 0 }, {}], { duration: 160, delay: 60 + i * 45, easing: 'ease-out', fill: 'backwards' }));
    if (strip || section.matches('.chain-timeline')) report(section);
    else awaited.add(section);
  };
}
