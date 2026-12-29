// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TopBar } from '../components/workbench/TopBar';

/** Every movement that started: what moves, how, and the clock of it in the hands of the test. */
let moves = [];
let reduced = false;
const PLACE = ['Basics', 'Panorama', 'Hash lab', 'Chain lab', 'Leaderboard'];

beforeEach(() => {
  moves = [];
  reduced = false;
  vi.stubGlobal('matchMedia', query => ({ matches: reduced && query.includes('reduce') }));
  Element.prototype.animate = function (frames, timing) {
    let end;
    const finished = new Promise(resolve => { end = resolve; });
    const move = { target: this, frames, timing, progress: 0, finished, cancel: vi.fn(), effect: { getComputedTiming: () => ({ progress: move.progress }) },
      finish: async () => { move.onfinish?.(); end(); await finished; } };
    moves.push(move);
    return move;
  };
  // Each tab is 100 px wide. What is hidden has no size.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
    const place = PLACE.indexOf(this.textContent);
    return new DOMRect(place * 100, 0, 100, 32);
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function () { return this.closest('[hidden]') ? 0 : 100; });
  // jsdom knows no pseudo-elements.
  const styleOf = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation(node => styleOf(node));
});
afterEach(() => {
  cleanup();
  delete Element.prototype.animate;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const Page = ({ view, children, ...props }) => <div className="app-shell">
  <TopBar view={view} {...props} />
  <main className="wb-main">{children ?? <div className="wb-view"><section data-testid={view}>{view}</section></div>}</main>
</div>;
/** The page as it stands once the later movements are there. */
async function open(props) {
  const page = render(<Page {...props} />);
  await vi.dynamicImportSettled();
  return { ...page, show: async next => { await act(async () => page.rerender(<Page {...props} {...next} />)); } };
}
const entering = () => moves.filter(move => move.frames[0]?.transform && !move.timing.pseudoElement)
  .map(({ target, frames }) => [target.dataset.testid, frames[0].transform]);
const line = () => moves.findLast(move => move.timing.pseudoElement === '::after');

describe('another view', () => {
  it.each([
    ['workbench', 'pool', 'translateX(20px)', 'translateX(-300px) scaleX(1)', 'Leaderboard'],
    ['chain-lab', 'basics', 'translateX(-20px)', 'translateX(300px) scaleX(1)', 'Basics']
  ])('comes in from the side of its tab: %s to %s', async (from, to, side, start, name) => {
    const { show } = await open({ view: from });
    expect(moves).toHaveLength(0);
    // Without a press: Back and links change the view too.
    await show({ view: to });
    expect(entering()).toEqual([[to, side]]);
    expect(line().target.textContent).toBe(name);
    expect(line().frames[0].transform).toBe(start);
    expect(line().timing.duration).toBe(300);
  });

  it('comes in without a line where the bar has no tabs', async () => {
    const { show } = await open({ view: 'hash-lab', compact: true });
    await show({ view: 'workbench' });
    expect(entering()).toEqual([['workbench', 'translateX(-20px)']]);
    expect(line()).toBeUndefined();
  });

  it.each([['basics', 'page-challenge'], ['workbench', 'start'], ['start', 'pool']])('stands at once without a side: %s to %s', async (from, to) => {
    const { show } = await open({ view: from });
    await show({ view: to });
    expect(moves).toHaveLength(0);
  });

  it('stands at once with reduced motion', async () => {
    const { show } = await open({ view: 'workbench' });
    reduced = true;
    await show({ view: 'pool' });
    expect(moves).toHaveLength(0);
  });

  it('moves the content and not its placeholder', async () => {
    const { show } = await open({ view: 'workbench' });
    // React keeps the old view hidden until the code of the new one is there.
    await show({ view: 'hash-lab', children: <><p data-loading>Loading</p><div className="wb-view" hidden><section>Old</section></div></> });
    expect(entering()).toEqual([]);
    await show({ view: 'hash-lab' });
    expect(entering()).toEqual([['hash-lab', 'translateX(20px)']]);
  });

  it('just appears when its code takes too long', async () => {
    const { show } = await open({ view: 'workbench' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await show({ view: 'hash-lab', children: <p data-loading>Loading</p> });
    vi.advanceTimersByTime(1500);
    await show({ view: 'hash-lab' });
    expect(screen.getByTestId('hash-lab')).toBeTruthy();
    expect(entering()).toEqual([]);
  });

  it('goes on from where the line is when the next press comes early', async () => {
    const { show } = await open({ view: 'workbench' });
    await show({ view: 'pool' });
    const first = [...moves];
    line().progress = .5;
    await show({ view: 'basics' });
    expect(first.every(move => move.cancel.mock.calls.length)).toBe(true);
    // Half way between 100 and 400 px, seen from the first tab.
    expect(line().frames[0].transform).toBe('translateX(250px) scaleX(1)');
  });

  it('stands still for the ring of the tour', async () => {
    const { show, container } = await open({ view: 'pool' });
    await show({ view: 'workbench' });
    expect(entering()).toHaveLength(1);
    await act(async () => {
      container.firstChild.append(Object.assign(document.createElement('div'), { className: 'workbench-tour-ring' }));
    });
    expect(moves.find(move => move.target.dataset.testid === 'workbench').cancel).toHaveBeenCalled();
  });
});

describe('the picture of the menu', () => {
  const more = () => screen.getByRole('button', { name: 'More' });
  const pictures = () => [...document.querySelectorAll('.top-bar-end > [aria-hidden="true"]')];
  const picture = () => pictures()[0] ?? null;
  const ways = {
    button: () => fireEvent.click(more()),
    Escape: () => fireEvent.keyDown(document.activeElement, { key: 'Escape' }),
    'a press beside it': () => fireEvent.pointerDown(document.body),
    'an entry': () => fireEvent.click(screen.getByRole('button', { name: 'Settings' })),
    'the focus': () => fireEvent.blur(document.activeElement, { relatedTarget: screen.getByRole('main') })
  };

  it.each(Object.entries(ways))('leaves after %s and is gone afterwards', async (_, close) => {
    await open({ view: 'workbench' });
    fireEvent.click(more());
    moves.length = 0;
    await act(async () => close());
    expect(more().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('group', { name: 'More' })).toBeNull();
    expect(picture().inert).toBe(true);
    // Nothing in the page takes it for an open menu.
    expect(document.querySelector('.top-bar-menu, #top-bar-menu')).toBeNull();
    expect(picture().contains(document.activeElement)).toBe(false);
    expect(moves.map(move => [move.target, move.timing.duration])).toEqual([[picture(), 125]]);
    await moves[0].finish();
    expect(picture()).toBeNull();
  });

  it('stays away when the entry opens another view', async () => {
    const { show } = await open({ view: 'workbench', compact: true, onNavigate: view => show({ view }) });
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    await act(async () => fireEvent.click(screen.getByRole('link', { name: 'Leaderboard' })));
    expect(entering()).toContainEqual(['pool', 'translateX(20px)']);
    expect(picture()).toBeNull();
  });

  it('makes room for the menu when it opens again', async () => {
    await open({ view: 'workbench' });
    fireEvent.click(more());
    await act(async () => ways.button());
    const first = picture();
    fireEvent.click(more());
    await act(async () => ways.button());
    expect(first.isConnected).toBe(false);
    expect(pictures()).toHaveLength(1);
  });

  it('is not made with reduced motion', async () => {
    await open({ view: 'workbench' });
    fireEvent.click(more());
    reduced = true;
    await act(async () => ways.button());
    expect(picture()).toBeNull();
  });
});
