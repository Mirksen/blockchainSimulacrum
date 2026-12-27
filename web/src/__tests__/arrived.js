import { act } from '@testing-library/react';
import { vi } from 'vitest';

// The real clock, read before a test puts a fake one in its place: loading takes real time.
const later = globalThis.setTimeout;

/**
 * A part that loads on demand can load another one, and a slow machine needs more rounds for that than a
 * fast one: waits until `find` has something, and hands it back.
 * @template T
 * @param {() => T} find
 */
export async function arrived(find) {
  for (let round = 0; round < 400 && !find(); round++) {
    await act(async () => {
      await vi.dynamicImportSettled();
      await new Promise(resolve => later(resolve, 10));
      if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(0);
    });
  }
  const part = find();
  if (!part) throw new Error(`Nothing arrived within 4 seconds: ${find}`);
  return part;
}
