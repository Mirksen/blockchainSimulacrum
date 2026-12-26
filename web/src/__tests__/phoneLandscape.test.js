import { describe, expect, it, vi } from 'vitest';
import { preparePhoneLandscape } from '../lib/phoneLandscape';

// A window of this size, as far as the two queries are concerned.
const windowOf = (width, height) => {
  let shrink;
  const match = query => ({
    matches: query.includes('orientation') ? width > height && height <= 480 : width <= 480 || height <= 480,
    addEventListener: (type, listener) => { shrink = listener; },
  });
  return { match, shrink: () => shrink() };
};

describe('styles for a phone on its side', () => {
  it('a phone on its side waits for them before the first picture', async () => {
    const load = vi.fn(async () => {});
    const ready = preparePhoneLandscape(windowOf(734, 343).match, load);
    expect(load).toHaveBeenCalledTimes(1);
    await expect(ready).resolves.toBeUndefined();
  });

  it('an upright phone loads them without waiting', () => {
    const load = vi.fn(async () => {});
    expect(preparePhoneLandscape(windowOf(393, 659).match, load)).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('a larger window asks for them only once it shrinks', () => {
    const load = vi.fn(async () => {});
    const desktop = windowOf(1512, 860);
    expect(preparePhoneLandscape(desktop.match, load)).toBeNull();
    expect(load).not.toHaveBeenCalled();
    desktop.shrink();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('the start goes on when they do not load', async () => {
    const load = vi.fn(async () => { throw new Error('offline'); });
    await expect(preparePhoneLandscape(windowOf(734, 343).match, load)).resolves.toBeUndefined();
  });

  it('the start goes on when they do not answer', async () => {
    vi.useFakeTimers();
    try {
      const done = vi.fn();
      preparePhoneLandscape(windowOf(734, 343).match, () => new Promise(() => {})).then(done);
      await vi.advanceTimersByTimeAsync(1900);
      expect(done).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(200);
      expect(done).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });

  it('does nothing without matchMedia', () => {
    expect(preparePhoneLandscape(() => undefined, vi.fn())).toBeNull();
  });
});
