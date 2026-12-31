// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import './fixtures/patience';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_NONCE } from '../lib/blockHeader';
import { BlockHeaderLab as HashLab } from '../components/HashLab';

afterEach(() => { cleanup(); vi.useRealTimers(); });
const target = zeros => fireEvent.click(screen.getByRole('button', { name: ['0 · One zero', '00 · Two zeros', '000 · Three zeros'][zeros - 1] }));
const fingerprint = () => screen.getByRole('img', { name: /^Double SHA-256 hash:/ }).getAttribute('aria-label');

describe('HashLab independent interaction', () => {
  it('updates/restores fingerprints and exposes invalid nonces', () => {
    render(<HashLab />);
    const original = fingerprint();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hello, block?' } });
    expect(fingerprint()).not.toBe(original);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hello, block.' } });
    expect(fingerprint()).toBe(original);
    fireEvent.change(screen.getByLabelText(/Nonce/), { target: { value: '1.5' } });
    expect(screen.getByRole('alert').textContent).toContain('whole number');
    expect(screen.getByRole('button', { name: 'Find a nonce' }).disabled).toBe(true);
    expect(fingerprint()).toBe(original);
    fireEvent.change(screen.getByLabelText(/Nonce/), { target: { value: '0' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Nonce +1' }));
    expect(screen.getByLabelText(/Nonce/).value).toBe('1');
  });
  it('explains the target as input and only announces a return for the original header', () => {
    render(<HashLab />);
    const original = fingerprint();
    const status = () => screen.getByRole('status').textContent;
    target(1);
    expect(fingerprint()).not.toBe(original);
    expect(status()).toContain('Only the target changed');
    target(2);
    expect(fingerprint()).toBe(original);
    expect(status()).toContain('first hash is back');
    fireEvent.click(screen.getByRole('button', { name: 'Nonce +1' }));
    target(1);
    target(2);
    expect(fingerprint()).not.toBe(original);
    expect(status()).toContain('Only the target changed');
    fireEvent.change(screen.getByLabelText('Nonce'), { target: { value: '?' } });
    target(1);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(status()).not.toMatch(/Only the target|first hash/);
  });
  it('stops the single step at the highest valid nonce', () => {
    render(<HashLab />);
    const input = screen.getByLabelText('Nonce');
    const next = screen.getByRole('button', { name: 'Nonce +1' });
    fireEvent.change(input, { target: { value: String(MAX_NONCE - 1) } });
    fireEvent.click(next);
    expect(input.value).toBe(String(MAX_NONCE));
    expect(next.disabled).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(input, { target: { value: '1.5' } });
    expect(next.disabled).toBe(true);
  });
  it('keeps the print and all 64 characters together on edits and invalid input', async () => {
    render(<HashLab />);
    for (const nonce of ['1', '2', '1.5']) {
      fireEvent.change(screen.getByLabelText(/Nonce/), { target: { value: nonce } });
      const grid = screen.getByRole('img', { name: /^Double SHA-256 hash:/ });
      const hash = grid.textContent;
      expect(hash).toHaveLength(64);
      expect(fingerprint()).toBe(`Double SHA-256 hash: ${hash}`);
      const print = await screen.findByLabelText(`Drawn fingerprint of the hash starting ${hash.slice(0, 8)}`);
      expect(grid.closest('.hash-lab-readout').contains(print)).toBe(true);
    }
  });
  it('shows a real match and its exact attempt count', async () => {
    vi.useFakeTimers();
    render(<HashLab />);
    fireEvent.click(screen.getByRole('button', { name: 'Find a nonce' }));
    await act(async () => { await vi.runAllTimersAsync(); });
    expect(screen.getByRole('status').textContent).toContain('188 attempts');
    expect(screen.getByLabelText(/Nonce/).value).toBe('187');
    expect(screen.getByText('Target met')).toBeTruthy();
  });
  it('stops before the first attempt and can search again', async () => {
    vi.useFakeTimers();
    render(<HashLab />);
    fireEvent.click(screen.getByRole('button', { name: 'Find a nonce' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop search' }));
    await act(async () => { await vi.runAllTimersAsync(); });
    expect(screen.getByRole('status').textContent).toContain('Stopped after 0 attempts');
    fireEvent.click(screen.getByRole('button', { name: 'Find a nonce' }));
    await act(async () => { await vi.runAllTimersAsync(); });
    expect(screen.getByRole('status').textContent).toContain('Valid hash found');
  });
  it.each(['edit', 'reset', 'next nonce', 'difficulty'])('invalidates a pending search on %s', async action => {
    vi.useFakeTimers();
    render(<HashLab />);
    // This message has no three-zero match in its first 25,000 candidates.
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Stop experiment 264' } });
    target(3);
    fireEvent.click(screen.getByRole('button', { name: 'Find a nonce' }));
    // Resolve one timer before flushing microtasks; the async timer helper also drains newly scheduled timers.
    await act(async () => { vi.advanceTimersToNextTimer(); });
    expect(screen.getByLabelText(/Nonce/).value).toBe('99');
    if (action === 'edit') fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'New experiment' } });
    if (action === 'reset') fireEvent.click(screen.getByRole('button', { name: 'Reset lab' }));
    if (action === 'next nonce') fireEvent.click(screen.getByRole('button', { name: 'Nonce +1' }));
    if (action === 'difficulty') target(2);
    const updated = fingerprint();
    await act(async () => { await vi.runAllTimersAsync(); });
    expect(fingerprint()).toBe(updated);
    expect(screen.getByRole('status').textContent).toBe(action === 'reset'
      ? 'The target is part of the block header. Keep the message and nonce the same. Switch from 00 to 0 below.'
      : action === 'difficulty' ? 'Only the target changed. It belongs to the block header, so the computer hashed different data.'
      : 'Change one letter or the nonce. See how much of the fingerprint changes.');
    expect(screen.queryByRole('button', { name: 'Stop search' })).toBeNull();
  });
  it('aborts its work when it leaves the page', async () => {
    vi.useFakeTimers();
    const view = render(<HashLab />);
    fireEvent.click(screen.getByRole('button', { name: 'Find a nonce' }));
    view.unmount();
    await act(async () => { await vi.runAllTimersAsync(); });
    expect(screen.queryByRole('status')).toBeNull();
  });
  it('explains the search in a hint bubble', () => {
    render(<HashLab />);
    expect(screen.getByRole('button', { name: 'Find a nonce' }).closest('[data-hint]').getAttribute('data-hint'))
      .toContain('starting at the nonce shown, until the fingerprint meets the target. It checks at most 50,000 candidates');
  });
});
