// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import './fixtures/patience';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChainLab } from '../components/ChainLab';
import { remineBlock, sampleChain } from '../lib/chainLab';
import { initialProgress, MISSIONS, reduce } from '../lib/missions';

vi.mock('../lib/chainLab', async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, remineBlock: vi.fn(actual.remineBlock) };
});
beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.mocked(remineBlock).mockReset(); });
const card = number => screen.getByRole('article', { name: `Block ${number}` });
const mine = async number => {
  fireEvent.click(screen.getByRole('button', { name: `Re-mine Block ${number}`, exact: true }));
  await act(async () => { await vi.runAllTimersAsync(); });
};

// The nonce, the four checks and the header bytes live behind the housing.
const lookInside = number => fireEvent.click(screen.getByRole('button', { name: `Look inside Block ${number}` }));
const closeInspector = () => fireEvent.click(screen.getByRole('button', { name: 'Close block' }));
function checksOf(number) {
  lookInside(number);
  const texts = within(screen.getByRole('list', { name: `Block ${number} checks` })).getAllByRole('listitem').map(item => item.textContent);
  closeInspector();
  return texts;
}
const trace = () => within(screen.getByRole('list', { name: 'Stored seals and links' })).getAllByRole('listitem');

describe('ChainLab interaction', () => {
  it('explains the current experiment on the select of a narrow screen', () => {
    render(<ChainLab freePlay />);
    const select = screen.getByRole('combobox', { name: 'Chain lab experiment' });
    const texts = [...select.options].map(({ value }) => {
      fireEvent.change(select, { target: { value } });
      const tab = document.querySelector('.stage-seg > [aria-pressed="true"]');
      expect(select.closest('[data-hint]').className).toBe('chain-lab-picker');
      expect(select.closest('[data-hint]').dataset).toMatchObject({ ...tab.dataset });
      return tab.dataset.hint;
    });
    expect(new Set(texts).size).toBe(6);
    expect(select.getAttribute('aria-label')).toBe('Chain lab experiment');
  });

  it('retains the six free experiments for one visit and resets only the chosen experiment', () => {
    const change = name => fireEvent.click(screen.getByRole('button', { name, exact: true }));
    const write = (name, value) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
    const { unmount } = render(<ChainLab freePlay />);
    write('Block 1 data', 'edited');
    change('Competing branches');
    write('Alternative hash power', '75');
    change('Prove a payment');
    write(/^Payment text of transaction/, 'my proof');
    change('Two nodes');
    const prediction = screen.getAllByRole('radio')[0];
    fireEvent.click(prediction);
    change('Double spend');
    change('Run one attempt');
    const result = screen.getByRole('status').textContent;
    change('Sign a payment');
    write('Demo payment text', 'my payment');
    change('Sign as Alice');
    const signature = screen.getByLabelText('Signature').value;
    expect(signature).not.toBe('');
    change('Change the past');
    expect(screen.getByLabelText('Block 1 data').value).toBe('edited');
    change('Reset chain lab');
    expect(screen.getByLabelText('Block 1 data').value).not.toBe('edited');
    change('Competing branches');
    expect(screen.getByRole('slider').value).toBe('75');
    change('Prove a payment');
    expect(screen.getByLabelText(/^Payment text of transaction/).value).toBe('my proof');
    change('Reset example');
    expect(screen.getByLabelText(/^Payment text of transaction/).value).not.toBe('my proof');
    change('Two nodes');
    expect(screen.getAllByRole('radio')[0].checked).toBe(true);
    change('Double spend');
    expect(screen.getByRole('status').textContent).toBe(result);
    expect(screen.getByRole('button', { name: 'Clear results' })).toBeTruthy();
    change('Sign a payment');
    expect(screen.getByLabelText('Demo payment text').value).toBe('my payment');
    expect(screen.getByLabelText('Signature').value).toBe(signature);
    expect(screen.queryByRole('slider')).toBeNull();
    unmount();
    render(<ChainLab experiment="keys" freePlay />);
    expect(screen.getByLabelText('Demo payment text').value).not.toBe('my payment');
    expect(screen.getByLabelText('Signature').value).toBe('');
  });

  it('keeps the experiment but dismisses its inspector across history navigation', () => {
    const { rerender } = render(<ChainLab freePlay experiment="nodes" />);
    const choice = screen.getAllByRole('radio')[0];
    fireEvent.click(choice);
    fireEvent.click(document.querySelector('.node-views .lab-block'));
    expect(screen.getByRole('dialog')).toBeTruthy();
    rerender(<ChainLab freePlay experiment="fork" />);
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(<ChainLab freePlay experiment="nodes" />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getAllByRole('radio')[0].checked).toBe(true);
  });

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
      expect(within(descendant).getByText('Invalid due to #1')).toBeTruthy();
      expect(descendant.querySelector('[data-lifted="false"] .block-stamp')).toBeTruthy();
      expect(descendant.querySelector('.stage-link').dataset.broken).toBe('false');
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
    fireEvent.click(screen.getByRole('button', { name: 'Change the past', exact: true }));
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
    fireEvent.click(screen.getByRole('button', { name: 'Change the past', exact: true }));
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
    expect(screen.getByText('Chain valid')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Block 1 data'), { target: { value: 'An edited parcel record.' } });
    expect(screen.getByText('Chain invalid')).toBeTruthy();
    expect(checksOf(1)).toContain('Hash does not match input');
    expect(checksOf(2)).toEqual(['Hash matches input', 'Stored hash meets target', 'Previous link matches', 'Earlier block invalid']);
    await mine(1);
    expect(within(trace()[0]).getByText('Re-sealed')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Block 2 still stores the old hash.');
    expect(checksOf(2)).toContain('Previous link does not match');
    expect(within(trace()[1]).getByText('Outdated link')).toBeTruthy();
    expect(trace()[1].querySelector('.stage-link').dataset.broken).toBe('true');
    expect(trace()[1].querySelector('.stage-block').dataset.lifted).toBe('false');
    expect(within(trace()[2]).getByText('Previous block invalid')).toBeTruthy();
    expect(Array.from(document.querySelectorAll('.btn-emphasized'))).toEqual([within(card(2)).getByRole('button', { name: 'Re-mine Block 2' })]);
    expect(checksOf(3)).toContain('Previous link matches');
    await mine(2);
    expect(screen.getByRole('status').textContent).toContain('Block 3 still points to the old version of Block 2.');
    expect(within(trace()[2]).getByText('Outdated link')).toBeTruthy();
    expect(checksOf(3)).toContain('Previous link does not match');
    await mine(3);
    expect(screen.getByText('Chain valid')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toMatch(/Block 3 re-mined in \d+ attempts?\. Your copy fits together again\. Other computers keep the valid original/);
  });

  it('says when a reverted edit brings the original chain back', () => {
    render(<ChainLab onClose={() => {}} />);
    const input = screen.getByLabelText('Block 1 data');
    const original = input.value;
    fireEvent.change(input, { target: { value: `${original}!` } });
    expect(screen.getByRole('status').textContent).toContain('Only the text in Block 1 changed.');
    fireEvent.change(input, { target: { value: original } });
    expect(screen.getByText('Chain valid')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('The original input is back, so every check passes again.');
  });

  it('does not describe multiple edits or an out-of-order repair as a single stale link', async () => {
    vi.useFakeTimers();
    vi.mocked(remineBlock).mockImplementation((await vi.importActual('../lib/chainLab')).remineBlock);
    render(<ChainLab />);
    fireEvent.change(screen.getByLabelText('Block 2 data'), { target: { value: 'Second' } });
    expect(screen.getByRole('status').textContent).toContain('Only the text in Block 2 changed.');
    expect(within(trace()[2]).getByText('Invalid due to #2')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Block 1 data'), { target: { value: 'First' } });
    expect(screen.getByRole('status').textContent).toContain('Input changed.');
    await mine(2);
    expect(screen.getByRole('status').textContent).toContain('Check Block 1 next.');
    expect(within(trace()[2]).getByText('Outdated link')).toBeTruthy();
    await mine(3);
    expect(screen.getByRole('status').textContent).toContain('An earlier block is still broken.');
  });

  it('explains invalid nonce input and restores the deterministic sample', () => {
    render(<ChainLab onClose={() => {}} />);
    lookInside(1);
    fireEvent.change(screen.getByLabelText('Block 1 nonce'), { target: { value: '1.5' } });
    expect(screen.getByRole('alert').textContent).toContain('whole number');
    expect(within(trace()[0]).getByText('Invalid nonce')).toBeTruthy();
    expect(trace()[0].querySelector('.stage-block').dataset.lifted).toBe('false');
    closeInspector();
    // Re-mining starts from nonce 0, so it repairs the block instead of being blocked by the bad input.
    expect(screen.getByRole('button', { name: 'Re-mine Block 1' }).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Reset chain lab' }));
    lookInside(1);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByLabelText('Block 1 nonce').value).toBe(String(sampleChain()[0].nonce));
    expect(screen.getByText('Chain valid')).toBeTruthy();
  });

  it.each(['edit', 'reset', 'switch', 'unmount'])('invalidates a pending result on %s', async action => {
    let resolve;
    let signal;
    vi.mocked(remineBlock).mockImplementation((_blocks, _index, options) => {
      signal = options.signal;
      return new Promise(done => { resolve = done; });
    });
    const view = render(<ChainLab onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Re-mine Block 1', exact: true }));
    if (action === 'edit') fireEvent.change(screen.getByLabelText('Block 1 data'), { target: { value: 'A later edit.' } });
    if (action === 'reset') fireEvent.click(screen.getByRole('button', { name: 'Reset chain lab' }));
    if (action === 'switch') fireEvent.click(screen.getByRole('button', { name: 'Two nodes', exact: true }));
    if (action === 'unmount') view.unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => { resolve({ status: 'found', attempts: 1, block: { ...sampleChain()[0], data: 'Stale result' } }); });
    if (action === 'switch') fireEvent.click(screen.getByRole('button', { name: 'Change the past', exact: true }));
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
    expect(screen.getByRole('status').textContent).toContain('Stopped after 1 attempt');
  });

  it('stops before the first hash and leaves the stored block alone', async () => {
    vi.useFakeTimers();
    vi.mocked(remineBlock).mockImplementation((await vi.importActual('../lib/chainLab')).remineBlock);
    render(<ChainLab onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Re-mine Block 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop search' }));
    await act(async () => { await vi.runAllTimersAsync(); });
    expect(screen.getByRole('status').textContent).toContain('Stopped after 0 attempts');
    expect(screen.getByText('Chain valid')).toBeTruthy();
  });
  it('explains re-mining in a hint bubble', () => {
    render(<ChainLab onClose={() => {}} />);
    expect(screen.getByRole('button', { name: 'Re-mine Block 2' }).closest('[data-hint]').getAttribute('data-hint'))
      .toContain('Search nonces from 0 until Block 2’s hash starts with a zero');
  });
});
