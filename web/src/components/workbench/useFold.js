import { useLayoutEffect, useRef } from 'react';
import { late } from './lateMotion';

/**
 * For details that open under a row: put the ref on the element that appears and disappears.
 * @param {boolean} [still] they are open from the start or by themselves; closing still moves
 */
export function useFold(still = false) {
  const ref = useRef(null);
  const quiet = useRef(still);
  useLayoutEffect(() => {
    const node = ref.current;
    const stop = quiet.current ? undefined : late(node, moves => moves.unfold(node));
    return () => {
      // The picture starts from the height the row has right now.
      late(node, moves => moves.foldAway(node));
      stop?.();
    };
  }, []);
  return ref;
}
