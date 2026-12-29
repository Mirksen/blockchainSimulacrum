/* @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import './fixtures/patience';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MinerProfile } from '../components/MinerProfile';
import { PoolPanel } from '../components/PoolPanel';
import { loadMoves } from '../components/workbench/lateMotion';
import { getLeaderboard, getMiner } from '../lib/poolApi';

vi.mock('../lib/poolApi', async importOriginal => ({ ...(await importOriginal()),
  getLeaderboard: vi.fn(), getMiner: vi.fn(), getRounds: vi.fn().mockResolvedValue([]) }));

const blockOf = (name, height) => ({ name, round: { height, hash: height.toString(16).padStart(64, '0') }, header: '00'.repeat(80),
  coinbase: '00', branch: [], bestHash: `00000${'a'.repeat(59)}`, bestZeros: 5, difficulty: 16 ** 5, proofs: 1, foundAt: 1_800_000_000_000 });
const blocks = ['miner-1', 'miner-2'].map(name => blockOf(name, 900001));

const moves = [];
let reduced;
beforeAll(async () => {
  loadMoves();
  await import('../components/workbench/moves');
});
beforeEach(() => {
  reduced = false;
  vi.stubGlobal('matchMedia', query => ({ matches: reduced && query.includes('reduce') }));
  Element.prototype.animate = function (frames, timing) {
    const move = { target: this, frames, ...timing, cancel: vi.fn() };
    moves.push(move);
    return move;
  };
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100);
  vi.mocked(getLeaderboard).mockResolvedValue({ recent: null, allTime: blocks });
  vi.mocked(getMiner).mockResolvedValue({ name: 'miner-1', rank: { window: 1, allTime: 1 },
    blocks: [900002, 900001].map(height => ({ ...blockOf('miner-1', height), inWindow: true })) });
});
afterEach(() => {
  cleanup();
  delete Element.prototype.animate;
  moves.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const board = props => <PoolPanel name="" onNameChange={() => {}} {...props} />;
const places = [
  { where: 'the leaderboard', page: board(), region: 'Results · All time', prefix: 'pool-panel', buttons: ['Verify the proof of miner-1', 'Verify the proof of miner-2'] },
  { where: 'a miner profile', page: <MinerProfile name="miner-1" />, region: 'Rounds', prefix: 'miner-profile', buttons: ['Verify the block of round 900002', 'Verify the block of round 900001'] }
];
// What the page still says, without the picture that folds away.
const proofs = prefix => [...document.querySelectorAll(`.${prefix}-verify-row:not([aria-hidden])`)];
const pictures = () => [...document.querySelectorAll('tr[aria-hidden]')];
const press = async button => { moves.length = 0; await act(async () => { fireEvent.click(button); }); };

describe.each(places)('Proof rows on $where', ({ page, region, prefix, buttons }) => {
  async function open() {
    render(page);
    const table = await screen.findByRole('region', { name: region });
    const [first, second] = buttons.map(name => within(table).getByRole('button', { name }));
    first.focus();
    await press(first);
    return { first, second, row: first.closest('tr') };
  }

  it('unfolds the cell and its content, then folds a picture that takes no part in the page', async () => {
    const { first, row } = await open();
    const [proof] = proofs(prefix);
    const cell = proof.cells[0];
    const [padding, content, ...lines] = moves;
    expect([padding.target === cell, content.target === cell.firstElementChild]).toEqual([true, true]);
    expect([padding.duration, content.duration]).toEqual([260, 260]);
    expect(padding.frames[0]).toMatchObject({ paddingTop: '0px', paddingBottom: '0px' });
    expect(content.frames[0]).toMatchObject({ height: '0px', overflow: 'clip' });
    expect(lines.map(({ target }) => target.tagName)).toEqual(['P', 'DETAILS']);

    await press(first);
    // Closed at once, for everyone who reads or presses.
    expect(proofs(prefix)).toHaveLength(0);
    expect(first.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement === first).toBe(true);
    const [picture] = pictures();
    expect(row.nextElementSibling === picture).toBe(true);
    expect(picture.inert).toBe(true);
    expect(moves.map(({ target, duration }) => [target.closest('tr') === picture, duration])).toEqual([[true, 220], [true, 220]]);
    moves[0].onfinish();
    expect(pictures()).toHaveLength(0);
  });

  it('goes on from the picture when it opens again before the end', async () => {
    const { first } = await open();
    await press(first);
    const content = pictures()[0].cells[0].firstElementChild;
    const ended = moves[0].onfinish;
    content.style.height = '40px';
    content.style.opacity = '.4';
    await press(first);
    expect(pictures()).toHaveLength(0);
    expect(proofs(prefix)).toHaveLength(1);
    expect(moves).toHaveLength(2);
    expect(moves[1].frames[0]).toMatchObject({ height: '40px', opacity: '0.4' });
    // The end of the old movement takes nothing away from the new row.
    ended();
    expect(proofs(prefix)).toHaveLength(1);
  });

  it('folds one proof while another opens', async () => {
    const { second, row } = await open();
    await press(second);
    expect(row.nextElementSibling === pictures()[0]).toBe(true);
    expect(proofs(prefix).map(proof => proof.previousElementSibling === second.closest('tr'))).toEqual([true]);
    expect(moves.map(({ duration }) => duration).filter(ms => ms > 200).sort()).toEqual([220, 220, 260, 260]);
  });

  it('opens and closes at once with reduced motion', async () => {
    reduced = true;
    const { first } = await open();
    expect(proofs(prefix)).toHaveLength(1);
    await press(first);
    expect(document.querySelectorAll(`.${prefix}-verify-row`)).toHaveLength(0);
    expect(document.activeElement === first).toBe(true);
    expect(moves).toHaveLength(0);
  });
});

it('shows a proof that was open before a look at a profile without unfolding it again', async () => {
  const { rerender } = render(board());
  const button = await screen.findByRole('button', { name: 'Verify the proof of miner-1' });
  await press(button);
  await act(async () => { rerender(board({ profile: 'miner-1' })); });
  expect(pictures()).toHaveLength(0);
  moves.length = 0;
  await act(async () => { rerender(board()); });
  expect(proofs('pool-panel')).toHaveLength(1);
  expect(moves).toHaveLength(0);
  // By hand it folds and unfolds as ever.
  const again = screen.getByRole('button', { name: 'Verify the proof of miner-1' });
  await press(again);
  moves[0].onfinish();
  await press(again);
  expect(moves[0].duration).toBe(260);
});
