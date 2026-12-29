// @vitest-environment jsdom
// Two tabs on one mission progress (CONTEXT.md, "Mission progress").
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMissionProgress } from '../hooks/useMissionProgress';
import { SOLUTIONS, STORAGE_KEY } from '../lib/missions';
import { telemetry } from '../lib/telemetry';

vi.mock('../lib/telemetry', async original => ({ ...await original(), telemetry: { track: vi.fn(), getSnapshot: () => ({ enabled: false, visit: 1 }) } }));

const DONE = ['copy-problem', 'see-a-fingerprint'];
const CASE = 'change-one-letter';
const NEXT = 'change-fingerprint';
const BOTH = [...DONE, CASE];
let storage;
const stored = () => JSON.parse(storage.items.get(STORAGE_KEY));
const openTab = () => renderHook(() => useMissionProgress(storage)).result;
const answer = (tab, id) => act(() => tab.current.report({ type: 'explain', id, choice: SOLUTIONS[id] }));
// What the browser tells the other tabs after a save.
const deliver = () => act(() => { globalThis.dispatchEvent(new Event('storage')); });

beforeEach(() => {
  const items = new Map([[STORAGE_KEY, JSON.stringify({ version: 2, completed: DONE, skipped: [], step: 0, data: {}, review: CASE })]]);
  storage = { items, getItem: key => items.get(key) ?? null, setItem: (key, value) => { items.set(key, String(value)); } };
});
afterEach(cleanup);

describe('two tabs on one mission progress', () => {
  it('shows and keeps what was completed in the other tab', () => {
    const first = openTab(), second = openTab();
    answer(second, CASE);
    expect(stored().completed).toEqual(BOTH);
    deliver();
    expect(first.current.progress.completed).toEqual(BOTH);
    expect(first.current.progress.review).toBeUndefined();
  });

  it('keeps it even if this tab has not heard of it yet', () => {
    const first = openTab(), second = openTab();
    answer(second, CASE);
    act(() => first.current.report({ type: 'explain', id: CASE, choice: (SOLUTIONS[CASE] + 1) % 3 }));
    act(() => first.current.choose('play'));
    expect(stored().completed).toEqual(BOTH);
  });

  it('saves again what the other tab saved over before it heard of it', () => {
    openTab();
    const second = openTab();
    const before = storage.items.get(STORAGE_KEY);
    answer(second, CASE);
    storage.items.set(STORAGE_KEY, before);
    deliver();
    expect(stored().completed).toEqual(BOTH);
  });

  it('counts a mission once that is answered in both tabs', () => {
    const first = openTab(), second = openTab();
    telemetry.track.mockClear();
    answer(second, CASE);
    answer(first, CASE);
    expect(telemetry.track.mock.calls.filter(([event]) => event === 'mission_completed')).toEqual([['mission_completed', { mission: CASE }]]);
    expect(stored().completed).toEqual(BOTH);
  });

  it('leaves the case alone that is open in the other tab', () => {
    openTab();
    const open = JSON.stringify({ ...stored(), completed: BOTH, review: NEXT });
    storage.items.set(STORAGE_KEY, open);
    deliver();
    expect(storage.items.get(STORAGE_KEY)).toBe(open);
  });

  it('takes over a starting point chosen in the other tab, and no step of it', () => {
    const first = openTab(), second = openTab();
    act(() => second.current.choose('play'));
    deliver();
    expect(first.current.progress.skipped).toEqual(second.current.progress.skipped);
    expect(stored().skipped).toEqual(second.current.progress.skipped);
    const before = first.current.progress;
    storage.items.set(STORAGE_KEY, JSON.stringify({ ...stored(), step: 1, data: { seen: 1 } }));
    deliver();
    expect(first.current.progress).toBe(before);
  });
});
