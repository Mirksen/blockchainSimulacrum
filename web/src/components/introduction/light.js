import { scrollBehavior } from '../workbench/motion';
import { RADIUS, around, beatAt, boxOf, cardMode, clamp, factOf, find, frameRow, frameWindow, isShort, isStill, litAt, nextPayment, paymentsHeading, rowOf, showsRound, tileOf } from './places';

// Draws the dark over the page with the lit parts cut out, and keeps the card, the numbers and the pointers at what
// they belong to while the page scrolls, moves and changes. Everything is measured again in every frame.

/**
 * @import { Box, Facts, Place } from './places'
 * What the drawing moves; each is null while its place does not show it.
 * @typedef {{ dark: HTMLElement | null, rings: HTMLElement | null, card: HTMLElement | null, chip: HTMLElement | null,
 *   link: HTMLElement | null, marks: HTMLElement | null, touch: HTMLElement | null }} Nodes
 * `quiet`: the card is away while something happens. `held`: what is lit now, kept between two places.
 * `heads`: the payments that carry a number, and who gets them.
 * `turnedAt`: when the window last took another shape.
 * @typedef {{ place: Place, facts: Facts, quiet: boolean, inWindow: boolean, turnedAt: number, nodes: () => Nodes, held: { current: Box[] | null },
 *   heads: { txid: string, to: string }[] }} Scene
 */

const GAP = 22;
const EDGE = 16;
const TRAVEL_MS = 620;
const OUT_MS = 220;
const ON_MS = 420;
const SETTLE_MS = 1000;
const ease = (/** @type {number} */ part) => (part < .5 ? 4 * part ** 3 : 1 - (-2 * part + 2) ** 3 / 2);
/** @type {(a: Box, b: Box) => boolean} */
const meet = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const px = (/** @type {number} */ value) => `${value}px`;
/** @type {(node: HTMLElement, left: number, top: number) => void} */
const move = (node, left, top) => { node.style.left = px(left); node.style.top = px(top); };
/** Where a spark is now. @type {(spark: HTMLElement | SVGElement | null | undefined) => number[] | undefined} */
const headOf = spark => spark?.dataset.head?.split(',').map(Number);
/** @type {(node: HTMLElement | null, target: Element | null) => void} */
function cover(node, target) {
  const box = target?.getBoundingClientRect();
  if (!node || !box) return;
  move(node, box.left, box.top);
  node.style.width = px(box.width);
  node.style.height = px(box.height);
}

/** Starts to draw and returns how to stop. */
export function shine(/** @type {Scene} */ { place, facts, quiet, inWindow, turnedAt, nodes, held, heads }) {
  const begun = performance.now(), turned = begun - turnedAt < SETTLE_MS;
  const lit = (/** @type {number} */ now) => litAt(place, facts, now - begun);
  const docked = () => cardMode() === 'dock';
  let from = held.current;
  let since = begun;
  let phase = '';
  let frame = 0;

  /** One wallet is lit and talked about among the others. @type {(box: Box) => Box} */
  const whole = box => (place === 'balance' && boxOf([find('.wb-wallets')])) || box;

  // Scrolls so that the lit part can be seen beside, or on a phone above the card.
  function bring() {
    const parts = lit(performance.now());
    if (!parts.length) return;
    const room = docked() ? innerHeight - (nodes().card?.offsetHeight || 230) - 24 : innerHeight, behavior = turned ? 'instant' : scrollBehavior();
    let [, top, , bottom] = whole(around(parts));
    // More wallets than the window holds: then the one it is about.
    if (place === 'balance' && bottom - top > room - 24) [, top, , bottom] = around(litAt(place, facts, Infinity));
    // The sparks need the card above them.
    if (place === 'flow' && cardMode() === 'beside') scrollTo({ top: Math.max(0, scrollY + bottom - innerHeight + 18), behavior });
    else if (docked() || top < 12 || bottom > innerHeight - 12) {
      scrollTo({ top: Math.max(0, scrollY + top - Math.max(12, (room - (bottom - top)) / 2)), behavior });
    }
  }

  /** The part of the window the card leaves free. @type {(parts: Box[]) => Box} */
  function room(parts) {
    const { card } = nodes(), free = /** @type {Box} */ ([4, 4, innerWidth - 4, innerHeight - 4]);
    // How the card stands comes first: after a phone was turned, its old width would leave no room at all.
    if (card && cardMode() !== 'beside') card.dataset.side = cardMode();
    if (!card || quiet || !parts.length) return free;
    if (docked()) free[3] = innerHeight - card.offsetHeight - 24;
    if (cardMode() === 'side') {
      const [left, , right] = parts[0];
      const atLeft = left + right > innerWidth + 8;
      card.dataset.at = atLeft ? 'left' : 'right';
      if (atLeft) free[0] = card.offsetWidth + 16; else free[2] = innerWidth - card.offsetWidth - 16;
    }
    return free;
  }

  // What stays lit glides. What is new comes on after the old has gone out.
  /** @type {(goals: Box[], age: number) => [box: Box, shut: number][]} */
  function between(goals, age) {
    if (!from || isStill()) return goals.map(goal => [goal, 0]);
    const old = from, part = ease(clamp(age / TRAVEL_MS, 0, 1));
    /** @type {[Box, number][]} */
    const shown = [];
    for (const goal of goals) {
      const start = old.find(box => meet(box, goal));
      if (start) shown.push([/** @type {Box} */ (goal.map((edge, i) => start[i] + (edge - start[i]) * part)), 0]);
      else if (age >= OUT_MS) shown.push([goal, 1 - clamp((age - OUT_MS) / ON_MS, 0, 1)]);
    }
    if (age < OUT_MS) for (const box of old) if (!goals.some(goal => meet(box, goal))) shown.push([box, age / OUT_MS]);
    return shown;
  }

  /** @type {(parts: [Box, number][]) => void} */
  function paint(parts) {
    const { dark, rings } = nodes();
    if (!dark || !rings) return;
    let path = `M0 0H${innerWidth}V${innerHeight}H0Z`;
    /** @type {HTMLElement[]} */ ([...rings.children]).forEach((ring, i) => {
      ring.hidden = !parts[i];
      if (!parts[i]) return;
      const [[left, top, right, bottom], shut] = parts[i];
      const width = Math.max(0, right - left), height = Math.max(0, bottom - top), r = Math.min(RADIUS[place], width / 2, height / 2);
      const corner = `A${r} ${r} 0 0 1 `;
      path += `M${left + r} ${top}H${right - r}${corner}${right} ${top + r}V${bottom - r}${corner}${right - r} ${bottom}H${left + r}${corner}${left} ${bottom - r}V${top + r}${corner}${left + r} ${top}Z`;
      move(ring, left, top);
      ring.style.width = px(width);
      ring.style.height = px(height);
      ring.style.borderRadius = px(r);
      ring.style.setProperty('--shut', shut.toFixed(3));
    });
    dark.style.clipPath = `path(evenodd, "${path}")`;
  }

  // Beside what it explains. The pointer aims at the lit part itself, `goal`; the card may stand beside more than that.
  /** @type {(card: HTMLElement, beside: Box, goal: Box) => void} */
  function put(card, [left, top, right, bottom], goal) {
    // Beside an open window, not over it.
    const space = left - 39, least = place === 'pay' ? 272 : 250; // Its button has the most words.
    const narrow = inWindow && cardMode() === 'beside' && space >= least && space < 372;
    card.style.width = narrow ? px(space) : '';
    card.toggleAttribute('data-narrow', narrow && space < 320);
    if (cardMode() !== 'beside') { card.style.left = card.style.top = ''; return; }
    const width = card.offsetWidth, height = card.offsetHeight;
    const middle = (goal[1] + goal[3]) / 2, centre = (goal[0] + goal[2]) / 2;
    const y = clamp(middle - height / 2, EDGE, innerHeight - EDGE - height), x = clamp(centre - width / 2, EDGE, innerWidth - EDGE - width);
    const candidate = place === 'loop' && showsRound() ? litAt('race', facts, 0)[0] : null;
    if (candidate) { // In the free corner of the chain, clear of all four parts.
      const roof = boxOf([find('.wb-mempool')])?.[1] ?? innerHeight;
      card.dataset.side = 'free';
      const beyond = candidate[2] + GAP;
      return move(card, Math.round(beyond + width + EDGE < innerWidth ? beyond : candidate[0] - GAP - width), Math.round(Math.max(EDGE, roof - 14 - height)));
    }
    const above = Math.max(6, top - GAP - height), below = bottom + GAP;
    // The reward comes from the miners: not behind the card on its way.
    const head = place === 'flow' ? headOf(find('.nova-flight')) : null;
    const behind = head && head[1] < above + height + EDGE && Math.abs(head[0] - x - width / 2) < width / 2 + 2 * EDGE;
    /** @type {[string, number, number]} */
    const [side, cardX, cardY] = place === 'link' && below + height + 6 < innerHeight ? ['below', x, below]
      // Many wallets leave no room above them: then over the miners, clear of their lanes.
      : place === 'flow' && top - GAP - height < 6 && left - GAP - width > EDGE ? ['left', left - GAP - width, EDGE]
      : place === 'flow' ? ['above', behind ? innerWidth - EDGE - width : x, above]
        : right + GAP + width + EDGE < innerWidth ? ['right', right + GAP, y]
          : left - GAP - width > EDGE ? ['left', left - GAP - width, y]
            : below + height + EDGE < innerHeight ? ['below', x, below] : ['above', x, above];
    card.dataset.side = side;
    move(card, Math.round(cardX), Math.round(cardY));
    const tip = side === 'left' || side === 'right' ? clamp(middle - cardY, 26, height - 26) : clamp(centre - cardX, 26, width - 26);
    card.style.setProperty('--tip', px(Math.round(tip)));
  }

  // The hash of the old block and the place in the new one that repeats it, with an arrow back.
  function drawLink() {
    const { link, touch } = nodes();
    const old = tileOf(facts.height - 1)?.getBoundingClientRect(), young = tileOf(facts.height)?.getBoundingClientRect();
    if (!old || !young || !link) return;
    const [goal, source] = /** @type {HTMLElement[]} */ ([...link.querySelectorAll('.intro-tag')]);
    const top = Math.max(old.bottom, young.bottom) - goal.offsetHeight + 6;
    move(goal, old.left + old.width / 2 - goal.offsetWidth / 2, top);
    move(source, young.left + young.width / 2 - source.offsetWidth / 2, top);
    const start = young.left + young.width / 2 - source.offsetWidth / 2 - 3, end = old.left + old.width / 2 + goal.offsetWidth / 2 + 4, y = top + goal.offsetHeight / 2;
    link.querySelector('path')?.setAttribute('d', `M${start} ${y}H${end + 2}M${end + 8} ${y - 6}L${end + 1} ${y}L${end + 8} ${y + 6}`);
    cover(touch, tileOf(facts.height));
  }

  /** @type {(spots: ([left: number, top: number] | null | undefined | false)[]) => void} */
  const drawMarks = spots => [...nodes().marks?.children ?? []].forEach((mark, i) => {
    const spot = spots[i], node = /** @type {HTMLElement} */ (mark);
    node.hidden = !spot;
    if (spot) move(node, spot[0], spot[1]);
  });

  /** @type {(free: Box) => void} */
  function markFacts(free) {
    const small = cardMode() !== 'beside';
    drawMarks([factOf('previous'), factOf('miner'), paymentsHeading()].map(node => {
      const box = node?.getBoundingClientRect();
      if (!box || box.top + 26 >= free[3]) return null;
      return small ? [Math.min(box.right, free[2]) - 24, box.top + 4] : [box.left - 30, box.top + Math.min(box.height, 46) / 2 - 11];
    }));
  }

  // A number rides on the head of each spark the card talks about. The others step back.
  function markSparks() {
    const jobs = [.../** @type {NodeListOf<SVGElement>} */ (document.querySelectorAll('.pending-flights g[data-txid]'))];
    const sparks = [find('.nova-flight'), ...heads.map(({ txid }) => jobs.find(job => job.dataset.txid === txid))];
    jobs.forEach((job, i) => {
      const back = !quiet && !sparks.includes(job);
      for (const node of [job, ...document.querySelectorAll(`.pending-flights canvas[data-nth="${i}"]`)]) node.toggleAttribute('data-back', back);
    });
    if (quiet) return;
    const card = boxOf([nodes().card]);
    const isFree = (/** @type {[number, number]} */ [x, y]) => !card || !meet([x, y, x + 22, y + 22], card);
    drawMarks([facts.second ?? '', ...heads.slice(0, isShort() ? 1 : 2).map(({ to }) => to)].map((name, i) => {
      const head = headOf(sparks[i]), row = rowOf(name)?.getBoundingClientRect();
      /** @type {[number, number][]} */
      const spots = [...head ? /** @type {[number, number][]} */ ([[head[0] - 11, head[1] - 36], [head[0] - 11, head[1] + 14]]) : [], ...row ? /** @type {[number, number][]} */ ([[row.left - 8, row.top + row.height / 2 - 11]]) : []];
      return spots.find(isFree); // A spark behind the card has its number where it arrives.
    }));
  }

  const show = () => {
    if (turned) frameRow(place, facts.height);
    if (inWindow) return turned && frameWindow(place);
    if (place !== 'found' && !(place === 'loop' && showsRound())) bring();
  };
  show();
  let frames = 0;
  const draw = () => {
    frame = requestAnimationFrame(draw);
    const now = performance.now(), { card, chip, touch } = nodes();
    // The page takes its new shape over the next frames, and on a busy phone over many.
    if (turned && ++frames % 8 === 0 && (frames < 60 || now - begun < SETTLE_MS)) show();
    const beat = place === 'loop' ? beatAt(now - begun) : null;
    const next = beat !== null ? `beat ${beat}` : place === 'balance' && now - begun >= 1100 ? 'close' : 'wide';
    if (phase && next !== phase) {
      from = held.current;
      since = now;
      if (beat !== null && docked()) bring();
    }
    phase = next;
    if (card && beat !== null) card.dataset.beat = String(beat);
    const parts = lit(now), free = room(parts);
    const goals = parts.map(box => /** @type {Box} */ ([Math.max(free[0], box[0]), Math.max(free[1], box[1]), Math.min(free[2], box[2]), Math.min(free[3], box[3])]))
      .filter(box => box[3] - box[1] > 8 && box[2] - box[0] > 8);
    // A part may still be on its way into the picture.
    if (!goals.length && beat === null) return;
    const age = now - since, shown = between(goals, age);
    held.current = shown.map(([box]) => box);
    paint(shown);
    const main = place === 'again' ? goals.at(-1) : goals[0];
    // The card stays where it is while the light closes in on one wallet.
    if (card && main) put(card, whole(main), main);
    if (chip && main) {
      const half = chip.offsetWidth / 2;
      move(chip, clamp((main[0] + main[2]) / 2, half + 8, innerWidth - half - 8), Math.min(main[3] + 14, innerHeight - chip.offsetHeight - 8));
    }
    if (place === 'link') drawLink();
    if (place === 'pool') cover(touch, nextPayment());
    if (place === 'inside') markFacts(free);
    if (place === 'flow') markSparks();
    if (beat !== null) drawMarks([0, 1, 2, 3].map(i => {
      const box = beat === i ? goals[0] : beat === 4 && showsRound() ? goals[i] : null;
      return box && age >= OUT_MS && [box[0] - 8, box[1] - 9];
    }));
  };
  draw();
  return () => cancelAnimationFrame(frame);
}
