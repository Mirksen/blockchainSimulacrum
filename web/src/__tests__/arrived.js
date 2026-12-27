import { act } from '@testing-library/react';
import { vi } from 'vitest';

/**
 * A part that loads on demand can load another one, and a slow machine needs more rounds for that than a
 * fast one: waits until `find` has something, and hands it back.
 * @template T
 * @param {() => T} find
 */
export async function arrived(find) {
  for (let round = 0; round < 200 && !find(); round++) {
    await act(async () => {
      await vi.dynamicImportSettled();
      if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(0);
      else await new Promise(resolve => setTimeout(resolve, 0));
    });
  }
  return find();
}
