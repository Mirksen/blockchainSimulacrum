// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { createBlockchain } from '../lib/blockchain';
import { CHAIN_KEY, serializeChain } from '../lib/chainStore';
import { START_KEY } from '../lib/startChoice';
import { mineNext } from './invariants/mining';

// The new chain is on the page at once, and only pictures of the old one move (moves/restart.js).
vi.mock('../lib/wallet', async original => ({ ...await original(), deriveWallet: (await import('./invariants/random')).quickWallet }));
const WALLETS = vi.hoisted(() => ({ participants: ['MinerA', 'MinerB', 'WalletC'], miners: ['MinerA', 'MinerB'] }));
vi.mock('../hooks/useWorkbenchSession', async original => {
  const actual = /** @type {typeof import('../hooks/useWorkbenchSession')} */ (await original());
  return { ...actual, useWorkbenchSession: (config, options) => actual.useWorkbenchSession({ ...config, ...WALLETS }, options) };
});
// A search that lasts until somebody stops it.
vi.mock('../lib/powSearch', async original => ({ ...await original(), runSearch: ({ signal }) => new Promise(resolve => {
  signal.addEventListener('abort', () => resolve({ status: 'stopped', attempts: 0, entrants: {} }), { once: true });
}) }));
vi.mock('../lib/sound', () => ({ unlockMiningAudio: vi.fn(async () => true), playMiningSuccessSound: vi.fn(), playRecordSound: vi.fn() }));
vi.mock('../components/workbench/LeaderboardTicker', () => ({ LeaderboardTicker: () => null }));

const BLOCKS = 3;
const box = { left: 100, top: 100, right: 300, bottom: 150, width: 200, height: 50, x: 100, y: 100 };
/** What moved: the element, what the page showed when it started, and its end. */
const moves = [];
const watchers = new Set();
let reduced = false;

const all = selector => [...document.querySelectorAll(selector)];
// jsdom keeps `inert` as a property and writes no attribute.
const pictures = () => all('main *').filter(node => node.inert && !node.parentElement.inert && !node.parentElement.parentElement.inert);
const real = selector => all(selector).filter(node => !pictures().some(picture => picture.contains(node)));
const heights = () => real('.wb-band [data-index]').map(node => node.getAttribute('data-index'));
const balances = () => real('.wallets-card-bal').map(node => parseFloat(node.textContent));
const page = () => ({ heights: heights(), money: balances().some(Boolean), payments: real('.mempool-card-tx:not(.is-coinbase)').length });
const button = (name, root = document.body) => within(root).getByRole('button', { name, exact: true });
const wait = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

function savedChain() {
  const chain = createBlockchain({ miningDifficulty: 1, ...WALLETS });
  for (let height = 1; height <= BLOCKS; height++) mineNext(chain, { sample: { attempts: 16, ms: 9000, pause: 0 } });
  chain.createTransactionAtRate(chain.getActiveMiner().name, 'WalletC', 0.25, 5);
  return JSON.stringify(serializeChain(chain));
}
/** The page with the old chain, the later movements and, unless told otherwise, with sizes. */
async function openPage({ sizes = true } = {}) {
  render(<App />);
  await act(() => vi.dynamicImportSettled());
  await wait(100);
  // The cards stand below the blocks, so a shorter chain draws them up.
  if (sizes) vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
    return /** @type {DOMRect} */ (this.matches('.wb-grid') ? { ...box, top: 200 + 40 * heights().length } : box);
  });
  moves.length = 0;
}
function ask() {
  fireEvent.click(button('More'));
  fireEvent.click(button('Restart chain', screen.getByRole('group', { name: 'More' })));
  moves.length = 0;
}
const answer = name => fireEvent.click(button(name, screen.getByRole('dialog')));
function restart() {
  ask();
  answer('Restart chain');
}
/** Something got another size, as a browser reports it. */
const resized = async () => { watchers.forEach(report => report()); await wait(20); };
const expectNothingLeft = () => {
  expect(pictures()).toEqual([]);
  expect(moves.every(({ cancel }) => cancel.mock.calls.length)).toBe(true);
};

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 0, 2, 12) });
  reduced = false;
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  vi.stubGlobal('matchMedia', query => ({ matches: reduced && query.includes('prefers-reduced-motion: reduce'), media: query,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal('ResizeObserver', class {
    constructor(report) { this.report = () => report([]); }
    observe() { watchers.add(this.report); }
    disconnect() { watchers.delete(this.report); }
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
  Element.prototype.getAnimations = () => [];
  Element.prototype.animate = function (frames, timing) {
    let finish = () => {};
    const finished = new Promise(resolve => { finish = () => resolve(undefined); });
    const move = { target: this, timing, page: page(), finished, finish, cancel: vi.fn(), playbackRate: 1,
      effect: { getComputedTiming: () => ({ progress: null }) } };
    moves.push(move);
    return /** @type {any} */ (move);
  };
  history.replaceState(null, '', '/');
  localStorage.clear();
  localStorage.setItem(START_KEY, 'play');
  localStorage.setItem('proofofwork-panorama-intro', 'hide');
  localStorage.setItem(CHAIN_KEY, savedChain());
});
afterEach(() => {
  cleanup();
  delete Element.prototype.animate;
  delete Element.prototype.getAnimations;
  watchers.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('restarting the chain', () => {
  it('takes the picture before the change and moves it after the change', async () => {
    await openPage();
    expect(page()).toEqual({ heights: ['0', '1', '2', '3'], money: true, payments: 1 });
    const old = balances().filter(Boolean);
    restart();

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(page()).toEqual({ heights: ['0'], money: false, payments: 0 });
    // Every movement started on a page that was new already.
    expect(moves.length).toBeGreaterThan(0);
    expect(moves.map(move => move.page)).toEqual(moves.map(() => page()));

    const [chain] = pictures().filter(node => node.matches('.chain-band'));
    expect(chain.querySelectorAll('.chain-band-item')).toHaveLength(BLOCKS + 2); // with Genesis and the waiting block
    expect(pictures().filter(node => node.matches('.wallets-card-bal')).map(node => parseFloat(node.textContent))).toEqual(old);
    expect(pictures().some(node => node.querySelector('.mempool-card-tx:not(.is-coinbase)'))).toBe(true);
    // A picture is no second page: nothing to press, to name or to hear.
    for (const picture of pictures()) {
      expect(picture.getAttribute('aria-hidden')).toBe('true');
      expect(picture.id || picture.querySelector('[id], [data-index]')).toBeFalsy();
    }
    expect(Math.max(...moves.map(({ timing }) => (timing.delay ?? 0) + timing.duration))).toBeLessThanOrEqual(950);
  });

  it('takes everything away at the end', async () => {
    await openPage();
    restart();
    for (const { finish } of moves) finish();
    await wait();
    expectNothingLeft();
    expect(page()).toEqual({ heights: ['0'], money: false, payments: 0 });
  });

  it('changes at once without sizes and with reduced motion', async () => {
    await openPage({ sizes: false });
    restart();
    expect(page()).toEqual({ heights: ['0'], money: false, payments: 0 });
    expect(moves).toEqual([]);
    expect(pictures()).toEqual([]);
    cleanup();

    reduced = true;
    localStorage.setItem(CHAIN_KEY, savedChain());
    await openPage();
    restart();
    expect(page()).toEqual({ heights: ['0'], money: false, payments: 0 });
    expect(moves).toEqual([]);
    expect(pictures()).toEqual([]);
  });

  it('moves nothing when the chain stays', async () => {
    await openPage();
    const before = page();
    ask();
    answer('Keep chain');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(page()).toEqual(before);
    expect(moves).toEqual([]);
    expect(pictures()).toEqual([]);
  });

  it('holds a pressed button still until the click has reached it', async () => {
    await openPage();
    restart();
    const cards = moves.find(({ target }) => target.matches('.wb-grid'));
    expect(cards.playbackRate).toBe(1);
    fireEvent.pointerDown(button('Mine block'));
    expect(cards.playbackRate).toBe(0);
    fireEvent.pointerUp(button('Mine block'));
    expect(cards.playbackRate).toBe(1);
    for (const { finish } of moves) finish();
    await wait();
    fireEvent.pointerDown(button('Mine block'));
    expect(cards.playbackRate, 'nobody listens any more').toBe(1);
    fireEvent.pointerUp(button('Mine block'));
  });

  it('ends when the window gets another size', async () => {
    await openPage();
    restart();
    expect(pictures()).not.toEqual([]);
    fireEvent(window, new Event('resize'));
    expectNothingLeft();
  });

  it('ends when the page scrolls away from it', async () => {
    await openPage();
    restart();
    fireEvent.scroll(window);
    expect(pictures()).not.toEqual([]);
    vi.stubGlobal('scrollY', 40);
    fireEvent.scroll(window);
    expectNothingLeft();
  });

  it('ends when a search begins', async () => {
    await openPage();
    restart();
    await resized();
    expect(pictures()).not.toEqual([]);
    fireEvent.click(button('Mine block'));
    await resized();
    expectNothingLeft();
  });

  it('ends with the view', async () => {
    await openPage();
    restart();
    const started = moves.length;
    fireEvent.click(screen.getByRole('link', { name: 'Hash lab', exact: true }));
    await resized();
    expect(moves.slice(0, started).every(({ cancel }) => cancel.mock.calls.length)).toBe(true);
    expect(pictures()).toEqual([]);
  });

  it('ends with the page', async () => {
    await openPage();
    restart();
    cleanup();
    await resized();
    expectNothingLeft();
  });

  it('starts again after a second restart', async () => {
    await openPage();
    restart();
    const first = [...moves];
    restart();
    expect(first.every(({ cancel }) => cancel.mock.calls.length)).toBe(true);
    expect(pictures().filter(node => node.matches('.chain-band'))).toHaveLength(1);
    for (const { finish } of moves) finish();
    await wait();
    expectNothingLeft();
  });
});
