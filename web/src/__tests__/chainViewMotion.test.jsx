// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { arrived } from './arrived';

// The chain moves with its checks, between row and list, and with an open row. jsdom lays nothing
// out and moves nothing, so these tests give the boxes and keep what would move.
vi.mock('../lib/sound', () => ({ unlockMiningAudio: vi.fn(async () => true), playMiningSuccessSound: vi.fn(), playRecordSound: vi.fn() }));
vi.mock('../components/workbench/LeaderboardTicker', () => ({ LeaderboardTicker: () => null }));
// The checks come when a test says so; the list needs them too.
const { part } = vi.hoisted(() => {
  let open = () => {};
  const gate = new Promise(resolve => { open = () => resolve(undefined); });
  return { part: { gate, open } };
});
vi.mock('../components/workbench/ChainChecks', async original => { await part.gate; return original(); });

const screenWidth = (narrow, reduced = false) => vi.stubGlobal('matchMedia', query => ({
  matches: query.includes('prefers-reduced-motion: reduce') ? reduced : narrow && query.includes('max-width: 1023.98px'), media: query,
  addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}
}));
const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top });
const band = () => document.querySelector('.wb-band');
const pill = () => band().querySelector('.chain-band-health-sum');
const row = () => fireEvent.click(screen.getByRole('button', { name: 'Show the blocks as a row' }));
const list = () => fireEvent.click(screen.getByRole('button', { name: 'Show the blocks as a list' }));
const listThere = () => screen.findByRole('button', { name: 'Show the blocks as a row' }, { timeout: 5000 });

/** @type {{ node: Element, frames: any, timing: any, onfinish?: () => void, cancel: () => void, cancelled: boolean }[]} */
let moved;
let shift;
const movesOf = selector => moved.filter(({ node }) => node.matches(selector));
/** A picture takes no focus, says nothing and has no name. jsdom does not write `inert` as an attribute. */
const isPicture = node => node.inert === true && node.getAttribute('aria-hidden') === 'true' && !node.id;
const finish = () => act(() => { for (const move of [...moved]) if (!move.cancelled) move.onfinish?.(); });

/** The page as it could look: a strip of checks takes 46 px, the list is taller than the row. */
function sizes() {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
    const item = this.closest('[data-index], .is-cand');
    const at = item?.matches('.is-cand') ? 1 : 0;
    if (this.matches('.chain-band')) return box(0, 100 - shift, 390, 300 + (this.querySelector('.chain-band-strip, .chain-band-scroll > [data-loading]') ? 46 : 0));
    if (this.matches('.chain-timeline')) return box(0, 100 - shift, 390, 500);
    if (this.matches('.block-assembly')) return this.closest('.chain-timeline') ? box(10, 200 - at * 32 - shift, 24, 24) : box(20 + at * 153, 180 - shift, 162, 162);
    if (this.matches('.chain-band-scroll, .chain-timeline-list')) return box(0, 150 - shift, 390, 240);
    return item || this.matches('.chain-band-chk') ? box(20 + at * 153, 180 - shift, 135, 30) : box(0, 0, 0, 0);
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function height() { return this.matches('.chain-timeline-det') ? 160 : 0; });
}

/** Without the checks the list cannot come, so whoever wants the list opens the gate first. */
async function start({ narrow = true, reduced = false } = {}) {
  screenWidth(narrow, reduced);
  render(<App />);
  // The part with the movements and the housings come after the first picture.
  await act(async () => { await import('../components/workbench/moves'); await vi.dynamicImportSettled(); });
  moved.length = 0;
}

beforeEach(() => {
  moved = [];
  shift = 0;
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  Element.prototype.animate = /** @type {any} */ (function animate(frames, timing) {
    const move = { node: this, frames, timing, cancelled: false, cancel() { move.cancelled = true; } };
    moved.push(move);
    return move;
  });
  localStorage.clear();
  localStorage.setItem('proofofwork-panorama-intro', 'hide');
  history.replaceState(null, '', '/');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete Element.prototype.animate;
});

describe('the checks under the chain', () => {
  it('take the page along at once and report when they are there', async () => {
    sizes();
    await start({ narrow: false });
    fireEvent.click(pill());
    expect(pill().getAttribute('aria-expanded')).toBe('true');
    // Still loading: their room opens, and nothing reports.
    expect(band().querySelector('.chain-band-strip')).toBeNull();
    const [edge] = movesOf('.chain-band-inner');
    expect(edge.frames.marginBottom).toEqual(['-46px', '0px']);
    expect(edge.timing).toMatchObject({ duration: 285, easing: 'cubic-bezier(.22,.76,.22,1)' });
    expect(movesOf('.chain-band-chk')).toEqual([]);

    part.open();
    await arrived(() => band().querySelector('.chain-band-strip'));
    expect(movesOf('.chain-band-chk').map(({ timing }) => timing.delay)).toEqual([40, 102]);
    expect(movesOf('.chain-band-inner'), 'the page moves once').toHaveLength(1);
    finish();
    expect(edge.cancelled).toBe(true);
  });

  it('leave under the edge, and open again without a second entry', async () => {
    part.open();
    sizes();
    await start({ narrow: false });
    fireEvent.click(pill());
    await arrived(() => band().querySelector('.chain-band-strip'));
    finish();
    moved.length = 0;

    fireEvent.click(pill());
    expect(pill().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('list', { name: 'Checks per block' })).toBeNull();
    const picture = band().querySelector('.chain-band-strip');
    expect(isPicture(picture)).toBe(true);
    expect(movesOf('.chain-band-inner')[0].frames.marginBottom).toEqual(['0px', '-46px']);

    moved.length = 0;
    fireEvent.click(pill());
    expect(picture.isConnected).toBe(false);
    expect(band().querySelectorAll('.chain-band-strip')).toHaveLength(1);
    expect(movesOf('.chain-band-chk')).toEqual([]);

    // Another press, and this time the movement ends.
    fireEvent.click(pill());
    finish();
    expect(band().querySelector('.chain-band-strip')).toBeNull();
    expect([...band().querySelectorAll('*')].filter(isPicture)).toEqual([]);
  });

  it('stay still without boxes and with reduced motion', async () => {
    part.open();
    await start({ narrow: false });
    for (const open of ['true', 'false']) {
      fireEvent.click(pill());
      expect(pill().getAttribute('aria-expanded')).toBe(open);
    }
    expect(moved).toEqual([]);
    cleanup();
    sizes();
    await start({ narrow: false, reduced: true });
    fireEvent.click(pill());
    await arrived(() => band().querySelector('.chain-band-strip'));
    fireEvent.click(pill());
    expect(band().querySelector('.chain-band-strip')).toBeNull();
    expect(moved).toEqual([]);
  });
});

describe('row and list', () => {
  it('measures right before the change and lets each block go to its new place', async () => {
    part.open();
    sizes();
    await start();
    list();
    // The page scrolls on while the list loads.
    shift = 30;
    await listThere();
    const model = index => movesOf('.block-assembly').find(({ node }) => node.closest('.chain-timeline-row').matches(index));
    // From the middle of a tile at (20, 150) with 162 px to a mark at (10, 170) with 24 px.
    expect(model('[data-index="0"]').frames.transform).toEqual([`translate(79px, 49px) scale(${162 / 24})`, 'none']);
    expect(model('[data-index="0"]').timing).toMatchObject({ duration: 380, delay: 22 });
    expect(model('.is-cand').timing).toMatchObject({ duration: 380, delay: 0 });
    expect(band().querySelector('.is-list, .chain-timeline')).not.toBeNull();

    finish();
    moved.length = 0;
    row();
    expect(movesOf('.chain-band .block-assembly')).toHaveLength(2);
    // Back again before they arrived.
    list();
    finish();
    expect(band().querySelectorAll('.block-assembly')).toHaveLength(2);
    expect([...band().querySelectorAll('*')].filter(isPicture)).toEqual([]);
  });

  it('moves no block that is out of view', async () => {
    part.open();
    sizes();
    await start();
    shift = 5000;
    list();
    await listThere();
    expect(movesOf('.wb-band *').filter(({ node }) => !node.matches('.chain-timeline-n'))).toEqual([]);
  });
});

describe('an open row of the list', () => {
  it('unfolds in place, and its picture is gone when it has folded', async () => {
    part.open();
    sizes();
    localStorage.setItem('proofofwork-chain-view', 'list');
    localStorage.setItem('proofofwork-step-by-step', '1');
    await start();
    await listThere();
    moved.length = 0;
    const line = screen.getByRole('button', { name: /^Block 0, Genesis/ });
    fireEvent.click(line);
    expect(movesOf('.chain-timeline-det')[0].timing.duration).toBe(260);

    fireEvent.click(line);
    expect(line.getAttribute('aria-expanded')).toBe('false');
    await act(async () => {});
    const picture = band().querySelector('.chain-timeline-det');
    expect(isPicture(picture)).toBe(true);
    expect(movesOf('.chain-timeline-det').at(-1).timing.duration).toBe(220);
    finish();
    expect(band().querySelector('.chain-timeline-det')).toBeNull();
  });
});
