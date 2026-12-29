import { late } from './workbench/lateMotion';
import { canMove, reveal } from './workbench/motion';

const settle = 'cubic-bezier(.22,.76,.22,1)';
const climb = 'cubic-bezier(.45,.04,.2,1)';
const DELAY = 120;

/**
 * Where a row stands in its table, and how many rows stand above it.
 * @typedef {{ top: number, bottom: number, place: number, hash: string }} Spot
 * @typedef {{ rows: Map<HTMLTableRowElement, Spot>, end: number }} Standings
 * @typedef {{ boards: HTMLElement, tables: Map<Element, Standings> }} Before
 */

/** Stops what moves in a table. @type {WeakMap<Element, () => void>} */
const moving = new WeakMap();

const entriesOf = table => /** @type {HTMLTableRowElement[]} */ ([...table.querySelectorAll('.pool-panel-entry')]);
const hashOf = row => row.querySelector('code').title;
const proofUnder = row => row.nextElementSibling?.matches('.pool-panel-verify-row') ? row.nextElementSibling : null;

/** As it looks right now, so rows that are still on their way go on from there. @returns {Standings} */
function measure(table) {
  const { top } = table.getBoundingClientRect();
  const boxes = entriesOf(table).map(row => /** @type {const} */ ([row, row.getBoundingClientRect()]));
  return {
    rows: new Map(boxes.map(([row, box]) => [row, { top: box.top - top, bottom: box.bottom - top, hash: hashOf(row),
      place: boxes.filter(([, other]) => other.top < box.top).length }])),
    end: table.querySelector('tbody').getBoundingClientRect().bottom - top
  };
}

/** Call this right before new rows arrive, also without a movement. @param {HTMLElement | null} boards @returns {Before | null} */
export function measureBoards(boards) {
  if (!boards) return null;
  // The browser holds on to a row in view and would scroll the page after it to its new place.
  boards.style.setProperty('overflow-anchor', 'none');
  const tables = canMove(boards) && !document.hidden ? [...boards.querySelectorAll('.pool-panel-standings')] : [];
  return { boards, tables: new Map(tables.filter(table => table.clientHeight).map(table => [table, measure(table)])) };
}

/** Call this when the new rows are in the page. @param {Before | null} before */
export function moveBoards(before) {
  if (!before) return;
  for (const [table, old] of before.tables) {
    const rows = entriesOf(table);
    const known = [...old.rows.keys()];
    const same = rows.length === known.length && rows.every((row, i) => row === known[i]);
    // A picture of a closed proof would stand under a new hash, or where its row no longer is.
    for (const row of rows) {
      if (!same || hashOf(row) !== old.rows.get(row).hash) late(row, moves => moves.dropPicture(row));
    }
    if (!same && rows.length) moveRows(table, old);
  }
  // The new rows are laid out without the hold. After that it may come back, except where rows still move.
  before.boards.getBoundingClientRect();
  before.boards.style.removeProperty('overflow-anchor');
}

/** Something to look at in the rank cell, gone with its movement. */
function decorate(cell, css, frames, timing) {
  const node = document.createElement('span');
  node.setAttribute('aria-hidden', 'true');
  node.style.cssText = `position:absolute;${css}`;
  cell.append(node);
  const effect = node.animate(frames, timing);
  effect.onfinish = effect.oncancel = () => node.remove();
  return { node, effect };
}

/** The rank counts along with the places the row passes. The real number is already under it. */
function countAlong(cell, from, to, ms) {
  const style = getComputedStyle(cell);
  const line = Math.round(parseFloat(style.lineHeight)) || 20;
  const text = document.createRange();
  text.selectNode(cell.firstChild);
  const number = text.getBoundingClientRect();
  const { color } = style;
  const hold = { duration: DELAY + ms };
  // Transparent before and after its movement, so it never stands beside the real number.
  const { node: port, effect } = decorate(cell, `overflow:hidden;opacity:0;height:${line}px;font:${style.font}`, [{ opacity: 1 }, { opacity: 1 }], hold);
  // Moved by margins from its place behind the number: `left` and `top` would count from the table once the row rests.
  const box = port.getBoundingClientRect();
  port.style.margin = `${number.top + (number.height - line) / 2 - box.top}px 0 0 ${number.left - box.left}px`;
  const reel = document.createElement('span');
  reel.style.cssText = `display:block;line-height:${line}px`;
  for (let rank = from; rank >= to; rank--) {
    const step = document.createElement('span');
    step.style.display = 'block';
    step.textContent = String(rank);
    reel.append(step);
  }
  port.append(reel);
  return [effect, cell.animate([{ color: 'transparent' }, { color: 'transparent' }], hold),
    reel.animate([{ transform: 'none', color: 'var(--proof-color)' }, { offset: .9, color: 'var(--proof-color)' },
      { transform: `translateY(${(to - from) * line}px)`, color }], { duration: ms, delay: DELAY, easing: climb, fill: 'backwards' })];
}

/** @param {Element} table @param {Standings} old */
function moveRows(table, old) {
  moving.get(table)?.();
  const now = measure(table).rows;
  const edge = table.getBoundingClientRect().top;
  const seen = ({ top, bottom }) => edge + bottom > 0 && edge + top < innerHeight;
  const effects = [];
  const slide = (row, from, to, look, timing) => {
    for (const node of [row, proofUnder(row)]) {
      if (node) effects.push(node.animate([{ ...look, transform: `translateY(${from.top - to.top}px)` }, { ...look, transform: 'none' }], { fill: 'backwards', ...timing }));
    }
  };

  // Your own row climbs from its old place, or from below the last row when it was not there.
  const own = [...now.keys()].find(row => row.dataset.own);
  const goal = now.get(own);
  const start = goal && (old.rows.get(own) ?? { top: old.end, bottom: old.end + goal.bottom - goal.top, place: old.rows.size, hash: '' });
  const climbs = goal && start.top - goal.top >= 1;
  const ms = climbs ? Math.min(1050, 520 + 90 * (start.place - goal.place)) : 0;

  for (const [row, to] of now) {
    const from = climbs && row === own ? start : old.rows.get(row);
    if (!seen(to) && !(from && seen(from))) continue;
    if (!from) {
      effects.push(reveal(row, 220, DELAY));
    } else if (climbs && row === own) {
      const tint = 'color-mix(in srgb, var(--blue) 24%, var(--panel))';
      const rank = row.querySelector('.pool-panel-cell-rank');
      slide(row, from, to, { position: 'relative', zIndex: 3 }, { duration: ms, delay: DELAY, easing: climb });
      // One sheet under all cells: Safari paints the color of a moving row cell by cell, with seams between them.
      effects.push(decorate(rank, `inset:0;z-index:-1;opacity:0;background:${tint};border-radius:${getComputedStyle(row).borderRadius}`,
        [{ opacity: 1 }, { opacity: 1 }], { duration: DELAY + ms }).effect);
      // An outline, because Safari draws no inner shadow on a table row.
      const quiet = { outline: '1px solid transparent', outlineOffset: '-1px', boxShadow: '0 0 22px transparent' };
      effects.push(row.animate([{ backgroundColor: tint }, {}], { duration: 320, delay: DELAY + ms, easing: 'ease-out' }),
        row.animate([quiet, { offset: .3, outline: '1px solid var(--bitcoin)', outlineOffset: '-1px', boxShadow: '0 0 22px var(--amber-bg)' }, quiet],
          { duration: 900, delay: DELAY + ms * .9, easing: 'ease-out' }));
      if (from.place > to.place) effects.push(...countAlong(rank, from.place + 1, to.place + 1, ms));
      if (from.hash !== to.hash) effects.push(reveal(row.querySelector('.pool-panel-cell-hash'), 260, 60));
    } else if (Math.abs(from.top - to.top) >= 1) {
      // The others give way when the climbing row reaches them.
      const reach = climbs && 1 - Math.min(1, Math.abs(from.top - goal.top) / (start.top - goal.top));
      slide(row, from, to, {}, climbs ? { duration: 300, delay: DELAY + ms * (.16 + .42 * reach), easing: settle } : { duration: 420, easing: settle });
    }
  }
  if (!effects.length) return;
  // Until all rows rest: no scrollbar for a row that starts below the table, and no page that scrolls after a moving row.
  const still = { overflowY: 'hidden', overflowAnchor: 'none' };
  effects.push(table.animate([still, still], { duration: climbs ? DELAY + ms + 320 : 420 }));
  moving.set(table, () => { for (const effect of effects) effect.cancel(); });
}
