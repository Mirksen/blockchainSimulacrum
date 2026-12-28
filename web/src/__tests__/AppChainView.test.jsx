// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';

// Below 1024 px the chain shows as the compact band's row or as the vertical list;
// one button switches, and the browser remembers the choice (web/DESIGN.md, "Screen sizes").
vi.mock('../lib/sound', () => ({ unlockMiningAudio: vi.fn(async () => true), playMiningSuccessSound: vi.fn(), playRecordSound: vi.fn() }));
vi.mock('../components/workbench/LeaderboardTicker', () => ({ LeaderboardTicker: () => null }));

const KEY = 'proofofwork-chain-view';
const screenWidth = (narrow, reduced = false) => vi.stubGlobal('matchMedia', query => ({
  matches: query.includes('prefers-reduced-motion: reduce') ? reduced : narrow && query.includes('max-width: 1023.98px'), media: query,
  addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}
}));
const band = () => document.querySelector('.wb-band');

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  localStorage.clear();
  localStorage.setItem('proofofwork-panorama-intro', 'hide');
  history.replaceState(null, '', '/');
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('chain view switch', () => {
  it('switches a phone between the sideways row and the vertical list, and remembers the list', async () => {
    screenWidth(true);
    render(<App />);
    expect(band().querySelector('.chain-band.is-compact')).not.toBeNull();
    expect(band().className).not.toContain('is-list');

    fireEvent.click(screen.getByRole('button', { name: 'Show the blocks as a list' }));
    await screen.findByRole('button', { name: 'Show the blocks as a row' }, { timeout: 5000 });
    expect(band().querySelector('.chain-timeline')).not.toBeNull();
    expect(band().querySelector('.chain-band')).toBeNull();
    expect(band().className).toContain('is-list');
    expect(screen.getByRole('button', { name: /^Block 0, Genesis/ })).toBeTruthy();
    expect(localStorage.getItem(KEY)).toBe('list');

    cleanup();
    render(<App />);
    expect(band().querySelector('.chain-timeline')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Show the blocks as a row' }));
    expect(band().querySelector('.chain-band.is-compact')).not.toBeNull();
    expect(localStorage.getItem(KEY)).toBe('row');
  });

  it('hands the focus from switch to switch without scrolling', async () => {
    screenWidth(true);
    render(<App />);
    const list = () => screen.findByRole('button', { name: 'Show the blocks as a row' }, { timeout: 5000 });
    const row = () => screen.getByRole('button', { name: 'Show the blocks as a list' });
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    try {
      fireEvent.click(row());
      expect(document.activeElement).toBe(await list());
      fireEvent.click(await list());
      expect(document.activeElement).toBe(row());
      expect(focus.mock.calls.every(([options]) => options?.preventScroll), 'nothing scrolls').toBe(true);
    } finally { focus.mockRestore(); }
  });

  it('leaves the focus alone when a new window size brings the switch', async () => {
    const sizes = new Set();
    let narrow = true;
    vi.stubGlobal('matchMedia', query => ({
      get matches() { return narrow && query.includes('max-width: 1023.98px'); }, media: query,
      addEventListener: (_, listener) => sizes.add(listener), removeEventListener: (_, listener) => sizes.delete(listener), addListener: () => {}, removeListener: () => {}
    }));
    const resize = to => act(() => { narrow = to; [...sizes].forEach(listener => listener({ matches: to })); });
    localStorage.setItem(KEY, 'list');
    render(<App />);
    const list = await screen.findByRole('button', { name: 'Show the blocks as a row' }, { timeout: 5000 });
    act(() => list.focus());
    resize(false);
    expect(list.isConnected).toBe(false);
    act(() => { /** @type {HTMLElement | null} */ (document.activeElement)?.blur(); });
    resize(true);
    const next = await screen.findByRole('button', { name: 'Show the blocks as a row' }, { timeout: 5000 });
    expect(document.activeElement).not.toBe(next);
  });

  it('marks only the shared block number once per switch, respecting reduced motion', async () => {
    screenWidth(true);
    const animate = vi.fn();
    HTMLElement.prototype.animate = animate;
    try {
      render(<App />);
      expect(animate).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Show the blocks as a list' }));
      const row = await screen.findByRole('button', { name: 'Show the blocks as a row' }, { timeout: 5000 });
      expect(animate).toHaveBeenCalledTimes(1);
      expect(animate.mock.contexts[0]).toBe(band().querySelector('[data-index="0"] .chain-timeline-n'));
      fireEvent.click(row);
      expect(animate).toHaveBeenCalledTimes(2);
      expect(animate.mock.contexts[1]).toBe(band().querySelector('[data-index="0"] .chain-band-mini-num'));
      screenWidth(true, true);
      fireEvent.click(screen.getByRole('button', { name: 'Show the blocks as a list' }));
      expect(band().querySelector('.chain-timeline')).not.toBeNull();
      expect(animate).toHaveBeenCalledTimes(2);
    } finally {
      delete HTMLElement.prototype.animate;
    }
  });

  it('keeps the full band without a switch on wide screens, even with the list remembered', () => {
    localStorage.setItem(KEY, 'list');
    screenWidth(false);
    render(<App />);
    expect(band().querySelector('.chain-band:not(.is-compact)')).not.toBeNull();
    expect(band().querySelector('.chain-timeline')).toBeNull();
    expect(screen.queryByRole('button', { name: /Show the blocks as a/ })).toBeNull();
  });
});
