/* @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import './fixtures/patience';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PoolPanel } from '../components/PoolPanel';
import { loadMoves } from '../components/workbench/lateMotion';
import { getLeaderboard } from '../lib/poolApi';

vi.mock('../lib/poolApi', async importOriginal => ({ ...(await importOriginal()),
  getLeaderboard: vi.fn(), getRounds: vi.fn().mockResolvedValue([]) }));

const ROW = 50;
const PROOF = 100;
const round = { height: 900001, hash: '1'.padStart(64, '0') };
// The hash follows the letter, so a test can give a name a better one.
const rowOf = (name, letter = 'a', zeros = 5) => ({ name, round, header: '00'.repeat(80), coinbase: '00', branch: [],
  bestHash: '0'.repeat(zeros) + letter.repeat(64 - zeros), bestZeros: zeros, difficulty: 16 ** zeros, proofs: 1, foundAt: 1_800_000_000_000 });
const names = count => Array.from({ length: count }, (_, i) => `miner-${i + 1}`);

const moves = [];
let reduced;
/** Every row of a table stands under the one before it; a movement does not change a place here. */
function boxOf(node) {
  const row = node.closest?.('tbody tr');
  if (!row) return { top: 0, bottom: node.matches?.('tbody') ? [...node.rows].reduce((sum, tr) => sum + heightOf(tr), 0) : 0 };
  const above = [...row.parentElement.rows].slice(0, row.sectionRowIndex).reduce((sum, tr) => sum + heightOf(tr), 0);
  return { top: above, bottom: above + heightOf(row) };
}
const heightOf = row => row.matches('.pool-panel-entry') ? ROW : PROOF;

beforeAll(async () => {
  loadMoves();
  await import('../components/workbench/moves');
});
beforeEach(() => {
  reduced = false;
  vi.stubGlobal('matchMedia', query => ({ matches: reduced && query.includes('reduce') }));
  Element.prototype.animate = function (frames, timing) {
    const move = { target: this, frames, ...timing, cancel: vi.fn(() => move.oncancel?.()) };
    moves.push(move);
    return move;
  };
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
    const { top, bottom } = boxOf(this);
    return new DOMRect(0, top, 100, bottom - top);
  });
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(ROW);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(PROOF);
});
afterEach(() => {
  cleanup();
  delete Element.prototype.animate;
  delete Range.prototype.getBoundingClientRect;
  moves.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const TABLES = ['Results · Last 144 Bitcoin blocks', 'Results · All time'];
const table = (i = 1) => screen.getByRole('region', { name: TABLES[i] });
const entries = (i = 1) => [...table(i).querySelectorAll('.pool-panel-entry')];
const entry = (name, i = 1) => within(table(i)).getByRole('button', { name: `Verify the proof of ${name}` }).closest('tr');
const order = (i = 1) => entries(i).map(row => row.querySelector('.pool-panel-cell-name').textContent);
const rankOf = row => row.querySelector('.pool-panel-cell-rank').firstChild.data;
const answer = rows => vi.mocked(getLeaderboard).mockResolvedValue({ recent: { from: 899858, to: 900001, rows }, allTime: rows });

let view;
let asked = 0;
const panel = key => <PoolPanel name="me" onNameChange={() => {}} refreshKey={key} />;
async function show(rows) {
  answer(rows);
  view = render(panel(asked));
  await screen.findByRole('region', { name: TABLES[1] });
  moves.length = 0;
}
async function refresh(rows) {
  answer(rows);
  moves.length = 0;
  await act(async () => { view.rerender(panel(++asked)); });
}

// Names instead of elements, so a failure prints a line and not the page.
const who = ({ target }) => target.matches('.pool-panel-entry') ? target.querySelector('.pool-panel-cell-name').textContent : target.className;
const inTable = i => ({ target }) => table(i).contains(target);
const plain = move => ({ who: who(move), from: move.frames[0].transform, duration: move.duration, delay: move.delay });
const slides = () => moves.filter(({ target, frames }) => target.matches('tr') && frames[0].transform);
const highlights = () => moves.filter(({ frames }) => JSON.stringify(frames).includes('var(--bitcoin)'));
const others = names(4).map(name => rowOf(name));

describe('Leaderboard rows', () => {
  it('lets the own row climb from its old place in both tables, in the row it already has', async () => {
    await show([...others, rowOf('me', 'e')]);
    const rows = [0, 1].map(i => entry('me', i));
    const better = rowOf('me', 'b', 6);
    await refresh([others[0], better, ...others.slice(1)]);
    for (const i of [0, 1]) {
      const row = entry('me', i);
      expect(row === rows[i]).toBe(true);
      // The page is final at once.
      expect(rankOf(row)).toBe('2');
      expect(row.querySelector('code').title).toBe(better.bestHash);
      const [climb, ...rest] = slides().filter(inTable(i)).map(plain);
      expect(climb).toEqual({ who: 'me', from: `translateY(${3 * ROW}px)`, duration: 520 + 3 * 90, delay: 120 });
      expect(rest.map(({ who, from, duration }) => [who, from, duration])).toEqual(names(4).slice(1).map(name => [name, `translateY(${-ROW}px)`, 300]));
      // The row that is reached first gives way first.
      expect(rest.map(({ delay }) => delay)).toEqual(rest.map(({ delay }) => delay).sort((a, b) => b - a));
      expect(highlights().filter(inTable(i)).map(who)).toEqual(['me']);
      // Until the last row rests the page does not scroll after one of them.
      const hold = moves.find(({ target }) => target === table(i));
      expect(hold.frames[0].overflowAnchor).toBe('none');
      expect(hold.duration).toBeGreaterThanOrEqual(Math.max(...slides().map(({ delay, duration }) => delay + duration)));
      const reel = row.querySelector('.pool-panel-cell-rank [aria-hidden] > span');
      expect([...reel.children].map(step => step.textContent)).toEqual(['5', '4', '3', '2']);
    }
    for (const move of moves) move.onfinish?.();
    expect(document.querySelectorAll('.pool-panel-cell-rank > *')).toHaveLength(0);
  });

  it('starts below the last visible row when the own row was not in the page, for 1050 ms at most', async () => {
    const many = names(12).map(name => rowOf(name));
    await show(many);
    expect(entries()).toHaveLength(10);
    await refresh([many[0], rowOf('me', 'b', 6), ...many.slice(1)]);
    expect(plain(slides().filter(inTable(1))[0])).toEqual({ who: 'me', from: `translateY(${9 * ROW}px)`, duration: 1050, delay: 120 });
    expect(highlights()).toHaveLength(2);
  });

  it('moves nothing while the order stays, also with a better hash', async () => {
    const rows = [others[0], rowOf('me', 'e'), ...others.slice(1)];
    await show(rows);
    await refresh(rows);
    expect(moves.map(who)).toEqual([]);
    await refresh([others[0], rowOf('me', 'b'), ...others.slice(1)]);
    expect(moves.map(who)).toEqual([]);
    expect(entry('me').querySelector('code').title).toContain('b');
    expect(document.querySelector('.pool-panel-boards').style.cssText).toBe('');
  });

  it('moves only two others that change places, without a highlight', async () => {
    await show([rowOf('me'), ...others]);
    const [first, second, third, fourth] = others;
    await refresh([rowOf('me'), first, third, second, fourth]);
    expect(order()).toEqual(['me', 'miner-1', 'miner-3', 'miner-2', 'miner-4']);
    expect(slides().filter(inTable(1)).map(plain)).toEqual([
      { who: 'miner-3', from: `translateY(${ROW}px)`, duration: 420 }, { who: 'miner-2', from: `translateY(${-ROW}px)`, duration: 420 }]);
    expect(slides()).toHaveLength(4);
    expect(highlights()).toHaveLength(0);
  });

  it('gives no highlight to an own row that others overtake', async () => {
    await show([rowOf('me'), ...others]);
    await refresh([others[0], rowOf('me'), ...others.slice(1)]);
    expect(slides().every(({ duration }) => duration === 420)).toBe(true);
    expect(slides()).toHaveLength(4);
    expect(highlights()).toHaveLength(0);
  });

  it('goes on from a movement with another order, and leaves it alone with the same one', async () => {
    await show([...others, rowOf('me', 'e')]);
    const climbed = [others[0], rowOf('me', 'b', 6), ...others.slice(1)];
    await refresh(climbed);
    const running = [...moves];
    await refresh(climbed);
    expect(running.some(({ cancel }) => cancel.mock.calls.length)).toBe(false);
    await refresh([rowOf('me', 'c', 7), ...others]);
    expect(running.every(({ cancel }) => cancel.mock.calls.length === 1)).toBe(true);
    expect(table().querySelectorAll('.pool-panel-cell-rank > *')).toHaveLength(2);
    expect(highlights()).toHaveLength(2);
  });

  it('closes an opened proof with its hash and leaves no picture of it under the new one', async () => {
    await show([...others, rowOf('me', 'e')]);
    const verify = within(table()).getByRole('button', { name: 'Verify the proof of me' });
    verify.focus();
    fireEvent.click(verify);
    expect(entry('me').nextElementSibling.className).toBe('pool-panel-verify-row');
    // The same place first, then another one.
    await refresh([...others, rowOf('me', 'c')]);
    expect(document.querySelectorAll('.pool-panel-verify-row')).toHaveLength(0);
    expect(verify.getAttribute('aria-expanded')).toBe('false');
    expect(moves.map(who)).toEqual([]);
    fireEvent.click(verify);
    await refresh([rowOf('me', 'b', 6), ...others]);
    expect(document.querySelectorAll('.pool-panel-verify-row')).toHaveLength(0);
    expect(document.activeElement === verify).toBe(true);
  });

  it('keeps a proof open under its row when only the place changes', async () => {
    await show([rowOf('me'), ...others]);
    fireEvent.click(within(table()).getByRole('button', { name: 'Verify the proof of miner-2' }));
    const proof = table().querySelector('.pool-panel-verify-row');
    const [first, second, third, fourth] = others;
    await refresh([rowOf('me'), first, third, second, fourth]);
    expect(entry('miner-2').nextElementSibling === proof).toBe(true);
    const of = node => slides().find(({ target }) => target === node).frames;
    expect(of(proof)).toEqual(of(entry('miner-2')));
  });

  it('shows the same result at once with reduced motion', async () => {
    reduced = true;
    await show([...others, rowOf('me', 'e')]);
    const row = entry('me');
    const verify = within(row).getByRole('button');
    verify.focus();
    fireEvent.click(verify);
    await refresh([others[0], rowOf('me', 'b', 6), ...others.slice(1)]);
    expect(moves.map(who)).toEqual([]);
    expect(entry('me') === row).toBe(true);
    expect(rankOf(row)).toBe('2');
    expect(document.querySelectorAll('.pool-panel-verify-row, .pool-panel-cell-rank > *')).toHaveLength(0);
    expect(document.activeElement === verify).toBe(true);
  });
});
