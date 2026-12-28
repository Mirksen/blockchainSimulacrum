// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../App';
import { arrived } from './arrived';

// The name line comes in its own file, here only when the test says so.
const file = vi.hoisted(() => Promise.withResolvers());
vi.mock('../components/workbench/MinerName', async load => { await file.promise; return load(); });
vi.mock('../components/workbench/LeaderboardTicker', () => ({ LeaderboardTicker: () => null }));
afterEach(cleanup);

it('shows the cards only together with the name line above their buttons', async () => {
  localStorage.setItem('proofofwork-start', 'play');
  localStorage.setItem('proofofwork-step-by-step', '1');
  render(<App />);
  expect(screen.getByText('Loading blocks…').getAttribute('role')).toBe('status');
  expect(screen.queryByRole('button', { name: /^Hal:/ })).toBeNull();
  const focused = document.activeElement;
  await act(async () => file.resolve());
  await arrived(() => screen.queryByRole('button', { name: /^Hal:/ }));
  expect(document.querySelector('.wb-next .miner-name')).not.toBeNull();
  expect(screen.queryByText('Loading blocks…')).toBeNull();
  expect(document.activeElement).toBe(focused);
});
