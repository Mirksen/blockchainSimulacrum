// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChainLab } from '../components/ChainLab';
import { remineBlock, sampleChain } from '../lib/chainLab';
import { initialProgress, MISSIONS, reduce } from '../lib/missions';

vi.mock('../lib/chainLab', async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, remineBlock: vi.fn(actual.remineBlock) };
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.mocked(remineBlock).mockReset(); });
const card = number => screen.getByRole('article', { name: `Block ${number}` });
const mine = async number => {
  fireEvent.click(screen.getByRole('button', { name: `Re-mine Block ${number}`, exact: true }));
  await act(async () => { await vi.runAllTimersAsync(); });
};

const trace = () => within(screen.getByRole('list', { name: 'Stored seals and links' })).getAllByRole('listitem');

describe('ChainLab interaction', () => {
  it('keeps the stored prints on the housings and only lifts a mismatched seal', async () => {
    render(<ChainLab onClose={() => {}} />);
    const [first, second, third] = trace();
    const prints = () => trace().map(item => item.querySelector('.block-stamp svg')?.getAttribute('aria-label'));
    const stored = sampleChain().map(block => `Drawn fingerprint of the hash starting ${block.hash.slice(0, 8)}`);
    await waitFor(() => expect(prints()).toEqual(stored));
    fireEvent.change(screen.getByLabelText('Block 1 data'), { target: { value: 'A new parcel.' } });
    expect(prints()).toEqual(stored);
    expect(first.querySelector('[data-lifted="true"] .block-stamp')).toBeTruthy();
    expect(within(first).getByText('Hash mismatch')).toBeTruthy();
    for (const descendant of [second, third]) {
      expect(within(descendant).getByText('Built on a broken block')).toBeTruthy();
      expect(descendant.querySelector('[data-lifted="false"] .block-stamp')).toBeTruthy();
      expect(descendant.querySelector('.chain-lab-link').dataset.broken).toBe('false');
    }
  });

  it('keeps another mission intact while freely exploring the Merkle experiment', () => {
    // Change the past is the active mission: everything before it in the track is done.
    let progress = { ...initialProgress(), completed: MISSIONS.slice(0, MISSIONS.findIndex(m => m.id === 'change-the-past')).map(m => m.id) };
    render(<ChainLab onClose={() => {}} coach={{ target: 'chain-lab.remine' }}
      onLessonEvent={event => { progress = reduce(progress, event); }} />);
    fireEvent.change(screen.getByLabelText('Block 1 data'), { target: { value: 'Edited fixture record' } });
    expect(progress.step).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Prove a payment', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: /^Tx 5 / }));
    expect(progress.step).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Repair a chain', exact: true }));
    expect(progress.step).toBe(1);
    expect(screen.getByLabelText('Block 1 data').value).toBe('Edited fixture record');
  });

  it('forwards evidence only from the active mission’s experiment and always reports a switch', () => {
    const onLessonEvent = vi.fn();
    render(<ChainLab onClose={() => {}} coach={{ mission: 'prove-a-payment', target: 'chain-lab.merkle-payment' }}
      onLessonEvent={onLessonEvent} />);
    expect(screen.getByRole('button', { name: 'Prove a payment', exact: true }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /^Tx 5 / }));
    expect(onLessonEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'merkle_checked' }));
    onLessonEvent.mockClear();
    // Leaving the mission's experiment reports the switch, and the Merkle proof withdraws its evidence.
    fireEvent.click(screen.getByRole('button', { name: 'Repair a chain', exact: true }));
    expect(onLessonEvent.mock.calls.map(([event]) => event.type)).toEqual(['fork_reset', 'lesson_reset']);
    onLessonEvent.mockClear();
    fireEvent.change(screen.getByLabelText('Block 1 data'), { target: { value: 'Edited fixture record' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reset chain lab' }));
    expect(onLessonEvent).not.toHaveBeenCalled();
  });

  it('shows the complete edit and sequential repair learning flow', async () => {
    vi.useFakeTimers();
    // Restore the real implementation after other tests that use deferred results.
    vi.mocked(remineBlock).mockImplementation((await vi.importActual('../lib/chainLab')).remineBlock);
    render(<ChainLab onClose={() => {}} />);
    expect(screen.getByText('Toy chain consistent')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Block 1 data'), { target: { value: 'An edited parcel record.' } });
    expect(screen.getByText('Toy chain inconsistent')).toBeTruthy();
    expect(within(card(1)).getByText('Hash does not match input')).toBeTruthy();
    expect(within(card(2)).getByText('Earlier block invalid')).toBeTruthy();
    expect(within(card(2)).getByText('Previous link matches')).toBeTruthy();
    await mine(1);
    expect(within(card(1)).getByText('Valid through here')).toBeTruthy();
    expect(within(card(2)).getByText('Previous link does not match')).toBeTruthy();
    expect(within(trace()[1]).getByText('Broken link')).toBeTruthy();
    expect(trace()[1].querySelector('.chain-lab-link').dataset.broken).toBe('true');
    expect(trace()[1].querySelector('.chain-lab-model').dataset.lifted).toBe('false');
    expect(within(trace()[2]).getByText('Built on a broken block')).toBeTruthy();
    expect(Array.from(document.querySelectorAll('.btn-emphasized'))).toEqual([within(card(2)).getByRole('button', { name: 'Re-mine Block 2' })]);
    expect(within(card(3)).getByText('Previous link matches')).toBeTruthy();
    await mine(2);
    expect(within(card(3)).getByText('Previous link does not match')).toBeTruthy();
    await mine(3);
    expect(screen.getByText('Toy chain consistent')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toMatch(/Block 3 re-mined in \d+ attempts?\./);
  });

  it('explains invalid nonce input and restores the deterministic sample', () => {
    render(<ChainLab onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText('Block 1 nonce'), { target: { value: '1.5' } });
    expect(screen.getByRole('alert').textContent).toContain('whole number');
    expect(within(trace()[0]).getByText('Invalid nonce')).toBeTruthy();
    expect(trace()[0].querySelector('.chain-lab-model').dataset.lifted).toBe('false');
    expect(screen.getByRole('button', { name: 'Re-mine Block 1' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Reset chain lab' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByLabelText('Block 1 nonce').value).toBe(String(sampleChain()[0].nonce));
    expect(screen.getByText('Toy chain consistent')).toBeTruthy();
  });

  it.each(['edit', 'reset', 'close', 'unmount'])('invalidates a pending result on %s', async action => {
    let resolve;
    let signal;
    vi.mocked(remineBlock).mockImplementation((_blocks, _index, options) => {
      signal = options.signal;
      return new Promise(done => { resolve = done; });
    });
    const onClose = vi.fn();
    const view = render(<ChainLab onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Re-mine Block 1', exact: true }));
    if (action === 'edit') fireEvent.change(screen.getByLabelText('Block 1 data'), { target: { value: 'A later edit.' } });
    if (action === 'reset') fireEvent.click(screen.getByRole('button', { name: 'Reset chain lab' }));
    if (action === 'close') { fireEvent.click(screen.getByRole('button', { name: 'Back to simulator' })); expect(onClose).toHaveBeenCalledTimes(1); }
    if (action === 'unmount') view.unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => { resolve({ status: 'found', attempts: 1, block: { ...sampleChain()[0], data: 'Stale result' } }); });
    if (action === 'unmount') expect(screen.queryByRole('status')).toBeNull();
    else expect(screen.getByLabelText('Block 1 data').value).not.toBe('Stale result');
  });

  it('does not commit a late found result or emit lesson evidence after Stop', async () => {
    let resolve;
    vi.mocked(remineBlock).mockImplementation(() => new Promise(done => { resolve = done; }));
    const onLessonEvent = vi.fn();
    render(<ChainLab onClose={() => {}} onLessonEvent={onLessonEvent} />);
    const original = screen.getByLabelText('Block 1 data').value;
    fireEvent.click(screen.getByRole('button', { name: 'Re-mine Block 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop search' }));
    await act(async () => { resolve({ status: 'found', attempts: 1, block: { ...sampleChain()[0], data: 'A stale completed search.' } }); });
    expect(screen.getByLabelText('Block 1 data').value).toBe(original);
    expect(onLessonEvent).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toContain('Stopped after 1 attempts');
  });

  it('stops before the first hash and leaves the stored block alone', async () => {
    vi.useFakeTimers();
    vi.mocked(remineBlock).mockImplementation((await vi.importActual('../lib/chainLab')).remineBlock);
    render(<ChainLab onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Re-mine Block 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop search' }));
    await act(async () => { await vi.runAllTimersAsync(); });
    expect(screen.getByRole('status').textContent).toContain('Stopped after 0 attempts');
    expect(screen.getByText('Toy chain consistent')).toBeTruthy();
  });
  it('explains re-mining in a hint bubble', () => {
    render(<ChainLab onClose={() => {}} />);
    expect(screen.getByRole('button', { name: 'Re-mine Block 2' }).closest('[data-hint]').getAttribute('data-hint'))
      .toContain('Search nonces from 0 until Block 2’s hash starts with a zero');
  });
});
