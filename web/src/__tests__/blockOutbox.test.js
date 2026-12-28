import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBlockOutbox, MAX_WAITING, RESEND_DELAYS_MS } from '../lib/blockOutbox';

const [soon, later, last] = RESEND_DELAYS_MS;
const failure = status => Object.assign(new Error(`Synthetic HTTP ${status}.`), { status });
const signature = { name: 'maple-rig', round: { height: 900001, hash: `0000${'ab'.repeat(30)}` }, commitment: 'cd'.repeat(32) };
const block = n => ({ signature, proof: { header: String(n).padStart(160, '0'), coinbase: '01', branch: [] } });
const pass = ms => vi.advanceTimersByTimeAsync(ms);

/** A leaderboard as the server is: it counts each block once and answers 409 to a repeat. */
function leaderboard() {
  const board = { counted: [], fault: /** @type {null | 'refuse' | 'lose the answer'} */ (null), tries: 0 };
  board.send = async (_signature, { header }) => {
    board.tries += 1;
    if (board.fault === 'refuse') throw failure(429);
    if (board.counted.includes(header)) throw failure(409);
    board.counted.push(header);
    if (board.fault === 'lose the answer') throw failure(0);
  };
  return board;
}
function setup() {
  const board = leaderboard();
  const onCounted = vi.fn();
  const outbox = createBlockOutbox(board.send);
  outbox.listen(onCounted);
  return { board, onCounted, outbox };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('blockOutbox', () => {
  it('waits longer after each failed try, then sends all in order and reports once', async () => {
    const { board, onCounted, outbox } = setup();
    board.fault = 'refuse';
    [1, 2, 3].forEach(n => outbox.add(block(n)));
    await pass(soon - 1);
    expect(board.tries).toBe(0);
    await pass(1);
    expect(board.tries).toBe(1); // One try tells that the server still refuses; the others wait with it.
    await pass(later);
    await pass(last);
    await pass(last);
    expect(board.tries).toBe(4);
    board.fault = null;
    await pass(last);
    expect(board.counted).toEqual([1, 2, 3].map(n => block(n).proof.header));
    expect(onCounted).toHaveBeenCalledTimes(1);
    await pass(60 * 60_000);
    expect(board.tries).toBe(7);
  });

  it('a block whose answers get lost counts once and is done with the first answer', async () => {
    const { board, outbox } = setup();
    const onAnswer = vi.fn();
    board.fault = 'lose the answer';
    outbox.add({ ...block(1), onAnswer });
    await pass(soon);
    expect(onAnswer).not.toHaveBeenCalled();
    await pass(later);
    expect(board.counted).toHaveLength(1);
    expect(onAnswer.mock.calls).toEqual([[null]]);
  });

  it('a block refused for good leaves, and the next one still goes out', async () => {
    const onCounted = vi.fn();
    const send = vi.fn().mockRejectedValueOnce(failure(410)).mockResolvedValue(undefined);
    const outbox = createBlockOutbox(send);
    outbox.listen(onCounted);
    const onAnswer = vi.fn();
    outbox.add({ ...block(1), onAnswer });
    outbox.add(block(2));
    await pass(soon);
    expect(onAnswer.mock.calls).toEqual([[expect.objectContaining({ status: 410 })]]);
    expect(send).toHaveBeenCalledTimes(2);
    expect(onCounted).toHaveBeenCalledTimes(1);
  });

  it('keeps the newest blocks past its limit, and none after clear()', async () => {
    const { board, outbox } = setup();
    for (let n = 0; n < MAX_WAITING + 2; n += 1) outbox.add(block(n));
    await outbox.resend();
    expect(board.counted).toHaveLength(MAX_WAITING);
    expect(board.counted[0]).toBe(block(2).proof.header);
    board.fault = 'refuse';
    outbox.add(block('9'));
    const before = board.tries;
    outbox.clear();
    await pass(60 * 60_000);
    expect(board.tries).toBe(before);
  });
});
