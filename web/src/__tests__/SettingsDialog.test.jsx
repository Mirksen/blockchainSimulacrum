// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsDialog } from '../components/workbench/SettingsDialog';
import { setLanguage } from '../i18n.js';

beforeEach(() => {
  // jsdom has no native dialog methods; browser checks cover the real modal.
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
});
afterEach(cleanup);

const renderDialog = (props = {}) => {
  const handlers = {
    onClose: vi.fn(), onCoinName: vi.fn(), onDifficulty: vi.fn(), onHalvingInterval: vi.fn(), onTargetBlockTime: vi.fn(),
  };
  render(<SettingsDialog open stepByStep coinName="testCoin" difficulty={2} halvingInterval={10} targetBlockTime={10} busy={false}
    {...handlers} {...props} />);
  return handlers;
};

describe('SettingsDialog', () => {
  it('lets the first digit be incomplete and commits a whole interval only on Enter or blur', () => {
    const { onHalvingInterval } = renderDialog({ halvingInterval: 21 });
    const field = screen.getByLabelText('Halving interval');
    const type = value => fireEvent.change(field, { target: { value } });
    field.focus();
    type('1');
    expect(field.value).toBe('1');
    expect(screen.getByRole('alert').textContent).toContain('2 to 100');
    type('15');
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(field.value).toBe('21');
    for (const invalid of ['', '1', '2.5', '101']) {
      type(invalid);
      fireEvent.blur(field);
      expect(field.value).toBe(invalid);
      expect(field.getAttribute('aria-invalid')).toBe('true');
    }
    expect(onHalvingInterval).not.toHaveBeenCalled();
    field.focus();
    for (const value of ['1', '10', '100']) type(value);
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onHalvingInterval.mock.calls).toEqual([[100]]);
  });

  it('keeps invalid numbers on blur and focuses the first error on Done until corrected', () => {
    const { onClose, onTargetBlockTime, onHalvingInterval } = renderDialog();
    const seconds = screen.getByLabelText('Target block time');
    const interval = screen.getByLabelText('Halving interval');
    const done = screen.getByRole('button', { name: 'Done' });
    for (const field of [seconds, interval]) {
      fireEvent.change(field, { target: { value: '999' } });
      fireEvent.blur(field);
      expect(field.value).toBe('999');
      expect(document.getElementById(field.getAttribute('aria-describedby')).getAttribute('role')).toBe('alert');
    }
    fireEvent.click(done);
    expect(document.activeElement).toBe(seconds);
    expect(onClose).not.toHaveBeenCalled();
    expect(onTargetBlockTime).not.toHaveBeenCalled();
    expect(onHalvingInterval).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('1 min'));
    expect(onTargetBlockTime.mock.calls).toEqual([[60]]);
    fireEvent.click(done);
    expect(document.activeElement).toBe(interval);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.change(interval, { target: { value: '15' } });
    fireEvent.keyDown(interval, { key: 'Enter' });
    expect(onHalvingInterval.mock.calls).toEqual([[15]]);
    fireEvent.click(done);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('keeps a blank coin name local and allows Escape, correction or explicit dismissal', () => {
    const { onClose, onCoinName } = renderDialog();
    const name = screen.getByLabelText('Coin name');
    for (const value of ['', '   ']) {
      fireEvent.change(name, { target: { value } });
      fireEvent.blur(name);
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(document.activeElement).toBe(name);
      expect(name.value).toBe(value);
      expect(screen.getByRole('alert').textContent).toBe('Enter a coin name.');
    }
    expect(onClose).not.toHaveBeenCalled();
    expect(onCoinName).not.toHaveBeenCalled();
    fireEvent.keyDown(name, { key: 'Escape' });
    expect(name.value).toBe('testCoin');
    fireEvent.change(name, { target: { value: '' } });
    fireEvent.change(name, { target: { value: 'My coin' } });
    expect(onCoinName.mock.calls).toEqual([['My coin']]);
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(name, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close settings' }));
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('allows Done with an untouched factory interval outside the editable range', () => {
    const { onClose, onHalvingInterval } = renderDialog({ halvingInterval: 210000 });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onHalvingInterval).not.toHaveBeenCalled();
  });

  it('renders nothing while closed', () => {
    const { container } = render(<SettingsDialog open={false} coinName="testCoin" difficulty={2} halvingInterval={10} targetBlockTime={10} />);
    expect(container.innerHTML).toBe('');
  });

  it('shows the experiment settings with their labels, units and help text', () => {
    renderDialog();
    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeTruthy();
    expect(screen.getByLabelText('Coin name').value).toBe('testCoin');
    expect(screen.getByLabelText('Mining difficulty').value).toBe('2');
    expect(screen.getByLabelText('Halving interval').value).toBe('10');
    expect(screen.getByLabelText('Target block time').value).toBe('10');
    expect(screen.getByText('2 leading zeros')).toBeTruthy();
    expect(screen.getByText('blocks')).toBeTruthy();
    expect(screen.getByText('seconds')).toBeTruthy();
    expect(screen.getByLabelText('Target block time').dataset.hint).toContain('1–600 seconds');
    expect(screen.getByText('10 min').dataset.hint).toContain('Bitcoin');
    expect(screen.queryByText(/· virtual|speech input|Choose a preset/)).toBeNull();
  });

  it('keeps presets and custom seconds together in Panorama without a second difficulty control', () => {
    const handlers = renderDialog({ stepByStep: false });
    expect(screen.queryByLabelText('Mining difficulty')).toBeNull();
    expect(screen.getByText('10 s').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByText('10 min'));
    expect(handlers.onTargetBlockTime).toHaveBeenCalledWith(600);
    const field = screen.getByLabelText('Target block time');
    fireEvent.change(field, { target: { value: '601' } });
    fireEvent.blur(field);
    expect(handlers.onTargetBlockTime).toHaveBeenCalledTimes(1);
  });

  // The keypad of a phone follows its region, and Safari made 75 of 7,5 in its own number field.
  it.each([['en', '7,5', '7.5'], ['en', '7.5', '7.5'], ['de', '7,5', '7,5'], ['de', '7.5', '7,5']])('takes a block time on the page in %s typed as %s', async (language, typed, shown) => {
    const handlers = renderDialog({ stepByStep: false });
    const field = /** @type {HTMLInputElement} */ (document.querySelector('#block-seconds'));
    try {
      await act(() => setLanguage(language, false));
      expect([field.type, field.inputMode]).toEqual(['text', 'decimal']);
      for (const refused of ['', '0', '601', '7.5.1', '1e2', '0x10', 'abc']) {
        fireEvent.change(field, { target: { value: refused } });
        fireEvent.blur(field);
        expect(field.getAttribute('aria-invalid'), refused).toBe('true');
      }
      expect(handlers.onTargetBlockTime).not.toHaveBeenCalled();
      fireEvent.change(field, { target: { value: typed } });
      expect(field.value).toBe(shown);
      fireEvent.blur(field);
      expect(handlers.onTargetBlockTime).toHaveBeenCalledExactlyOnceWith(7.5);
    } finally { await act(() => setLanguage('en', false)); }
  });

  it('offers fixed challenges beside the block time and returns to the adjustment with Auto', () => {
    const onResume = vi.fn();
    const handlers = renderDialog({ stepByStep: false, difficulty: 4, onResume });
    const key = name => within(screen.getByRole('group', { name: 'Leading zeros' })).getByRole('button', { name });
    expect(key('Auto').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Auto follows the target time. A number fixes the goal.')).toBeTruthy();
    fireEvent.click(key('Auto'));
    expect(onResume).not.toHaveBeenCalled();
    fireEvent.click(key('7'));
    expect(handlers.onDifficulty).toHaveBeenCalledWith(7, { source: 'challenge' });
    cleanup();
    renderDialog({ stepByStep: false, difficulty: 7, challenge: true, onResume });
    expect(key('7').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('About 268,435,456 attempts on average.')).toBeTruthy();
    expect(screen.getByLabelText('Target block time').disabled).toBe(true);
    fireEvent.click(key('Auto'));
    expect(onResume).toHaveBeenCalledOnce();
    cleanup();
    renderDialog({ stepByStep: false, busy: true });
    expect(key('6').disabled).toBe(true);
    cleanup();
    renderDialog({ stepByStep: false, chainValid: false });
    expect(key('6').disabled).toBe(true);
    expect(screen.getByText('Paused while the chain is invalid')).toBeTruthy();
  });

  it('names the difficulty it previews until the pointer or the focus leaves', () => {
    renderDialog({ stepByStep: false, difficulty: 7, challenge: true });
    const key = name => within(screen.getByRole('group', { name: 'Leading zeros' })).getByRole('button', { name });
    const estimate = document.getElementById(key('10').getAttribute('aria-describedby'));
    const active = 'About 268,435,456 attempts on average.';
    const preview = 'Preview 10 · About 1,099,511,627,776 attempts on average.';
    expect(estimate.textContent).toBe(active);
    act(() => key('10').focus());
    expect(estimate.textContent).toBe(preview);
    act(() => key('7').focus());
    expect(estimate.textContent, 'the active difficulty is no preview').toBe(active);
    fireEvent.pointerEnter(key('10'));
    expect(estimate.textContent).toBe(preview);
    expect(key('7').getAttribute('aria-pressed')).toBe('true');
    fireEvent.pointerLeave(key('10'));
    expect(estimate.textContent).toBe(active);
    expect(estimate.closest('[aria-live], [role="status"], [role="alert"]'), 'hovering announces nothing').toBeNull();
  });

  it('shows the challenge in Step by step only while one is active', () => {
    renderDialog();
    expect(screen.queryByRole('group', { name: 'Leading zeros' })).toBeNull();
    cleanup();
    renderDialog({ challenge: true, difficulty: 6 });
    expect(screen.getByRole('group', { name: 'Leading zeros' })).toBeTruthy();
    expect(screen.queryByLabelText('Mining difficulty')).toBeNull();
  });

  it('allows ten leading zeros and explains how to stop expensive mining', () => {
    const handlers = renderDialog({ difficulty: 10 });
    const slider = screen.getByLabelText('Mining difficulty');
    expect(slider.min).toBe('1');
    expect(slider.max).toBe('10');
    expect(slider.value).toBe('10');
    expect(screen.getByText('10 leading zeros')).toBeTruthy();
    expect(screen.getByText(/Select Pause to stop mining/)).toBeTruthy();
    fireEvent.change(slider, { target: { value: '9' } });
    expect(handlers.onDifficulty).toHaveBeenCalledWith(9);
  });

  it('hands every change to its callback', () => {
    const handlers = renderDialog();
    fireEvent.change(screen.getByLabelText('Coin name'), { target: { value: 'labCoin' } });
    expect(handlers.onCoinName).toHaveBeenCalledWith('labCoin');
    fireEvent.change(screen.getByLabelText('Mining difficulty'), { target: { value: '3' } });
    expect(handlers.onDifficulty).toHaveBeenCalledWith(3);
    fireEvent.change(screen.getByLabelText('Halving interval'), { target: { value: '20' } });
    expect(handlers.onHalvingInterval).not.toHaveBeenCalled();
    fireEvent.blur(screen.getByLabelText('Halving interval'));
    expect(handlers.onHalvingInterval).toHaveBeenCalledWith(20);
    fireEvent.change(screen.getByLabelText('Target block time'), { target: { value: '15' } });
    fireEvent.blur(screen.getByLabelText('Target block time'));
    expect(handlers.onTargetBlockTime).toHaveBeenCalledWith(15);
    fireEvent.change(screen.getByLabelText('Target block time'), { target: { value: '90' } });
    fireEvent.blur(screen.getByLabelText('Target block time'));
    expect(handlers.onTargetBlockTime).toHaveBeenLastCalledWith(90);
  });

  it('locks the mining settings while busy and keeps the coin name editable', () => {
    renderDialog({ busy: true });
    expect(screen.getByLabelText('Mining difficulty').disabled).toBe(true);
    expect(screen.getByLabelText('Halving interval').disabled).toBe(true);
    expect(screen.getByLabelText('Target block time').disabled).toBe(true);
    expect(screen.getByLabelText('Coin name').disabled).toBe(false);
    expect(screen.getByRole('status').textContent).toMatch(/when it stops/);
  });

  it('closes through Done, the close button and Escape', () => {
    const { onClose } = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close settings' }));
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
