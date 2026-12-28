import { isUnavailable } from './poolApi';

/** How long a block waits after each failed try; the last wait repeats. */
export const RESEND_DELAYS_MS = [5_000, 15_000, 30_000];
/** Auto-mine finds at most about 24 blocks a minute, so this covers a long outage. */
export const MAX_WAITING = 500;

/**
 * @import { Signature } from './poolProof'
 * @import { BlockProof } from '../../../shared/pool-proof.mjs'
 * @typedef {{ signature: Signature, proof: BlockProof, onAnswer?: (refusal: Error | null) => void }} Waiting
 *   `onAnswer` gets null once the block counts, or why the leaderboard refused it for good.
 * @typedef {ReturnType<typeof createBlockOutbox>} BlockOutbox
 */

// Signed blocks the leaderboard could not take at the moment: no connection, no answer in
// time, too many requests, a restart. They wait in this page and are sent again, one after
// the other. The server knows every block it counted (409), so a block whose first answer got
// lost counts once.
export function createBlockOutbox(/** @type {(signature: Signature, proof: BlockProof) => Promise<unknown>} */ send) {
  /** @type {Waiting[]} */
  let waiting = [];
  let failures = 0;
  let isSending = false;
  /** @type {(() => void) | undefined} */
  let onCounted;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;

  function wait() {
    clearTimeout(timer);
    if (waiting.length === 0) return;
    timer = setTimeout(() => void resend(), RESEND_DELAYS_MS[Math.min(failures, RESEND_DELAYS_MS.length) - 1]);
  }

  // Null when the block counts, the refusal when it never will; throws when it has to wait on.
  async function answerTo(/** @type {Waiting} */ { signature, proof }) {
    try {
      await send(signature, proof);
      return null;
    } catch (error) {
      if (isUnavailable(error)) throw error;
      return error.status === 409 ? null : error;
    }
  }

  async function resend() {
    if (isSending) return;
    isSending = true;
    clearTimeout(timer);
    let counted = 0;
    try {
      while (waiting.length > 0) {
        const next = waiting[0];
        const refusal = await answerTo(next);
        if (!waiting.includes(next)) continue;
        waiting = waiting.filter(entry => entry !== next);
        failures = 0;
        if (!refusal) counted += 1;
        next.onAnswer?.(refusal);
      }
    } catch {
      failures += 1;
      wait();
    } finally {
      isSending = false;
      // Once for all of them: each call loads the whole board.
      if (counted > 0) onCounted?.();
    }
  }

  return {
    /** Keeps a block for later. Past the limit the oldest goes. */
    add(/** @type {Waiting} */ entry) {
      waiting = [...waiting, entry].slice(-MAX_WAITING);
      if (waiting.length > 1) return;
      failures = 1;
      wait();
    },
    /** Calls `listener` after blocks from here were counted. Returns how to stop that. */
    listen(/** @type {(() => void) | undefined} */ listener) {
      onCounted = listener;
      return () => { onCounted = undefined; };
    },
    /** The leaderboard answers again: what waits need not wait any longer. */
    resend,
    clear() {
      waiting = [];
      clearTimeout(timer);
    },
  };
}
