// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMoves } from '../components/workbench/lateMotion';
import { MissionRail } from '../components/workbench/MissionRail';
import { leaveDialog } from '../components/workbench/moves/dialog';
import { initialProgress } from '../lib/missions';
import './fixtures/patience';

vi.mock('../components/workbench/moves/dialog', () => ({ leaveDialog: vi.fn() }));

/** @type {{ on: Element, frames: any, timing: any, cancel: ReturnType<typeof vi.fn>, finish: () => void }[]} */
let moves;
let query;
let paneHeight;
let barWidth;

// jsdom has no layout. This one puts the parts of the open mission below each other.
const heightOf = part => part.matches('.mission-question') ? 150 : part.matches('.mission-rail-step') ? part.querySelector('button') ? 78 : 40 : 20;
function boxOf(node) {
  const box = (top, height, width = 160) => ({ top, height, width, bottom: top + height, left: 0, right: width });
  if (node.matches('.mission-rail-scroll')) return box(0, paneHeight);
  if (node.matches('.mission-rail-bar-prog')) return box(0, 4, barWidth);
  if (node.matches('i')) return box(0, 4, boxOf(node.parentElement).width * parseFloat(node.style.width) / 100);
  if (node.matches('.mission-rail-chapter')) return box(-node.parentElement.scrollTop, 20);
  const card = node.closest('.mission-rail-mission.is-active');
  if (!card) return box(0, 20);
  const parts = [...card.querySelector('.mission-rail-body').children].flatMap(part => part.matches('ol') ? [...part.children] : [part]);
  const start = 30 - card.closest('.mission-rail-scroll').scrollTop;
  const at = parts.indexOf(node);
  const until = parts.slice(0, at < 0 ? undefined : at).reduce((sum, part) => sum + heightOf(part), 0);
  return at < 0 ? box(start, until) : box(start + until, heightOf(node));
}

beforeAll(async () => {
  loadMoves();
  await vi.dynamicImportSettled();
});
beforeEach(() => {
  moves = [];
  query = '';
  paneHeight = 700;
  barWidth = 44;
  vi.mocked(leaveDialog).mockClear();
  vi.stubGlobal('matchMedia', text => ({ matches: query === text, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () { return boxOf(this); });
  Element.prototype.animate = function (frames, timing) {
    let finish, fail;
    const finished = new Promise((resolve, reject) => { finish = resolve; fail = reject; });
    finished.catch(() => {});
    const move = { on: this, frames, timing, finished, finish, cancel: vi.fn(() => { move.over = true; fail(new Error('cancelled')); }) };
    moves.push(move);
    return move;
  };
  Element.prototype.getAnimations = function () { return moves.filter(move => move.on === this && !move.over); };
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
});
afterEach(() => {
  cleanup();
  delete Element.prototype.animate;
  delete Element.prototype.getAnimations;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const at = (step, extra = {}) => ({ ...initialProgress(), step, ...extra });
// One step into the third mission: more steps done than before, but not of the same mission.
const another = at(1, { completed: ['copy-problem', 'see-a-fingerprint'] });
const rail = (progress, props = {}) => <MissionRail progress={progress} report={() => {}} onToggle={() => {}} onShowMe={() => {}} {...props} />;
const $ = selector => document.querySelector(selector);
const on = selector => moves.filter(move => move.on.matches(selector));
const question = /Alice pay Bob and Carol/;

/** The rail with the question above the steps, which comes later than the rail. */
async function open(props) {
  const view = render(rail(at(0), props));
  await screen.findAllByText(question);
  return view;
}

describe('a finished step', () => {
  it('draws its check, then grows the bar, then lights up the next step', async () => {
    const { rerender } = await open();
    expect(moves).toEqual([]);
    rerender(rail(at(1)));

    // Everything is final before anything has moved.
    const bar = screen.getByRole('progressbar', { name: '1 of 3 steps' });
    expect(bar.getAttribute('aria-valuenow')).toBe('1');
    expect(bar.querySelector('i').style.width).toMatch(/^33\.3/);
    const [done, current] = document.querySelectorAll('.mission-rail-step');
    expect(current.getAttribute('aria-current')).toBe('step');
    expect(current.querySelector('.mission-rail-show')).not.toBeNull();

    const times = selector => on(selector).map(({ timing: { delay = 0, duration } }) => [delay, duration]);
    expect(times('path')).toEqual([[70, 230]]);
    expect(done.contains(on('path')[0].on)).toBe(true);
    expect(times('.is-done .mission-rail-step-ck')).toEqual([[0, 430]]);
    expect(times('.mission-rail-step.is-done')).toContainEqual([0, 620]);
    expect(times('.mission-rail-progress i')).toEqual([[120, 420]]);
    expect(on('.mission-rail-progress i')[0].frames[0]).toEqual({ width: '0px' });
    expect(times('.mission-rail-progress + .mission-rail-n')).toContainEqual([160, 200]);
    expect(times('.mission-rail-step.is-current')).toContainEqual([330, 260]);
    expect(times('.mission-rail-show')).toEqual([[470, 180]]);
    expect(document.querySelectorAll('.mission-rail [style]')).toHaveLength(1); // The width of the bar.
  });

  it('starts everything from the place where the visitor saw it', async () => {
    const { rerender } = await open();
    rerender(rail(at(1)));
    const way = selector => on(selector).filter(move => move.frames[0].translate).map(move => move.frames[0].translate);
    // The question (150) is gone; the next step also passes the button (38) of the finished one.
    expect(way('.mission-rail-progress')).toEqual(['0 150px']);
    expect(way('.mission-rail-step')).toEqual(['0 150px', '0 188px', '0 150px']);
    expect(way('.mission-rail-hint')).toEqual(['0 150px']);
    expect(way('.mission-rail-chapter')).toEqual([]);
    expect(on('.mission-rail-mission.is-active')[0].frames[0].paddingBottom).toContain('150px');
    expect(on('.mission-rail-mission.is-active')[0].timing).toMatchObject({ duration: 300 });
  });

  it('starts from the old place of a list that is scrolled to the new step', async () => {
    const { rerender } = await open();
    $('.mission-rail-scroll').scrollTop = 45;
    rerender(rail(at(1)));
    expect($('.mission-rail-scroll').scrollTop).toBe(0);
    const chapters = on('.mission-rail-chapter');
    expect(chapters).toHaveLength(document.querySelectorAll('.mission-rail-chapter').length);
    expect(new Set(chapters.map(move => move.frames[0].translate))).toEqual(new Set(['0 -45px']));
  });

  it('does not scroll a list that still moves, and looks again once it stands', async () => {
    /** @type {Map<number, FrameRequestCallback>} */
    const frames = new Map();
    let notify, id = 0;
    vi.stubGlobal('ResizeObserver', class { constructor(callback) { notify = callback; } observe() {} disconnect() {} });
    vi.stubGlobal('requestAnimationFrame', callback => { frames.set(++id, callback); return id; });
    vi.stubGlobal('cancelAnimationFrame', key => frames.delete(key));
    const { rerender } = await open();
    rerender(rail(at(1)));
    const pane = $('.mission-rail-scroll');
    const scroll = vi.spyOn(pane, 'scrollTop', 'set');
    notify();
    frames.get(id)(0);
    expect(scroll).not.toHaveBeenCalled();
    for (const move of moves) { move.over = true; move.finish(); }
    await act(async () => {});
    expect(scroll).toHaveBeenCalledOnce();
  });

  it('goes on sensibly when the next step is done meanwhile', async () => {
    const { rerender } = await open();
    rerender(rail(at(1)));
    const first = [...moves];
    const [checked] = on('path');
    rerender(rail(at(2)));
    expect(first.filter(move => move.timing.duration === 300 || move.on.matches('.mission-rail-progress i')).every(move => move.over)).toBe(true);
    expect(checked.cancel).not.toHaveBeenCalled();
    const second = moves.slice(first.length);
    expect(second.filter(move => move.on.matches('path')).map(move => move.on.closest('li'))).toEqual([document.querySelectorAll('.mission-rail-step')[1]]);
    expect(screen.getByRole('progressbar', { name: '2 of 3 steps' })).toBeTruthy();
  });

  it('stays calm when the mission ends: the idea is applied, or the next mission opens', async () => {
    const { rerender } = render(rail(at(2)));
    rerender(rail(at(0, { review: 'copy-problem' })));
    await screen.findByText('Apply the idea');
    rerender(rail(at(0, { completed: ['copy-problem'], recap: 'copy-problem' })));
    rerender(rail(another));
    expect(screen.getByText('Mission 3 · in progress')).toBeTruthy();
    expect(moves).toEqual([]);
  });

  it('is the only thing that moves the rail', async () => {
    const { rerender, unmount } = render(rail(at(1)));
    rerender(rail(at(1), { tone: 'plain' }));
    rerender(rail(at(0)));                         // The lab was reset.
    rerender(rail(at(0), { collapsed: true }));
    rerender(rail(at(1), { collapsed: true }));    // Done while the rail is closed.
    rerender(rail(at(1)));
    unmount();
    render(rail(at(2)));                           // A reload.
    expect(moves).toEqual([]);
  });

  it('does not move with reduced motion, or in a rail that is not visible', async () => {
    query = '(prefers-reduced-motion: reduce)';
    const { rerender } = render(rail(at(0)));
    rerender(rail(at(1)));
    query = '';
    paneHeight = 0;
    rerender(rail(at(2)));
    expect(moves).toEqual([]);
    expect(screen.getByRole('progressbar', { name: '2 of 3 steps' })).toBeTruthy();
  });
});

describe('the slim bar', () => {
  const bar = (progress, props) => rail(progress, { variant: 'bar', ...props });

  it('grows its progress and lets the number of the mission pulse once', () => {
    const { rerender } = render(bar(at(1)));
    expect(moves).toEqual([]);
    rerender(bar(at(2)));
    expect(moves.map(move => [move.on.className || move.on.tagName, move.timing.duration])).toEqual([['I', 420], ['mission-rail-bar-n', 320]]);
    expect(parseFloat(moves[0].frames[0].width)).toBeCloseTo(44 / 3, 1);
    expect($('.mission-rail-bar-prog i').style.width).toMatch(/^66\.6/);
    expect(screen.getByRole('button', { name: /2 of 3 steps/ })).toBeTruthy();
  });

  it('does not move where it has no room, in free play, or for another mission', () => {
    barWidth = 0;
    const { rerender } = render(bar(at(0)));
    rerender(bar(at(1)));
    barWidth = 44;
    rerender(bar(at(1), { collapsed: true }));
    rerender(bar(at(2), { collapsed: true }));
    rerender(bar(at(0)));
    rerender(bar(another));
    expect(moves).toEqual([]);
  });
});

describe('the missions sheet', () => {
  const sheet = () => {
    const { rerender } = render(rail(at(0), { variant: 'bar' }));
    fireEvent.click(screen.getByRole('button', { name: /^Mission 1/ }));
    let open;
    vi.mocked(leaveDialog).mockImplementation(dialog => { open = dialog.open; });
    return { rerender, dialog: screen.getByRole('dialog'), wasOpen: () => open };
  };
  const slide = { to: { transform: 'translateY(100%)' }, duration: 250, easing: 'cubic-bezier(.4,0,.7,.6)' };

  it.each([
    ['its button', () => fireEvent.click(screen.getByRole('button', { name: 'Close missions' }))],
    ['Escape', () => fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))],
    ['a click beside it', () => fireEvent.click(screen.getByRole('dialog'))],
    ['Show me', () => fireEvent.click(screen.getByRole('button', { name: 'Show me' }))]
  ])('slides out below on a phone, after %s', (_name, leave) => {
    const { dialog, wasOpen } = sheet();
    leave();
    expect(vi.mocked(leaveDialog).mock.calls).toEqual([[dialog, slide]]);
    expect(wasOpen()).toBe(true); // The picture is taken before the window closes.
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Mission 1/ }));
  });

  it('leaves like every window where it is centred', () => {
    query = '(min-width: 768px)';
    const { dialog } = sheet();
    fireEvent.click(screen.getByRole('button', { name: 'Close missions' }));
    expect(vi.mocked(leaveDialog).mock.calls).toEqual([[dialog, undefined]]);
  });
});
