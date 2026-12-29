// Where things are on the page while the introduction runs: what is lit at each place, in viewport pixels.
// Boxes are [left, top, right, bottom].

/** @typedef {[number, number, number, number]} Box */
/** @typedef {import('../../lib/introduction').Stop | 'found' | 'race'} Place  `found` and `race` are lit without a card. */

/** How the card stands: beside what it explains, at the lower edge of a phone, or at the free side of a phone on its side. */
export const cardMode = () => (innerHeight <= 480 && innerWidth >= 560 ? 'side' : innerWidth < 768 ? 'dock' : 'beside');
/** Little height: the examples come without the sentence before them. */
export const isTight = () => innerHeight < (cardMode() === 'dock' ? 700 : 730);
/** A very low window has room for two examples only. */
export const isShort = () => cardMode() === 'side' || innerHeight < (cardMode() === 'dock' ? 620 : 660);
const isRoomy = () => cardMode() === 'beside' && innerWidth >= 1000;
/** The whole round fits into the window: chain, and below it miners, payments and wallets side by side (Panorama.css). */
export const showsRound = () => cardMode() === 'beside' && innerWidth >= 1260;
export const isStill = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

export const find = (/** @type {string} */ selector) => /** @type {HTMLElement | null} */ (document.querySelector(selector));
const all = (/** @type {string} */ selector) => /** @type {HTMLElement[]} */ ([...document.querySelectorAll(selector)]);
/** Any text, such as the name of a wallet, inside an attribute selector. */
const quoted = (/** @type {string} */ text) => JSON.stringify(text);

export const tileOf = (/** @type {number} */ height) => find(`.chain-band-item[data-index="${height}"] .chain-band-tile`);
export const rowOf = (/** @type {string} */ name) => find(`.wallets-card-row[data-wallet=${quoted(name)}]`);
export const walletRows = () => all('.wallets-card-row');
/** The first payment the next block takes. */
export const nextPayment = () => find('.mempool-card-tx[data-txid]:not(.is-waiting)');
export const factOf = (/** @type {'previous' | 'miner'} */ name) => find(`.pan-inspector [data-fact=${name}]`);
export const paymentsHeading = () => find('.pan-inspector .block-tx-head');

/** @type {(nodes: (Element | null | undefined | false)[]) => Box | null} */
export function boxOf(nodes) {
  const boxes = nodes.flatMap(node => (node ? [node.getBoundingClientRect()] : [])).filter(box => box.width);
  return boxes.length ? [Math.min(...boxes.map(box => box.left)), Math.min(...boxes.map(box => box.top)),
    Math.max(...boxes.map(box => box.right)), Math.max(...boxes.map(box => box.bottom))] : null;
}
/** @type {(boxes: Box[]) => Box} */
export const around = boxes => [Math.min(...boxes.map(box => box[0])), Math.min(...boxes.map(box => box[1])),
  Math.max(...boxes.map(box => box[2])), Math.max(...boxes.map(box => box[3]))];
export const clamp = (/** @type {number} */ value, /** @type {number} */ least, /** @type {number} */ most) => Math.max(least, Math.min(value, Math.max(least, most)));
/** @type {(box: Box | null, x: number, y?: number) => Box | null} */
const grow = (box, x, y = x) => box && [box[0] - x, box[1] - y, box[2] + x, box[3] + y];

/** What a window with a scroll bar shows of `box`. @type {(node: Element | null, box: Box | null) => Box | null} */
function within(node, box) {
  const pane = boxOf([node]);
  return box && pane && [box[0], Math.max(box[1], pane[1]), box[2], Math.min(box[3], pane[3])];
}

/** The element that scrolls `node` along one axis. @type {(node: Element | null, axis: 'x' | 'y') => Element | null} */
function scrollerOf(node, axis) {
  for (let box = node; box && box !== document.body; box = box.parentElement) {
    const style = getComputedStyle(box);
    if (axis === 'x' ? box.scrollWidth > box.clientWidth + 4 && /auto|scroll/.test(style.overflowX)
      : box.scrollHeight > box.clientHeight + 4 && /auto|scroll/.test(style.overflowY)) return box;
  }
  return null;
}
/** Rolls the row of blocks until `node` is at its left edge, or to its end. */
function rollRow(/** @type {HTMLElement | null} */ node, { end = false } = {}) {
  const band = scrollerOf(node, 'x');
  if (!node || !band) return;
  const left = end ? band.scrollWidth : band.scrollLeft + node.getBoundingClientRect().left - band.getBoundingClientRect().left - 24;
  band.scrollTo({ left, behavior: 'instant' });
}
/** Rolls the row to the blocks a place shows. @type {(place: Place, height: number) => void} */
export function frameRow(place, height) {
  if (place === 'link') rollRow(tileOf(height - 1)); // The link needs both blocks.
  else if (place === 'found') rollRow(tileOf(height));
  else if (place === 'tries' || place === 'race' || place === 'loop') rollRow(tileOf(height), { end: true });
}
/** Scrolls the window around `node` by `way` pixels. */
const scrollInside = (/** @type {Element | null} */ node, /** @type {number} */ way) => scrollerOf(node, 'y')?.scrollBy({ top: way, behavior: 'instant' });

/** On a phone on its side an open window leaves one side to the card (Introduction.css). */
export const makeRoom = () => find('dialog[open]')?.setAttribute('data-beside-card', '');

/** Scrolls an open window until the card can stand beside what it explains there. @type {(place: Place) => void} */
export function frameWindow(place) {
  const mode = cardMode(), small = mode !== 'beside';
  if (place === 'inside') {
    // On a phone on its side the details scroll within the window, and the window itself stays at its start.
    const row = factOf('previous'), outer = scrollerOf(scrollerOf(row, 'y')?.parentElement ?? null, 'y');
    if (outer) outer.scrollTop = 0;
    const top = row?.getBoundingClientRect().top ?? 0;
    const foot = (find('.pan-inspector .block-tx-row') ?? paymentsHeading())?.getBoundingClientRect().bottom ?? 0;
    if (small || foot > innerHeight - 20) scrollInside(row, top - (small ? mode === 'side' ? 24 : 44 : Math.max(20, innerHeight - 60 - (foot - top))));
  } else if (small) {
    const flow = find('.details-modal .value-flow');
    scrollInside(flow, (flow?.getBoundingClientRect().bottom ?? 0) - (innerHeight - (mode === 'dock' ? 330 : 20)));
  }
}

const lanes = () => grow(boxOf([find('.next-block-lanes')]), 10);
const candidate = () => grow(boxOf([find('.chain-band-cand .block-assembly')]), 16, 14);
const wallets = () => grow(boxOf(walletRows()), 6, 8);

/** The four parts of a round, in the order of its sentences. */
const roundParts = () => [boxOf([find('.wb-mempool')]), lanes(), candidate(), wallets()];
/** Which part of the round is lit after `ms`; 4 is all of it. */
export function beatAt(/** @type {number} */ ms) {
  if (isStill() || !(showsRound() || cardMode() === 'dock')) return 4;
  return Math.min(4, Math.floor(ms / (cardMode() === 'dock' ? 2400 : 1700)));
}

/**
 * What the places need to know: the height of the first block, who found it and who the second.
 * @typedef {{ height: number, winner: string | undefined, second: string | undefined }} Facts
 */

/** @type {Record<Place, (facts: Facts, ms: number) => (Box | null | false | undefined)[]>} */
const LIT = {
  miners: () => [lanes()],
  tries: () => [candidate(), isRoomy() && lanes()],
  race: () => [candidate(), isRoomy() && lanes()],
  found: ({ height }) => [grow(boxOf([tileOf(height)]), 14, 10)],
  // First all wallets, then the one that got something.
  balance: ({ winner }, ms) => [ms < 1100 && !isStill() ? boxOf([find('.wb-wallets')]) : grow(boxOf([rowOf(winner ?? '')]), 4) ?? boxOf([find('.wb-wallets')])],
  link({ height }) {
    const blocks = boxOf([tileOf(height - 1), tileOf(height)]), band = boxOf([find('.wb-band')]);
    return [blocks && band && [blocks[0] - 18, blocks[1] - 26, blocks[2] + 18, Math.min(blocks[3] + 14, band[3] - 3)]];
  },
  inside() {
    const besides = cardMode() === 'beside';
    return [within(find('.pan-inspector'), grow(boxOf([factOf('previous'), factOf('miner'), besides && paymentsHeading(), besides && find('.pan-inspector .block-tx-row')]), besides ? 16 : 8, 8))];
  },
  pool: () => [boxOf([find('.wb-mempool')])],
  pay: () => [cardMode() === 'beside' && innerWidth >= 1300 && grow(boxOf([find('.details-modal-amount')]), 8, 4), grow(boxOf([find('.details-modal .value-flow')]), 10)],
  again: ({ height, second }) => [showsRound() && grow(boxOf([tileOf(height + 1)]), 14, 10), grow(boxOf([find(`.next-block-lane[data-miner=${quoted(second ?? '')}]`)]), 10, 6)],
  flow: () => [grow(boxOf([...(cardMode() === 'beside' ? all('.mempool-card-tx[data-txid]') : []), ...walletRows()]), 8, 10)],
  after: () => [wallets()],
  loop(_, ms) {
    const beat = beatAt(ms), parts = roundParts();
    return beat < 4 ? [parts[beat]] : showsRound() ? parts : [parts[2], isRoomy() && parts[1]];
  },
  pace: () => [grow(boxOf([find('.pan-target-trigger')]), 10, 8)]
};
/** @type {Record<Place, number>} */
export const RADIUS = { miners: 16, tries: 20, race: 20, found: 26, balance: 14, link: 24, inside: 16, pool: 22, pay: 18, again: 18, flow: 18, after: 16, loop: 18, pace: 22 };

/** The lit parts at `place`, `ms` after it was chosen. @type {(place: Place, facts: Facts, ms: number) => Box[]} */
export const litAt = (place, facts, ms) => LIT[place](facts, ms).flatMap(box => (box ? [box] : []));
