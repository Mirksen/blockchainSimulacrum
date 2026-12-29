import { media } from '../../../hooks/media';
import { leaveDialog } from './dialog';
import { settle } from './enter';

const GLIDE = { duration: 300, easing: settle };
const GROW = { duration: 420, easing: settle };

/** What still glides, grows or waits for its turn, by its list or bar. @type {WeakMap<Element, Animation[]>} */
const running = new WeakMap();

/**
 * Call this while the page still shows the old state. What it returns lets the new one move, if one
 * more step of the same mission is done. Everything stands in its final place then and only looks as
 * if it came from the old one.
 * @typedef {{ at: { current: HTMLElement }, info: { index: number, stepsDone: number } }} Shown
 *   the list of missions or the slim bar, and what it shows
 * @param {Shown} before
 * @param {Shown} now
 * @param {(pane: HTMLElement, mission: HTMLElement) => void} reveal  scrolls the list to its place
 */
export function finishStep({ info: old }, { info, at: { current: node } }, reveal) {
  if (old.index === info.index && old.stepsDone === info.stepsDone) return;
  const further = old.index === info.index && old.stepsDone < info.stepsDone && !document.hidden;
  const play = !further ? undefined : node.matches('.mission-rail-bar') ? growBar(node) : moveOn(node, old.stepsDone, reveal);
  return () => {
    for (const effect of running.get(node) ?? []) effect.cancel();
    running.set(node, play?.() ?? []);
  };
}

function growBar(bar) {
  const line = bar.querySelector('.mission-rail-bar-prog i');
  if (!line?.parentElement.getBoundingClientRect().width) return;
  const { width } = line.getBoundingClientRect();
  return () => [
    line.animate([{ width: `${width}px` }, {}], GROW),
    bar.querySelector('.mission-rail-bar-n').animate([{ scale: 1 }, { offset: .4, scale: 1.22 }, { scale: 1 }],
      { duration: 320, delay: 200, easing: 'ease-out' })
  ];
}

function moveOn(pane, done, reveal) {
  const card = pane.querySelector('.mission-rail-mission.is-active');
  const line = card?.querySelector('.mission-rail-progress i');
  const { height } = pane.getBoundingClientRect();
  if (!line || !height) return;
  // The steps one by one: Show me leaves the one and makes room in the next.
  const parts = () => [...card.querySelectorAll('.mission-rail-body > :not(ol), .mission-rail-step')];
  const before = new Map([card, ...parts()].map(part => [part, part.getBoundingClientRect()]));
  const { width } = line.getBoundingClientRect();
  return () => {
    if (!line.isConnected) return;
    reveal(pane, card);
    const glides = moveRoom(pane, card, parts().filter(part => before.has(part)), before);
    const place = pane.scrollTop;
    // What changed its size meanwhile found the list moving. Who scrolled it meanwhile keeps that.
    Promise.all(glides.map(glide => glide.finished)).then(() => { if (pane.scrollTop === place) reveal(pane, card); }, () => {});
    for (const step of [...card.querySelectorAll('.mission-rail-step.is-done')].slice(done)) check(step);
    return [...glides,
      line.animate([{ width: `${width}px` }, {}], { ...GROW, delay: 120, fill: 'backwards' }),
      appear(card.querySelector('.mission-rail-progress + .mission-rail-n'), 200, 160, 4),
      ...lightUp(card.querySelector('.mission-rail-step.is-current'))];
  };
}

/**
 * What the change moved starts from where it was. The card itself always gets a movement: that tells
 * `reveal` to wait.
 * @param {Element} pane
 * @param {Element} card
 * @param {Element[]} parts
 * @param {Map<Element, DOMRect>} before
 */
function moveRoom(pane, card, parts, before) {
  const boxes = [card, ...parts].map(part => /** @type {const} */ ([part, before.get(part), part.getBoundingClientRect()]));
  const [, was, is] = boxes[0];
  // How far the list was scrolled to its place. If the mission was out of sight, it is simply there.
  const scrolled = was.top - is.top;
  const ways = boxes.map(([part, from, to]) => /** @type {const} */ ([part, from.top - to.top - scrolled]));
  if (Math.abs(scrolled) < pane.getBoundingClientRect().height) for (const chapter of pane.querySelectorAll('.mission-rail-chapter')) ways.push([chapter, scrolled]);
  // The card and the finished step give back the room they had. Padding and margin do not count for
  // the observers of the list, so nobody measures in every frame. What follows the card moves up with
  // its edge; inside the card everything has its own way, so there the margin takes the room back.
  const shrink = (part, room, inside) => {
    const { paddingBottom } = getComputedStyle(part);
    return part.animate([
      { paddingBottom: `calc(${paddingBottom} + ${Math.max(0, room)}px)`, marginBottom: `${inside ? -room : Math.min(0, room)}px` },
      { paddingBottom, marginBottom: '0px' }], GLIDE);
  };
  return [
    // Safari would scroll after what moves, to keep it where it is.
    pane.animate({ overflowAnchor: ['none', 'none'] }, GLIDE),
    shrink(card, was.height - is.height, false),
    ...boxes.slice(1).filter(([part, from, to]) => part.matches('.mission-rail-step') && from.height - to.height >= 1)
      .map(([part, from, to]) => shrink(part, from.height - to.height, true)),
    ...ways.filter(([, way]) => Math.abs(way) >= 1)
      .map(([part, way]) => part.animate([{ translate: `0 ${way}px` }, { translate: '0 0' }], GLIDE))
  ];
}

// The check draws itself. It ends by itself too, also when the next step is done meanwhile.
function check(step) {
  const mark = step.querySelector('.mission-rail-step-ck');
  mark.querySelector('path').animate([{ strokeDasharray: 14, strokeDashoffset: 14 }, { strokeDasharray: 14, strokeDashoffset: 0 }],
    { duration: 230, delay: 70, easing: 'ease-out', fill: 'backwards' });
  mark.animate([
    { scale: .7, boxShadow: '0 0 0 0 var(--green)' }, { offset: .45, scale: 1.28, boxShadow: '0 0 0 4px var(--green-bg)' },
    { scale: 1, boxShadow: '0 0 0 9px transparent' }
  ], { duration: 430, easing: 'ease-out' });
  step.animate([{ backgroundColor: 'var(--green-bg)' }, { offset: .4, backgroundColor: 'var(--green-bg)' }, { backgroundColor: 'transparent' }],
    { duration: 620, easing: 'ease-out' });
}

const lightUp = step => !step ? [] : [
  step.animate([{ backgroundColor: 'transparent', color: 'var(--text-3)' }, {}], { duration: 260, delay: 330, easing: 'ease-out', fill: 'backwards' }),
  step.querySelector('.mission-rail-step-ck').animate([
    { borderColor: 'var(--line-3)', boxShadow: '0 0 0 0 transparent' }, { offset: .5, boxShadow: '0 0 0 7px var(--coach-ring)' }, {}
  ], { duration: 420, delay: 400, easing: 'ease-out', fill: 'backwards' }),
  appear(step.querySelector('.mission-rail-show'), 180, 470, -4)
];

const appear = (part, duration, delay, y) => part.animate(
  [{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: 'none' }], { duration, delay, easing: 'ease-out', fill: 'backwards' });

const [, centred] = media('(min-width: 768px)');
const SLIDE = { to: { transform: 'translateY(100%)' }, duration: 250, easing: 'cubic-bezier(.4,0,.7,.6)' };

/** The phone sheet leaves through the lower edge it stands on. From 768 px on it is a window like the others. */
export function leaveSheet(dialog) {
  leaveDialog(dialog, centred() ? undefined : SLIDE);
}
