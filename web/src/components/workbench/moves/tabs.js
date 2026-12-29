import { travel } from '../motion';
import { enterFrom } from './enter';
import { dropMenu } from './menu';

/** How far the line stays inside its tab: `.top-bar-tabs a.is-current::after` in TopBar.css. */
const INSET = 12;
/** What comes later than this does not answer the press any more: it just appears. */
const PATIENCE = 1500;
const VIEW = '.wb-view > *, .wb-band, .wb-grid';

/** Where a line that was stopped on its way stood. @type {{ left: number, width: number } | undefined} */
let stopped;

function lineOf(link) {
  const { left, width } = link.getBoundingClientRect();
  return { left: left + INSET, width: width - 2 * INSET };
}

/** The line under the tabs travels from the old one, or from where it is right now, to the new one. */
function slideLine(link, a) {
  const b = lineOf(link);
  // Safari moves the text of a tab when a line that is not there is animated.
  if (b.width <= 0 || getComputedStyle(link, '::after').content === 'none') return () => {};
  const line = link.animate([
    { transform: `translateX(${a.left - b.left + (a.width - b.width) / 2}px) scaleX(${a.width / b.width})` }, { transform: 'none' }
  ], { duration: 300, easing: travel, pseudoElement: '::after' });
  const light = link.animate([{ backgroundColor: 'transparent', color: 'var(--text-2)' }, {}], { duration: 220, easing: 'ease-out' });
  return () => {
    const { progress } = line.effect.getComputedTiming();
    if (progress !== null) stopped = { left: a.left + (b.left - a.left) * progress, width: a.width + (b.width - a.width) * progress };
    line.cancel();
    light.cancel();
  };
}

/** The new view comes in once its content is there: its code can still be on the way. */
function enterView(shell, side) {
  const main = shell.querySelector('.wb-main');
  /** @type {Animation[]} */
  let effects = [];
  let over = false;
  const rest = () => {
    observer.disconnect();
    clearTimeout(timer);
  };
  const stop = () => {
    over = true;
    rest();
    for (const effect of effects) effect.cancel();
  };
  const look = () => {
    // The tour lays its ring where it finds a card, so the cards stand still for it.
    if (shell.querySelector('.workbench-tour-ring')) return stop();
    // The old view waits hidden beside the placeholder of the new one.
    const parts = over || effects.length ? [] : [...main.querySelectorAll(VIEW)].filter(part => part.offsetHeight);
    if (!parts.length) return;
    // What comes from the right would make the page wider than the window.
    const edge = main.animate({ overflowX: ['clip', 'clip'] }, 250);
    edge.onfinish = rest;
    effects = [edge, ...enterFrom(parts, side)];
  };
  const observer = new MutationObserver(look);
  const timer = setTimeout(rest, PATIENCE);
  for (const node of [shell, main]) observer.observe(node, { childList: true });
  // Once the view itself has measured where its parts are.
  queueMicrotask(look);
  return stop;
}

/**
 * The page shows another view. Line and content move toward the new tab.
 * @param {Element} bar
 * @param {number} from  place of the old tab, -1 for a view without one
 * @param {number} to
 */
export function changeView(bar, from, to) {
  const start = stopped;
  stopped = undefined;
  dropMenu();
  if (from === to || from < 0 || to < 0 || document.hidden) return;
  const tabs = bar.querySelectorAll('.top-bar-tabs a');
  const stops = [enterView(bar.parentElement, Math.sign(to - from))];
  if (tabs.length) stops.push(slideLine(tabs[to], start ?? lineOf(tabs[from])));
  return () => { for (const stop of stops) stop(); };
}
