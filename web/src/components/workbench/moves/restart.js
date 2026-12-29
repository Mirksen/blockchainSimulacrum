import { onResize } from '../../../lib/onResize';
import { inertCopy, visibleBox } from '../motion';
import { settle } from './enter';

/** @typedef {{ left: number, top: number, width: number, height: number }} Box */

// The window that asked fades at the same time. Under its dim nobody would see the first block start.
const WAIT = 60;
const RUN = { duration: 430, easing: 'cubic-bezier(.5,.02,.24,1)' };
const OUT = 'ease-out';
const TOP = '0 auto auto 0';

const BLOCKS = '.chain-band-row:not(.chain-band-strip) > .chain-band-item, .chain-timeline-row';
const LINK = '.chain-band-link, .chain-pulse, .chain-timeline-link';
// What is written beside a block stays behind. In the list that is the whole row next to the miniature.
const LABELS = `.chain-band-num, .chain-band-tile-top, .chain-band-tile-prev, .chain-band-tile-was, .chain-band-tile-status, .chain-band-age,
  .chain-band-meets, .chain-band-pace, .chain-band-ahead, .chain-band-order, .chain-timeline-row > :not(.chain-timeline-mark, .chain-timeline-link)`;
// Closed bubbles and the light of a block at rest.
const UNSEEN = '.chain-band-tip, .chain-band-ltip, .idle-accent';

/** Ends the movement that still runs. @type {(() => void) | undefined} */
let running;

/** @param {HTMLElement} node @param {Box} box @param {Box} [origin]  what `left` and `top` count from */
function place(node, box, origin = { left: 0, top: 0, width: 0, height: 0 }) {
  Object.assign(node.style, { position: 'absolute', margin: 0, minHeight: 0, maxHeight: 'none',
    left: box.left - origin.left + 'px', top: box.top - origin.top + 'px', width: box.width + 'px', height: box.height + 'px' });
}

/** The element without its contents: what goes into it looks as in the original. */
function shell(node) {
  const copy = /** @type {HTMLElement} */ (node.cloneNode(false));
  for (const name of ['id', 'aria-label', 'data-coach-target']) copy.removeAttribute(name);
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  copy.style.pointerEvents = 'none';
  return copy;
}

/** The part of it that the window shows. @param {Element} node @returns {Box} */
function inWindow(node) {
  const { left, width, top, bottom } = node.getBoundingClientRect();
  const from = Math.max(0, top);
  return { left, width, top: from, height: Math.max(0, Math.min(innerHeight, bottom) - from) };
}

/** The frame of a picture: no surface of its own, and nothing in it makes the page longer. */
function frameOf(node, box) {
  const image = shell(node);
  Object.assign(image.style, { background: 'none', borderColor: 'transparent', boxShadow: 'none', overflow: 'hidden', zIndex: 6 });
  return { image, inside: { ...box, left: box.left + node.clientLeft, top: box.top + node.clientTop } };
}

/** Puts a picture over its place. Without an `inset` it goes along when its new home moves. */
function show(image, home, box, inset = 'auto') {
  place(image, box);
  image.style.inset = inset;
  home.append(image);
  const at = image.getBoundingClientRect();
  image.style.translate = `${box.left - at.left}px ${box.top - at.top}px`;
}

/** The blocks in view, newest first, as they stand. */
function pictureOfChain(band) {
  const node = band.querySelector('.chain-band, .chain-timeline');
  const home = node?.querySelector('.chain-band-scroll, .chain-timeline-list');
  const seen = home ? [...home.querySelectorAll(BLOCKS)].filter(visibleBox) : [];
  if (!seen.length) return;
  const list = home.matches('.chain-timeline-list');
  if (!list) seen.reverse();
  // The page can move under the picture when it gets shorter: it has the whole height of the window.
  const surface = inWindow(node);
  const box = { ...surface, top: 0, height: innerHeight };
  const { image, inside } = frameOf(node, box);
  const { left, width } = home.getBoundingClientRect();
  const port = { ...box, left, width };
  const room = shell(home);
  place(room, port, inside);
  room.style.padding = '0';
  if (!list) {
    // Blocks at the edge stay cut off and faded as they are.
    Object.assign(room.style, { overflow: 'hidden', maskImage: getComputedStyle(home).maskImage });
    room.style.setProperty('animation', 'none', 'important');
  }
  image.append(room);
  const blocks = seen.map((item, i) => {
    const at = item.getBoundingClientRect();
    const face = item.querySelector('.block-assembly')?.getBoundingClientRect();
    const copy = inertCopy(item);
    copy.classList.remove('is-found');
    copy.removeAttribute('data-index');
    for (const part of copy.querySelectorAll(UNSEEN)) part.remove();
    // The open lid of a waiting block floats. Its picture stands where it is.
    const lid = /** @type {HTMLElement | null} */ (copy.querySelector('.is-cand .block-lid'));
    if (lid) Object.assign(lid.style, { animation: 'none', translate: getComputedStyle(item.querySelector('.block-lid')).translate });
    // In the list its margins reach out of the row, and those of a copy cannot.
    const waiting = /** @type {HTMLElement | null} */ (copy.querySelector('.chain-timeline-cand'));
    if (waiting) waiting.style.margin = '0';
    place(copy, at, port);
    // An older block passes in front of the newer ones.
    copy.style.zIndex = String(i);
    room.append(copy);
    return { copy, at, face: face?.width ? face : at };
  });
  return { image, box, blocks, list, surface };
}

/** The payments in view, with their place on the card. */
function pictureOfPayments(card) {
  const list = card?.querySelector('.mempool-card-list');
  const rows = list ? [...list.querySelectorAll('.mempool-card-tx')].filter(visibleBox) : [];
  if (!rows.length) return;
  const box = inWindow(card);
  const { image, inside } = frameOf(card, box);
  const room = shell(list);
  const port = inWindow(list);
  place(room, port, inside);
  room.style.overflow = 'hidden';
  image.append(room);
  const copies = rows.map(row => {
    const copy = inertCopy(row);
    place(copy, row.getBoundingClientRect(), port);
    room.append(copy);
    return copy;
  });
  return { image, box, copies, top: card.getBoundingClientRect().top };
}

/** The balances in view by wallet, as they stood. @returns {Map<string, { copy: HTMLElement, box: Box }>} */
function pictureOfBalances() {
  const rows = /** @type {HTMLElement[]} */ ([...document.querySelectorAll('.wb-wallets .wallets-card-row')]);
  return new Map(rows.flatMap(row => {
    const balance = row.querySelector('.wallets-card-bal');
    const box = visibleBox(balance);
    return box ? [[row.dataset.wallet, { copy: inertCopy(balance), box }]] : [];
  }));
}

/**
 * A new chain: the old blocks run back into Genesis, the payments leave and the balances fall to zero.
 * Call this while the old chain is on the page. What it returns belongs right after the change: the new
 * state is there at once, and only pictures of the old one move.
 */
export function prepareRestart() {
  running?.();
  const band = document.querySelector('.wb-band');
  if (document.hidden || !band?.getBoundingClientRect().width) return;
  const chain = pictureOfChain(band);
  const payments = pictureOfPayments(document.querySelector('.wb-mempool .mempool-card'));
  const balances = pictureOfBalances();
  const below = document.querySelector('.wb-grid')?.getBoundingClientRect().top;

  return () => {
    const desk = /** @type {HTMLElement | null} */ (document.querySelector('.wb-band'));
    const start = desk?.querySelector('.candidate-start');
    // Without its start button a candidate is being mined already.
    if (!start) return;
    /** @type {Animation[]} */
    const effects = [];
    /** What comes up from below a shorter list. @type {Animation[]} */
    const rising = [];
    /** @type {HTMLElement[]} */
    const pictures = [];
    /** @type {(node: Element | null | undefined, frames: Keyframe[], timing: KeyframeAnimationOptions) => void} */
    const move = (node, frames, timing) => { if (node) effects.push(node.animate(frames, timing)); };
    /** @type {(image: HTMLElement, ...where: [home: Element, box: Box, inset?: string]) => void} */
    const add = (image, ...where) => { show(image, ...where); pictures.push(image); };

    // Open details close with the old chain. They would take the cards up before the blocks have left.
    for (const change of desk.getAnimations({ subtree: true })) if (change instanceof CSSTransition) change.finish();
    const genesis = desk.querySelector('[data-index="0"]');
    const face = genesis?.querySelector('.block-assembly');
    const goal = visibleBox(face);
    const grid = document.querySelector('.wb-grid');
    const shift = below - grid.getBoundingClientRect().top;
    const count = chain?.blocks.length ?? 0;
    const step = Math.min(58, 290 / Math.max(1, count));
    const last = WAIT + Math.max(0, count - 1) * step;

    if (chain && goal) {
      const { image, box, blocks, list } = chain;
      add(image, desk, box, TOP);
      blocks.forEach(({ copy, at, face: from }, i) => {
        const delay = WAIT + i * step;
        const gone = { delay, easing: OUT, fill: /** @type {const} */ ('forwards') };
        const fade = [{ opacity: 1 }, { opacity: 0 }];
        for (const node of copy.querySelectorAll(LINK)) move(node, fade, { ...gone, duration: 90 });
        if (list) move(copy, fade, { ...gone, duration: 90, pseudoElement: '::before' });
        for (const node of copy.querySelectorAll(LABELS)) move(node, fade, { ...gone, duration: 110 });
        const x = goal.left - from.left + (goal.width - from.width) / 2;
        const y = goal.top - from.top + (goal.height - from.height) / 2;
        copy.style.transformOrigin = `${from.left - at.left + from.width / 2}px ${from.top - at.top + from.height / 2}px`;
        move(copy, [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: .72 },
          { transform: `translate(${x}px,${y}px) scale(${.94 * goal.width / from.width})`, opacity: 0 }], { ...RUN, delay, fill: 'forwards' });
      });
      const end = last + RUN.duration;
      move(genesis, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: end - 300, easing: OUT, fill: 'backwards' });
      move(face, [{ transform: 'none' }, { transform: 'translateY(3px) scale(.985)', offset: .35 }, { transform: 'none' }],
        { duration: 260, delay: end - 110, easing: OUT });
      move(face.querySelector('.block-stamp'), [{ filter: 'none' },
        { filter: 'drop-shadow(0 0 9px var(--bitcoin)) brightness(1.35)', offset: .4 }, { filter: 'none' }],
      { duration: 280, delay: end - 110, easing: OUT });
      move(start.closest(BLOCKS), [{ opacity: 0, transform: list ? 'translateY(-14px)' : 'translateX(-54px)' }, { opacity: 1, transform: 'none' }],
        { duration: 300, delay: end - 130, easing: settle, fill: 'backwards' });
      // A shorter list draws what is below it up behind its oldest block, at most from the edge of the window.
      const figures = desk.querySelector('.chain-timeline-figs');
      const far = Math.min(shift, innerHeight - (figures ?? grid).getBoundingClientRect().top);
      if (Math.abs(far) > 1) for (const node of [figures, grid]) {
        if (node) rising.push(node.animate([{ transform: `translateY(${far}px)` }, { transform: 'none' }], { ...RUN, delay: last, fill: 'backwards' }));
      }
      effects.push(...rising);
      // Its new lower edge would cross the old rows.
      if (list) move(desk.querySelector('.chain-timeline'), [{ borderColor: 'var(--bg)' }, { borderColor: 'var(--bg)', offset: .8 }, {}], { duration: end });
    } else if (chain) {
      // Another part of the page is in view now: the picture covers it and fades.
      const { image, box, surface: { top, height } } = chain;
      Object.assign(image.style, { background: 'var(--bg)', clipPath: `inset(${top}px 0 ${innerHeight - top - height}px)` });
      add(image, desk, box, TOP);
      move(image, [{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: OUT, fill: 'forwards' });
    }

    const card = document.querySelector('.wb-mempool .mempool-card');
    if (payments && card && (goal || Math.abs(shift) < 1)) {
      const { image, box, copies, top } = payments;
      add(image, card.parentElement, { ...box, top: box.top - top + card.getBoundingClientRect().top });
      copies.forEach((copy, i) => move(copy, [{ opacity: 1, transform: 'none' },
        { opacity: 0, transform: copy.matches('.is-coinbase') ? 'none' : 'translateX(-14px)' }],
      { duration: 170, delay: WAIT + i * 24, easing: 'ease-in', fill: 'both' }));
      move(card.querySelector('.mempool-card-list'), [{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: Math.max(260, WAIT + copies.length * 24 + 100), easing: OUT, fill: 'backwards' });
    }

    let changed = 0;
    for (const row of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.wb-wallets .wallets-card-row'))) {
      const balance = row.querySelector('.wallets-card-bal');
      const before = balances.get(row.dataset.wallet);
      const now = visibleBox(balance);
      if (!before || !now || before.copy.textContent === balance.textContent) continue;
      const timing = { duration: 210, delay: 90 + changed++ * 34, easing: OUT };
      add(before.copy, row, { ...before.box, left: now.left + now.width - before.box.width, top: now.top });
      move(before.copy, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(7px)' }], { ...timing, fill: 'forwards' });
      move(balance, [{ opacity: 0, transform: 'translateY(-7px)' }, { opacity: 1, transform: 'none' }], { ...timing, fill: 'backwards' });
    }

    const { offsetWidth } = desk;
    const { scrollY } = globalThis;
    const listening = new AbortController();
    const { signal } = listening;
    const stop = () => {
      if (running === stop) running = undefined;
      ignore();
      listening.abort();
      for (const effect of effects) effect.cancel();
      for (const picture of pictures) picture.remove();
    };
    // The shorter page may scroll by itself once, before this frame is shown.
    const scrolled = () => { if (Math.abs(globalThis.scrollY - scrollY) > 1) stop(); };
    // The start button goes when a search begins, when the row becomes a list and with the view itself.
    const ignore = onResize([start, desk], () => { if (!start.isConnected || desk.offsetWidth !== offsetWidth) stop(); });
    addEventListener('resize', stop, { signal });
    addEventListener('scroll', scrolled, { signal, passive: true });
    // A click belongs to the element under both the press and the release: a pressed button waits for the finger.
    /** @type {(rate: number) => () => void} */
    const pace = rate => () => { for (const effect of rising) effect.playbackRate = rate; };
    addEventListener('pointerdown', pace(0), { signal, capture: true });
    for (const end of ['pointerup', 'pointercancel', 'contextmenu', 'dragstart']) addEventListener(end, pace(1), { signal, capture: true });
    running = stop;
    Promise.all(effects.map(effect => effect.finished)).then(stop, stop);
  };
}
