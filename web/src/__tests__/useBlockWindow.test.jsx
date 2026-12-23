// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChainBand } from '../components/workbench/ChainBand';
import { ChainTimeline } from '../components/workbench/ChainTimeline';
import { buildBlockViews } from '../components/workbench/blockView';
import { blockSlots, NEWEST, windowAround } from '../components/workbench/useBlockWindow';

// A long chain keeps only the blocks around the view in the page: 1000 full tiles made every
// frame take 70 ms (2026-12-23). jsdom lays nothing out, so the tests give the boxes.
const numbers = slots => slots.filter(slot => typeof slot === 'number');
const covered = slots => slots.reduce((sum, slot) => sum + (typeof slot === 'number' ? 1 : slot.skip), 0);

describe('blockSlots', () => {
  it('keeps a short chain whole', () => {
    expect(blockSlots(NEWEST, { newestLast: true })).toEqual(Array.from({ length: NEWEST }, (_, i) => i));
    expect(blockSlots(0)).toEqual([]);
  });
  it('covers every position once, in order, with the newest end, the view and kept blocks', () => {
    for (const newestLast of [true, false]) {
      const slots = blockSlots(1000, { range: [480, 516], newestLast, keep: [3, 500, 700] });
      expect(covered(slots)).toBe(1000);
      const shown = numbers(slots);
      expect(shown).toEqual([...new Set(shown)].sort((a, b) => a - b));
      expect(shown).toEqual(expect.arrayContaining([3, 480, 500, 515, 700, newestLast ? 999 : 0, newestLast ? 976 : 23]));
      expect(shown.length).toBeLessThanOrEqual(36 + NEWEST + 2);
      let next = 0;
      for (const slot of slots) { expect(slot.at ?? slot).toBe(next); next += slot.skip ?? 1; }
    }
  });
  it('ignores a window and kept blocks of a longer chain after a reset', () => {
    expect(blockSlots(1, { range: [900, 936], newestLast: true, keep: [950] })).toEqual([0]);
  });
});

describe('windowAround', () => {
  it('reaches past the view on both sides, in steps that fill rows of two and three', () => {
    for (let first = 0; first < 60; first += .7) {
      const [from, to] = windowAround(first, first + 6);
      expect(from === 0 || from <= first - 8).toBe(true);
      expect(to).toBeGreaterThanOrEqual(first + 14);
      expect([from % 6, to % 6]).toEqual([0, 0]);
      expect(to - from).toBeLessThanOrEqual(48);
    }
    expect(windowAround(-40, -2)).toEqual([0, 12]);
  });
});

const T0 = Date.parse('2026-01-02T12:00:00Z') / 1000;
const hashOf = i => `00${String(i).padStart(4, '0')}`.padEnd(64, 'c');
const people = [{ name: 'Lars', scriptPubKey: 'pk-lars' }];
function longChain(count) {
  const blocks = Array.from({ length: count }, (_, i) => ({ hash: hashOf(i), previousHash: i ? hashOf(i - 1) : '0', difficulty: i ? 2 : 0, time: T0 + i * 2,
    nonce: i, transactions: i ? [{ isCoinbase: true, outputs: [{ value: 1, scriptPubKey: 'pk-lars' }] }] : [] }));
  return buildBlockViews({ blocks, participants: people, tamperedEdits: [], blockStatus: blocks.map((b, index) => ({ index, fees: 0, storedHash: b.hash, computedHash: b.hash,
    hashMatches: true, meetsTarget: true, linkIntact: true, signaturesValid: true, status: 'valid' })) });
}
const props = { views: longChain(1000), candidate: { index: 1000, txCount: 0, state: 'idle' } };
const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top });
// Where an element stands in its line: the blocks and spacers before it.
const before = el => { let sum = 0; for (let n = el.previousElementSibling; n; n = n.previousElementSibling) sum += Number(n.style.getPropertyValue('--skip')) || (n.dataset.index ? 1 : 0); return sum; };

let scrollY;
beforeEach(() => {
  scrollY = 0;
  vi.stubGlobal('ResizeObserver', class { constructor(report) { this.report = report; } observe() { this.report([]); } disconnect() {} });
  vi.stubGlobal('requestAnimationFrame', callback => { callback(); return 1; });
  vi.stubGlobal('innerHeight', 800);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
    if (this.matches('.chain-band-item')) return box(0, 0, 250, 259);
    if (this.matches('.chain-timeline-sum')) return box(0, 0, 300, 32);
    if (this.matches('.chain-timeline-row')) return box(0, 132 - scrollY, 300, 32);
    return box(0, 0, 0, 0);
  });
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function left() { return this.matches('.chain-band-item[data-index]') ? before(this) * 250 : 0; });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1500);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('a chain of 1000 blocks', () => {
  const tiles = () => [...document.querySelectorAll('.chain-band-row:not(.chain-band-strip) > .chain-band-item[data-index]')].map(item => Number(item.dataset.index));
  const scroller = () => document.querySelector('.chain-band-scroll');
  const scrollTo = left => { scroller().scrollLeft = left; fireEvent.scroll(scroller()); };

  it.each([false, true])('shows the newest blocks and brings older ones in while the row scrolls, compact=%s', compact => {
    render(<ChainBand {...props} compact={compact} />);
    expect(tiles().at(-1)).toBe(999);
    expect(tiles()).toHaveLength(NEWEST + 24); // jsdom starts at the left end, a browser at the right
    scrollTo(500 * 250);
    expect(tiles()).toEqual(expect.arrayContaining([492, 500, 506, 514, 999]));
    expect(tiles()).not.toContain(300);
    expect(tiles().length).toBeLessThanOrEqual(NEWEST + 48);
    // The spacers stand for exactly the blocks that are not in the page.
    const skipped = [...document.querySelectorAll('.chain-band-gap')].reduce((sum, gap) => sum + Number(gap.style.getPropertyValue('--skip')), 0);
    expect(skipped + tiles().length).toBe(1000);
    scrollTo(0);
    expect(tiles()[0]).toBe(0);
  });

  it('keeps the held block and the one with keyboard focus in the page', () => {
    render(<ChainBand {...props} selectedIndex={200} />);
    expect(tiles()).toContain(200);
    scrollTo(500 * 250);
    const focused = screen.getByRole('button', { name: /^Block 502,/ });
    act(() => focused.focus());
    scrollTo(900 * 250);
    expect(tiles()).toEqual(expect.arrayContaining([200, 502, 900]));
    expect(document.activeElement).toBe(focused);
    act(() => focused.blur());
    expect(tiles()).not.toContain(502);
  });

  it('shows the checks under the same blocks as the tiles', async () => {
    render(<ChainBand {...props} healthOpen onToggleHealth={() => {}} />);
    // A role query over this many tiles is slow on a busy machine: load the checks, then look once.
    await act(async () => { await import('../components/workbench/ChainChecks'); });
    const strip = document.querySelector('.chain-band-strip[role=list][aria-label="Checks per block"]');
    scrollTo(500 * 250);
    expect(strip.querySelectorAll('[role=listitem]')).toHaveLength(tiles().length + 1);
    expect(strip.querySelector('[aria-label^="Block 500:"]')).not.toBeNull();
  });

  it('keeps the rows around the view in the list, and an open one', () => {
    render(<ChainTimeline {...props} />);
    const rows = () => [...document.querySelectorAll('.chain-timeline-row[data-index]')].map(row => Number(row.dataset.index));
    expect(rows()[0]).toBe(999);
    expect(rows().length).toBeLessThanOrEqual(48);
    fireEvent.click(screen.getByRole('button', { name: /^Block 990,/ }));
    scrollY = 300 * 32;
    fireEvent.scroll(window);
    // 300 rows further down stands #699; the opened row and the newest blocks stay.
    expect(rows()).toEqual(expect.arrayContaining([999, 990, 699, 680]));
    expect(rows()).not.toContain(900);
    expect(rows().length).toBeLessThanOrEqual(NEWEST + 60);
  });
});
