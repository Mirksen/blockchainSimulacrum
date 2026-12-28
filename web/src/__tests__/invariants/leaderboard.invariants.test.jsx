// @vitest-environment jsdom
// Count requests across the whole app. A panel-only test misses the refresh triggered
// in the shell by an accepted block. A late response deliberately ignores cancellation.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { click, closeBrowser, goTo, loadParts, open, openBrowser, returning, visit, wait } from './visit';
import * as search from '../../lib/powSearch';
import { RESEND_DELAYS_MS } from '../../lib/blockOutbox';

beforeAll(loadParts);
beforeEach(() => {
  openBrowser();
  returning();
  vi.spyOn(search, 'runSearch').mockImplementation(({ signal }) => new Promise(resolve => {
    signal.addEventListener('abort', () => resolve({ status: 'stopped', attempts: 0 }), { once: true });
  }));
});
afterEach(closeBrowser);

const findOnce = () => vi.mocked(search.runSearch).mockResolvedValueOnce({
  status: 'found', hash: '00000'.padEnd(64, 'c'), attempts: 1, nonce: 1,
});
const button = () => document.querySelector('.pool-panel-join button');
const nameOf = selector => document.querySelector(selector)?.textContent;
const expectBoard = number => {
  expect(nameOf('.pool-panel-record-name')).toBe(`Answer-${number}`);
  expect(nameOf('.leaderboard-ticker-name')).toBe(`Answer-${number}`);
};

function observeBoards({ delay = 0, fail = 0, failFirstShare = false } = {}) {
  const local = globalThis.fetch;
  const reads = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  vi.stubGlobal('fetch', async (input, init) => {
    const url = new URL(input, location.href);
    const response = await local(input, init);
    if (failFirstShare && url.pathname === '/api/shares') {
      failFirstShare = false;
      return new Response('{}', { status: 503 });
    }
    if (url.pathname !== '/api/leaderboard') return response;
    const number = reads.push(url.searchParams.get('view') ?? 'full');
    if (number === delay) await gate;
    if (number === fail) return new Response('{}', { status: 503 });
    const data = await response.json();
    data.allTime[0].name = `Answer-${number}`;
    return Response.json(data);
  });
  return { reads, release };
}

describe('one leaderboard read per refresh', () => {
  it('shares each answer on opening, joining and accepting a block, then resumes polling', async () => {
    const { reads } = observeBoards();
    await open('#/pool');
    expect(reads).toEqual(['full']);
    expectBoard(1);
    findOnce();
    await click(button());
    expect(visit.requests.filter(request => request.path === '/api/shares')).toHaveLength(1);
    expect(reads).toEqual(['full', 'full', 'full']);
    expectBoard(3);
    await click(button());
    await wait(60_000);
    expect(reads).toHaveLength(4);
    expectBoard(4);
  });

  it.each([0, 1])('discards a late opening answer after a new round, failing request %i', async fail => {
    const { reads, release } = observeBoards({ delay: 1, fail });
    await open('#/pool');
    await click(button());
    expectBoard(2);
    release();
    await wait();
    expectBoard(2);
    expect(button().textContent).toBe('Stop');
    expect(reads).toHaveLength(2);
  });

  it.each([0, 2])('never uses a pending poll as the answer to an accepted block, failing request %i', async fail => {
    const { reads, release } = observeBoards({ delay: 2, fail });
    await open('#/pool');
    await wait(60_000);
    expect(reads).toHaveLength(2);
    findOnce();
    await click(button());
    expectBoard(4);
    release();
    await wait();
    expectBoard(4);
    expect(button().textContent).toBe('Stop');
    expect(reads).toEqual(['full', 'full', 'full', 'full']);
    expect(visit.requests.filter(request => request.path === '/api/shares')).toHaveLength(1);
  });

  it('shares one new answer when a queued block finally counts', async () => {
    const { reads } = observeBoards({ failFirstShare: true });
    const submissions = () => visit.requests.filter(request => request.path === '/api/shares');
    await open('#/pool');
    findOnce();
    await click(button());
    expect(submissions()).toHaveLength(1);
    expect(reads).toEqual(['full', 'full']);
    await wait(RESEND_DELAYS_MS[0]);
    expect(submissions()).toHaveLength(2);
    expect(reads).toEqual(['full', 'full', 'full']);
    expectBoard(3);
  });

  it('shows the last accepted block even if the visitor stops while its board is loading', async () => {
    const { reads, release } = observeBoards({ delay: 3 });
    await open('#/pool');
    findOnce();
    await click(button());
    expectBoard(2);
    await click(button());
    release();
    await wait();
    expectBoard(3);
    expect(reads).toHaveLength(3);
    expect(button().textContent).toBe('Start mining');
  });

  it('keeps the last answer on a missed poll, then recovers on the next one', async () => {
    const { reads } = observeBoards({ fail: 3 });
    await open('#/pool');
    await click(button());
    await wait(60_000);
    expect(reads).toHaveLength(3);
    expectBoard(2);
    expect(button().textContent).toBe('Stop');
    await wait(60_000);
    expectBoard(4);
  });

  it('ignores a late failure of the pool after the ticker has taken over', async () => {
    const { reads, release } = observeBoards({ delay: 1, fail: 1 });
    await open('#/pool');
    await goTo('#/');
    release();
    await wait();
    expect(nameOf('.leaderboard-ticker-name')).toBe('Answer-2');
    expect(reads).toEqual(['full', 'ticker']);
  });

  it('reads summaries on a profile and loads proofs only when the table needs them', async () => {
    const { reads } = observeBoards();
    await open('#/pool/Miner-A');
    expect(reads).toEqual(['ticker']);
    expect(nameOf('.leaderboard-ticker-name')).toBe('Answer-1');
    await goTo('#/pool');
    expectBoard(2);
    await goTo('#/pool/Miner-B');
    await goTo('#/pool');
    expect(reads).toHaveLength(2);
    await goTo('#/pool/Miner-A');
    await wait(60_000);
    expect(nameOf('.leaderboard-ticker-name')).toBe('Answer-3');
    await goTo('#/pool');
    expect(reads).toEqual(['ticker', 'full', 'ticker', 'full']);
    expectBoard(4);
  });

  it('keeps a full read in flight through a quick profile visit', async () => {
    const { reads, release } = observeBoards({ delay: 1 });
    await open('#/pool');
    await goTo('#/pool/Miner-A');
    await goTo('#/pool');
    release();
    await wait();
    expect(reads).toEqual(['full']);
    expectBoard(1);
  });

  it('supersedes a pending profile summary when the table needs proofs', async () => {
    const { reads, release } = observeBoards({ delay: 1 });
    await open('#/pool/Miner-A');
    await goTo('#/pool');
    release();
    await wait();
    expect(reads).toEqual(['ticker', 'full']);
    expectBoard(2);
  });

  it('still stops on a failure of the current read and retries once on request', async () => {
    const { reads } = observeBoards({ fail: 2 });
    await open('#/pool');
    await click(button());
    expect(button().textContent).toBe('Check connection');
    await click(button());
    expect(reads).toHaveLength(3);
    expectBoard(3);
    expect(button().textContent).toBe('Start mining');
  });

  it('keeps the active view current across a late answer, even with a hidden ticker', async () => {
    localStorage.setItem('proofofwork-ticker-hidden', '1');
    const { reads, release } = observeBoards({ delay: 1, fail: 1 });
    await open('#/');
    await goTo('#/pool');
    release();
    await wait();
    expect(nameOf('.pool-panel-record-name')).toBe('Answer-2');
    expect(document.querySelector('[data-testid="leaderboard-ticker"]')).toBeTruthy();
    await goTo('#/');
    await wait(60_000);
    expect(reads).toEqual(['ticker', 'full', 'ticker', 'ticker']);
  });
});
