import { canMove } from './motion';

// Movements that the first picture does not need come after it, as one part (`moves/`). Until it is
// there, and with reduced motion, everything changes at once: nobody waits for a movement.
/** @type {typeof import('./moves') | undefined} */
let moves;

// Without this part the app only looks calmer. A tab from before a release does not reload for it.
export function loadMoves() {
  import('./moves').then(part => { moves = part; }, () => {});
}

/**
 * Lets `node` move and returns what `play` returns, or nothing without a movement.
 * @template T
 * @param {Element | null | undefined} node
 * @param {(part: typeof import('./moves')) => T} play
 */
export function late(node, play) {
  return moves && canMove(node) ? play(moves) : undefined;
}
