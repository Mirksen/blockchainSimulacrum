// @vitest-environment jsdom
import { createHash } from 'node:crypto';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import './fixtures/patience';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HashLab } from '../components/HashLab';
import { LAB_HINTS } from '../lib/hints/labs';

const digest = text => createHash('sha256').update(text).digest('hex');
const fingerprint = () => screen.getByRole('img', { name: /^SHA-256 hash:/ }).getAttribute('aria-label').slice(14);
const click = name => fireEvent.click(screen.getByRole('button', { name }));
const edit = text => fireEvent.change(screen.getByLabelText('Your text'), { target: { value: text } });
function manualMatch() {
  let text = 'Learner A';
  for (let number = 1; !digest(text).startsWith('0'); number++) text = `Learner A ${number}`;
  edit(text);
  return text;
}
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('plain text hashing and manual mining', () => {
  it('hashes exactly the visible text with single SHA-256, including whitespace and Unicode', () => {
    render(<HashLab />);
    expect(fingerprint()).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    edit('abc');
    expect(fingerprint()).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    for (const text of ['abc ', 'abc\n', 'Lerntext 🚀', 'a'.repeat(1000)]) {
      edit(text);
      expect(fingerprint()).toBe(digest(text));
    }
    edit('abc');
    expect(fingerprint()).toBe(digest('abc'));
    expect(screen.queryByLabelText(/Nonce/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try automatically' })).toBeNull();
  });

  it('suggests a neutral word instead of the name of the learner, and keeps what was typed', () => {
    const { container } = render(<HashLab />);
    const input = screen.getByLabelText('Your text');
    expect(input.placeholder).toBe('e.g. Hello');
    expect(container.textContent).toContain('Hello 1, Hello 2, Hello 3');
    expect(LAB_HINTS['lab.text.nonce'].text).toContain('Hello 1, Hello 2, Hello 3');
    expect(`${container.textContent}${LAB_HINTS['lab.text.nonce'].text}`).not.toMatch(/your name/i);
    edit('A learner text');
    expect(input.value).toBe('A learner text');
  });

  it('pairs the live print with all 64 characters, even after the first proof is saved', async () => {
    render(<HashLab />);
    const first = manualMatch();
    for (const text of [first, 'abc', '']) {
      edit(text);
      const hash = digest(text);
      const grid = screen.getByRole('img', { name: `SHA-256 hash: ${hash}` });
      expect(grid.textContent).toBe(hash);
      const print = await screen.findByLabelText(`Drawn fingerprint of the hash starting ${hash.slice(0, 8)}`);
      expect(grid.closest('.hash-lab-readout').contains(print)).toBe(true);
    }
  });

  it('reveals the explanation only after a manual match and continues explicitly', () => {
    render(<HashLab />);
    edit('abc');
    expect(screen.queryByRole('heading', { name: 'You mined by hand' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Your challenge' })).toBeTruthy();
    const text = manualMatch();
    expect(screen.getByRole('heading', { name: 'You mined by hand' })).toBeTruthy();
    expect(fingerprint()).toBe(digest(text));
    // The free experiment: no mission lesson, no coach ring, one way on.
    expect(document.querySelector('[data-coach-target]')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Your challenge' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Continue to block mining' })).toHaveLength(1);
    // Restoring or editing text preserves the actual first proof, without faking a new match.
    edit('abc');
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByText(digest(text))).toBeTruthy();
    const scroll = vi.fn();
    vi.stubGlobal('scrollY', 900);
    vi.stubGlobal('scrollTo', scroll);
    click('Continue to block mining');
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Which number gives you two leading zeros?' }));
    expect(scroll).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
    expect(screen.getByText('Double SHA-256 fingerprint')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'You mined by hand' })).toBeNull();
  });

  it('keeps both drafts and targets across tabs, with a separate reset for each', () => {
    render(<HashLab />);
    const proof = manualMatch();
    edit('Test 123');
    click('00000 · Five zeros');
    click('Block header');
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'My message' } });
    fireEvent.change(screen.getByLabelText('Nonce'), { target: { value: '42' } });
    click('000 · Three zeros');
    click('Text');
    expect(screen.getByLabelText('Your text').value).toBe('Test 123');
    expect(screen.getByText(proof)).toBeTruthy();
    expect(screen.getByRole('button', { name: '00000 · Five zeros', pressed: true })).toBeTruthy();
    click('Reset text experiment');
    click('Block header');
    expect(screen.getByLabelText('Message').value).toBe('My message');
    expect(screen.getByLabelText('Nonce').value).toBe('42');
    expect(screen.getByRole('button', { name: '000 · Three zeros', pressed: true })).toBeTruthy();
    click('Text');
    expect(screen.getByLabelText('Your text').value).toBe('');
    expect(screen.queryByRole('region', { name: 'Your first proof of work' })).toBeNull();
    edit('Another draft');
    click('Continue to block mining');
    click('Reset lab');
    expect(screen.getByLabelText('Nonce').value).toBe('0');
    click('Text');
    expect(screen.getByLabelText('Your text').value).toBe('Another draft');
  });

  it('stops the header search on switching back to text and keeps its last displayed nonce', async () => {
    vi.useFakeTimers();
    render(<HashLab />);
    click('Block header');
    click('Find a nonce');
    await act(async () => { vi.advanceTimersToNextTimer(); });
    expect(screen.getByLabelText('Nonce').value).toBe('99');
    click('Text');
    await act(async () => { await vi.runAllTimersAsync(); });
    click('Block header');
    expect(screen.getByLabelText('Nonce').value).toBe('99');
    expect(screen.getByRole('status').textContent).toContain('Stopped after 100 attempts');
    expect(screen.getByRole('button', { name: 'Find a nonce' })).toBeTruthy();
  });

  it('counts new texts immediately, announces the latest miss after a pause and resets both', () => {
    vi.useFakeTimers();
    render(<HashLab />);
    const latest = `2 tries · The hash starts with ${digest('Hallo 1')[0]}. You need 0.`;
    edit('Hallo 1');
    expect(screen.getByText(/^1 try ·/)).toBeTruthy();
    click('Number +1');
    expect(screen.getByLabelText('Your text').value).toBe('Hallo 2');
    expect(fingerprint()).toBe(digest('Hallo 2'));
    act(() => vi.advanceTimersByTime(300));
    edit('Hallo 1');
    expect(screen.getByText(latest)).toBeTruthy();
    expect(screen.getByText(/16 tries on average. It can take longer/)).toBeTruthy();
    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByRole('status').textContent).toBe('');
    act(() => vi.advanceTimersByTime(100));
    expect(screen.getByRole('status').textContent).toBe(latest);
    edit('');
    edit('Hallo 2');
    expect(screen.getByText(/^2 tries ·/)).toBeTruthy();
    click('Reset text experiment');
    click('Try Hello 1');
    expect(screen.getByLabelText('Your text').value).toBe('Hello 1');
    expect(screen.getByText(/^1 try ·/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try automatically' })).toBeNull();
  });

  it('keeps the prefix and padding, avoiding lost digits or an overlong input', () => {
    render(<HashLab />);
    const input = screen.getByLabelText('Your text');
    edit('hello ');
    click('Append 1');
    expect(input.value).toBe('hello 1');
    edit('copy 009');
    click('Number +1');
    expect(input.value).toBe('copy 010');
    edit('copy 999999999999999999');
    click('Number +1');
    expect(input.value).toBe('copy 1000000000000000000');
    edit('9'.repeat(input.maxLength));
    expect(screen.getByRole('button', { name: 'Number +1' }).disabled).toBe(true);
  });

  it('connects the two examples without inserting the text or its number in the header', () => {
    render(<HashLab />);
    edit('Hallo 16');
    click('Block header');
    expect(screen.getByText(/The number at the end of the text has its own field/)).toBeTruthy();
    expect(screen.getByLabelText('Message').value).toBe('Hello, block.');
    expect(screen.getByLabelText('Nonce').value).toBe('0');
    click('0 · One zero');
    expect(screen.getByRole('heading', { name: 'Which number gives you one leading zero?' })).toBeTruthy();
    click('000 · Three zeros');
    expect(screen.getByRole('heading', { name: 'Which number gives you three leading zeros?' })).toBeTruthy();
    click('Text');
    expect(screen.getByLabelText('Your text').value).toBe('Hallo 16');
  });

  it('counts the distinct texts hashed by hand and names the try that found the proof', () => {
    render(<HashLab />);
    const misses = ['Learner B', 'Learner B 1', 'Learner B 2', 'Learner B 3'].filter(text => !digest(text).startsWith('0'));
    expect(misses).toHaveLength(4);
    for (const text of misses) edit(text);
    // Repeats and an empty field are no new tries.
    edit(misses[0]);
    edit('');
    edit(misses[1]);
    let text = 'Learner B 4';
    for (let number = 5; !digest(text).startsWith('0'); number++) text = `Learner B ${number}`;
    edit(text);
    const proof = screen.getByRole('region', { name: 'Your first proof of work' });
    expect(proof.textContent).toContain('Found on try 5.');
    expect(proof.textContent).not.toContain('lucky');
  });

  it.each([1, 2, 3])('calls a find on try %i a lucky roll', tries => {
    render(<HashLab />);
    let text = 'Learner A';
    for (let number = 1; !digest(text).startsWith('0'); number++) text = `Learner A ${number}`;
    const misses = ['abc', 'abcd'].slice(0, tries - 1);
    for (const miss of misses) {
      expect(digest(miss).startsWith('0')).toBe(false);
      edit(miss);
    }
    edit(text);
    const proof = screen.getByRole('region', { name: 'Your first proof of work' });
    expect(proof.textContent).toContain(`Found on try ${tries}. That was a lucky roll: on average it takes 16 tries.`);
  });

  it('keeps the try of the first proof and counts again after Reset', () => {
    render(<HashLab />);
    const first = manualMatch();
    edit('abc');
    edit(first);
    expect(screen.getByRole('region', { name: 'Your first proof of work' }).textContent).toContain('Found on try 1.');
    fireEvent.click(screen.getByRole('button', { name: 'Reset text experiment' }));
    edit('abc');
    edit('abcd');
    edit('abcde');
    expect(digest('abcde').startsWith('0')).toBe(false);
    manualMatch();
    const proof = screen.getByRole('region', { name: 'Your first proof of work' });
    expect(proof.textContent).toContain('Found on try 4.');
    expect(proof.textContent).not.toContain('lucky');
  });

  it('changes only the target for two zeros, then finds an independently verifiable match', async () => {
    vi.useFakeTimers();
    render(<HashLab />);
    const text = manualMatch();
    const before = fingerprint();
    fireEvent.click(screen.getByRole('button', { name: '00 · Two zeros' }));
    expect(fingerprint()).toBe(before);
    expect(screen.getByLabelText('Your text').value).toBe(text);
    fireEvent.click(screen.getByRole('button', { name: 'Try automatically' }));
    await act(async () => { await vi.runAllTimersAsync(); });
    const found = screen.getByLabelText('Your text').value;
    expect(found).toMatch(/^Learner A \d+$/);
    expect(fingerprint()).toBe(digest(found));
    expect(fingerprint().startsWith('00')).toBe(true);
    const number = Number(found.split(' ').at(-1));
    expect(screen.getByRole('status').textContent).toContain(`${number.toLocaleString()} attempts`);
    // Verify the computer really stopped at the first matching number.
    for (let n = 1; n < number; n++) expect(digest(`Learner A ${n}`).startsWith('00')).toBe(false);
  });

  it('shows the cost and required digits for each text target without changing the proof', () => {
    render(<HashLab />);
    const first = manualMatch();
    const names = ['0 · One zero', '00 · Two zeros', '000 · Three zeros', '0000 · Four zeros', '00000 · Five zeros'];
    for (const [index, name] of names.entries()) {
      const button = screen.getByRole('button', { name });
      fireEvent.click(button);
      expect(button.getAttribute('aria-pressed')).toBe('true');
      expect(button.textContent).toBe('0'.repeat(index + 1));
      expect(document.querySelectorAll('.hash-lab-required')).toHaveLength(index + 1);
      expect(screen.getByText(`This takes ${(16 ** (index + 1)).toLocaleString('en-US')} tries on average.`)).toBeTruthy();
      expect(fingerprint()).toBe(digest(first));
    }
    expect(screen.getByRole('button', { name: 'Try automatically' }).getAttribute('data-hint')).toContain('8,388,608');
  });

  it.each(['edit', 'reset', 'stop', 'target', 'headers', 'unmount'])('cancels pending automation on %s', async action => {
    vi.useFakeTimers();
    const view = render(<HashLab />);
    const first = manualMatch();
    fireEvent.click(screen.getByRole('button', { name: '00 · Two zeros' }));
    fireEvent.click(screen.getByRole('button', { name: 'Try automatically' }));
    if (action === 'target') fireEvent.click(screen.getByRole('button', { name: '00000 · Five zeros' }));
    if (action === 'edit') edit('replacement');
    if (action === 'reset') fireEvent.click(screen.getByRole('button', { name: 'Reset text experiment' }));
    if (action === 'stop') fireEvent.click(screen.getByRole('button', { name: 'Stop trying' }));
    if (action === 'headers') fireEvent.click(screen.getByRole('button', { name: 'Continue to block mining' }));
    if (action === 'unmount') view.unmount();
    await act(async () => { await vi.runAllTimersAsync(); });
    if (action === 'target') expect(screen.getByRole('status').textContent).toContain('00000');
    if (action === 'edit') expect(fingerprint()).toBe(digest('replacement'));
    if (action === 'reset') {
      expect(fingerprint()).toBe(digest(''));
      expect(screen.queryByRole('region', { name: 'Your first proof of work' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Try automatically' })).toBeNull();
    }
    if (action === 'stop') expect(screen.getByRole('status').textContent).toContain('Stopped after 0 attempts');
    if (action === 'headers') {
      expect(screen.getByText('Double SHA-256 fingerprint')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Text' }));
      expect(fingerprint()).toBe(digest(first));
      expect(screen.getByRole('status').textContent).toContain('Stopped after 0 attempts');
      expect(screen.getByRole('button', { name: 'Try automatically' })).toBeTruthy();
    }
    if (action === 'unmount') expect(screen.queryByRole('status')).toBeNull();
  });
});
