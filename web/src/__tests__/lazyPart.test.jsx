// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { lazyPart } from '../lib/lazyPart';

// A part whose code arrives, or fails, when the test says so.
function late() {
  let arrive, fail;
  const code = new Promise((resolve, reject) => { arrive = () => resolve({ default: () => null }); fail = () => reject(new Error('offline')); });
  const [, open] = lazyPart(() => code);
  return { open, arrive: () => act(async () => arrive()), fail: () => act(async () => fail()) };
}

it('shows a part when its code is there, and at once from then on', async () => {
  const { open, arrive } = late(), show = vi.fn();
  open(show);
  expect(show).not.toHaveBeenCalled();
  await arrive();
  expect(show).toHaveBeenCalledOnce();
  open(show);
  expect(show).toHaveBeenCalledTimes(2);
});

it('lets the last wish count while the code is on its way', async () => {
  const { open, arrive } = late(), first = vi.fn(), second = vi.fn();
  open(first);
  open(second);
  await arrive();
  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledOnce();
});

it('forgets a part that was closed before its code arrived', async () => {
  const { open, arrive } = late(), show = vi.fn();
  open(show);
  open();
  await arrive();
  expect(show).not.toHaveBeenCalled();
});

it('shows the part all the same when the code cannot be loaded: the error boundary answers', async () => {
  const { open, fail } = late(), show = vi.fn();
  open(show);
  await fail();
  expect(show).toHaveBeenCalledOnce();
});
