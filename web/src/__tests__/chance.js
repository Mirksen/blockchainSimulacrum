// Every test draws the same keys, nonces and winners in every run. A test that only passes with
// luck then fails where it is written, not on somebody else's pull request. What must hold for
// any draw has seeds of its own (invariants/random.js).
import { afterAll, beforeEach, expect, vi } from 'vitest';
import '../../scripts/chance.page.js';

globalThis.seedChance(expect.getState().testPath?.split('/src/').at(-1) ?? '');
beforeEach(() => globalThis.seedChance(expect.getState().currentTestName ?? ''));

// A file ends when what it loads on demand has arrived. Otherwise that code runs on a page that is gone,
// and a slow machine reports an error of no test.
afterAll(() => vi.dynamicImportSettled());
