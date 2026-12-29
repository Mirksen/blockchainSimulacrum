// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MinerDrawer, ZeroHistogram } from '../components/workbench/MinerDetails';
import { duration } from '../components/workbench/minerDetailsModel';
import { bitsOfZeros } from '../../../shared/bitcoin-block.mjs';

afterEach(cleanup);

const miners = [{ name: 'Hal', hashpower: 60, publicKey: 'synthetic-key-hal' }, { name: 'Dorian', hashpower: 20 }, { name: 'Laszlo', hashpower: 20 }];
// 76 synthetic header bytes: version 2, previous hash and merkle root of repeated bytes, time, bits.
const HEADER = `02000000${'11'.repeat(32)}${'22'.repeat(32)}00e1f505ffff0f20`;
const progress = {
  nonce: 4242, hash: '0f00aa', iterations: 3000, elapsedMs: 1500, header: HEADER,
  stream: [{ nonce: 4241, hash: '0a00bb', zeros: 1 }, { nonce: 4242, hash: `00f0aa${'0'.repeat(58)}`, zeros: 2 }],
  best: { nonce: 17, hash: '000abc', zeros: 3 }, zeroCounts: [2800, 180, 18, 2, 0, 0, 0, 0, 0]
};
const drawer = (props = {}) => render(<MinerDrawer miner={miners[0]} miners={miners} progress={progress} difficulty={3} bits={bitsOfZeros(3)}
  isMining winner={null} luck={{ races: 0, perMiner: {} }} slowMotion={false} onSlowMotion={vi.fn()} onShare={vi.fn()}
  onOpenForkLab={vi.fn()} onClose={vi.fn()} {...props} />);

describe('MinerDrawer', () => {
  it('shows the share, the rate and what a block takes alone', () => {
    drawer();
    const aside = screen.getByRole('complementary', { name: 'Hal' });
    expect(within(aside).getByRole('slider', { name: "Hal's share of the hashpower" }).value).toBe('60');
    expect(aside.textContent).toContain('Adjusts the other miners’ shares proportionally: Dorian 20% · Laszlo 20%');
    // 3,000 attempts in 1.5 s; difficulty 3 needs 4,096 attempts on average.
    expect(aside.textContent).toContain('Attempts per second2,000');
    expect(aside.textContent).toContain('Chance to find the next block60%');
    expect(aside.textContent).toContain('Expected time to find a block2.0\u00a0s');
    const close = within(aside).getByRole('button', { name: 'Close miner details' });
    expect(document.activeElement).toBe(close);
    expect(close.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    expect(close.textContent).toBe('');
  });

  it('edits the session name in the drawer between races, on Enter or blur', () => {
    const onRename = vi.fn(() => ({ ok: true }));
    drawer({ isMining: false, onRename });
    const field = screen.getByRole('textbox', { name: 'Name' });
    expect(field.value).toBe('Hal');
    fireEvent.blur(field);
    expect(onRename).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: ' Quill ' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onRename).toHaveBeenCalledExactlyOnceWith('Hal', 'Quill');
    fireEvent.change(field, { target: { value: 'Minas' } });
    fireEvent.blur(field);
    expect(onRename).toHaveBeenLastCalledWith('Hal', 'Minas');
  });

  it('keeps the draft, selection and frozen attempts when docking and undocking', () => {
    const query = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal('matchMedia', () => query);
    const prototype = HTMLDialogElement.prototype;
    const original = Object.getOwnPropertyDescriptors(prototype);
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() {
      this.opener = document.activeElement;
      this.open = true;
      this.querySelector('button').focus();
    } });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() {
      this.open = false;
      this.opener.focus();
    } });
    const resize = matches => act(() => {
      query.matches = matches;
      query.dispatchEvent(new Event('change'));
    });
    const onRename = vi.fn(() => ({ ok: true }));
    const props = { miner: miners[0], miners, difficulty: 3, bits: bitsOfZeros(3), isMining: false, onRename, onClose: vi.fn() };
    const field = () => screen.getByRole('textbox', { name: 'Name' });
    try {
      const { rerender } = drawer(props);
      fireEvent.click(screen.getByRole('button', { name: 'Freeze' }));
      field().focus();
      fireEvent.change(field(), { target: { value: 'Mira' } });
      field().setSelectionRange(1, 3);
      rerender(<MinerDrawer {...props} progress={{ ...progress, stream: [] }} />);
      for (const narrow of [true, false]) {
        resize(narrow);
        expect(Boolean(screen.queryByRole('dialog', { name: 'Hal' }))).toBe(narrow);
        expect(field().value).toBe('Mira');
        expect(document.activeElement).toBe(field());
        expect([field().selectionStart, field().selectionEnd]).toEqual([1, 3]);
        expect(onRename).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: 'Resume' }).getAttribute('aria-pressed')).toBe('true');
        expect(within(screen.getByRole('table')).getByText('4,242')).toBeTruthy();
      }
      fireEvent.keyDown(field(), { key: 'Enter' });
      expect(onRename).toHaveBeenCalledExactlyOnceWith('Hal', 'Mira');
      fireEvent.change(field(), { target: { value: 'Unconfirmed' } });
      rerender(<MinerDrawer {...props} miner={{ ...miners[1], publicKey: 'synthetic-key-dorian' }} />);
      expect(field().value).toBe('Dorian');
      expect(screen.getByRole('button', { name: 'Freeze' }).getAttribute('aria-pressed')).toBe('false');
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close miner details' }));
    } finally {
      vi.unstubAllGlobals();
      for (const method of ['showModal', 'close']) {
        if (original[method]) Object.defineProperty(prototype, method, original[method]);
        else delete prototype[method];
      }
    }
  });

  it('keeps a refused rename editable and describes its error', () => {
    const onRename = vi.fn(() => ({ ok: false, error: 'A wallet named Dorian already exists.' }));
    drawer({ isMining: false, onRename });
    const field = screen.getByRole('textbox', { name: 'Name' });
    fireEvent.change(field, { target: { value: 'dorian' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onRename).toHaveBeenCalledWith('Hal', 'dorian');
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('A participant named Dorian already exists.');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(field.getAttribute('aria-describedby')).toBe(alert.id);
    fireEvent.change(field, { target: { value: 'Quill' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('allows live share changes without offering a rename, even before a rate is measured', () => {
    const onShare = vi.fn();
    const others = [{ name: 'Minas', hashpower: 3 }, { name: 'Lars', hashpower: 4 }];
    const miner = { name: 'Hal', hashpower: 5 };
    drawer({ miner, miners: [miner, ...others], progress: null, onShare, onRename: vi.fn() });
    expect(screen.queryByRole('textbox')).toBeNull();
    const slider = screen.getByRole('slider');
    expect([slider.min, slider.max, slider.value]).toEqual(['5', '90', '42']);
    expect(slider.getAttribute('aria-valuetext')).toBe('42%, 42% chance to find the next block');
    expect(screen.getByText(/Minas 25% · Lars 33%/)).toBeTruthy();
    fireEvent.change(slider, { target: { value: '70' } });
    expect(onShare).toHaveBeenCalledWith('Hal', 70);
  });

  it('takes the time estimate from the exact target, not from its whole zeros', () => {
    // 000fffff… asks for 4,096 attempts, 0001ffff… for about 8 times as many: both start with 000.
    drawer({ bits: 0x1f01ffff });
    expect(screen.getByRole('complementary', { name: 'Hal' }).textContent).toContain('Expected time to find a block16\u00a0s');
  });

  it('lists the newest attempts first and freezes them while the race goes on', () => {
    const { rerender } = drawer();
    const rows = () => within(screen.getByRole('table', { name: 'Newest attempts of Hal' })).getAllByRole('row').slice(1).map(row => row.textContent);
    expect(rows()).toEqual([expect.stringMatching(/^4,24200f0aa.*2$/), '4,2410a00bb1']);
    fireEvent.click(screen.getByRole('button', { name: 'Freeze' }));
    const later = { ...progress, stream: [...progress.stream, { nonce: 4243, hash: 'ffffff', zeros: 0 }] };
    const props = { miner: miners[0], miners, difficulty: 3, bits: bitsOfZeros(3), isMining: true, luck: { races: 0, perMiner: {} }, onClose: vi.fn() };
    rerender(<MinerDrawer {...props} progress={later} />);
    expect(rows()).toEqual([expect.stringMatching(/^4,24200f0aa.*2$/), '4,2410a00bb1']);
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(rows()[0]).toBe('4,243ffffff0');
  });

  it('keeps the drawer in place, resets Freeze and returns focus to the newly selected lane', async () => {
    const { default: App } = await import('../App');
    localStorage.clear();
    localStorage.setItem('proofofwork-panorama-intro', 'hide');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    try {
      render(<App />);
      const open = name => {
        const button = screen.getByRole('button', { name: `${name}: hashpower, attempts and name` });
        button.focus();
        fireEvent.click(button);
        return button;
      };
      open('Hal');
      const frame = await screen.findByRole('complementary', { name: 'Hal' }, { timeout: 5000 });
      fireEvent.click(within(frame).getByRole('button', { name: 'Freeze' }));
      expect(within(frame).getByRole('button', { name: 'Resume' })).toBeTruthy();
      const lane = open('Dorian');
      expect(screen.getByRole('complementary', { name: 'Dorian' })).toBe(frame);
      expect(within(frame).getByRole('textbox', { name: 'Name' }).value).toBe('Dorian');
      expect(within(frame).getByRole('button', { name: 'Freeze' }).getAttribute('aria-pressed')).toBe('false');
      expect(document.activeElement).toBe(within(frame).getByRole('button', { name: 'Close miner details' }));
      fireEvent.keyDown(document.activeElement, { key: 'Escape' });
      expect(frame.isConnected).toBe(false);
      expect(document.activeElement).toBe(lane);
    } finally {
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  });

  it('switches slow motion for the whole race', () => {
    const onSlowMotion = vi.fn();
    const { rerender } = drawer({ onSlowMotion });
    fireEvent.click(screen.getByRole('button', { name: 'Slow motion' }));
    expect(onSlowMotion).toHaveBeenCalledWith(true);
    rerender(<MinerDrawer miner={miners[0]} miners={miners} progress={progress} difficulty={3} bits={bitsOfZeros(3)} isMining slowMotion onSlowMotion={onSlowMotion} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Slow motion' }).getAttribute('aria-pressed')).toBe('true');
    const step = document.querySelector('.miner-slow').textContent;
    expect(step).toContain('Nonce 4,242 → header → SHA-256 twice → 00f0aa000000');
    expect(step).toContain('2 of 3 zeros, too large. Next nonce.');
    // 4,096 attempts at 4 per second.
    expect(screen.getByText(/At 4 tries per second a block takes about 17\.1 min\. It speeds up again when you close this view or the block is found\./)).toBeTruthy();
  });

  it('points a majority miner to Competing branches', () => {
    const onOpenForkLab = vi.fn();
    drawer({ onOpenForkLab });
    fireEvent.click(screen.getByRole('button', { name: /Majority: it could rewrite the chain/ }));
    expect(onOpenForkLab).toHaveBeenCalledTimes(1);
    cleanup();
    drawer({ miner: miners[1] });
    expect(screen.queryByRole('button', { name: /Majority/ })).toBeNull();
  });

  it('shows luck only after five races of this session', () => {
    drawer({ luck: { races: 4, perMiner: { 'synthetic-key-hal': { won: 3, expected: 2.4 } } } });
    expect(screen.getByText(/After 5 races, compare blocks won with the number expected from this miner’s share \(4 races so far\)/)).toBeTruthy();
    cleanup();
    drawer({ luck: { races: 5, perMiner: { 'synthetic-key-hal': { won: 4, expected: 3 } } } });
    expect(screen.getByRole('img', { name: '4 blocks won, 3.0 expected' })).toBeTruthy();
  });

  it('shows the header it hashes with the current nonce and the best hash of the round', () => {
    drawer();
    const header = screen.getByText('What it hashes').closest('section');
    expect(header.textContent).toContain('Previous hash1111111111111111…1111');
    expect(header.textContent).toContain('Bits0x200fffff · 3 zeros');
    expect(header.textContent).toContain('Nonce4,242');
    expect(screen.getByText('Best hash this round').closest('section').textContent).toContain('nonce 17 · 3 zeros · the smallest of 3,000 attempts');
  });

  it('closes with Escape or Close and explains a switched-off miner', () => {
    const onClose = vi.fn();
    drawer({ onClose, miners: miners.slice(1) });
    expect(screen.getByText(/Hal is switched off and does not race/)).toBeTruthy();
    expect(screen.queryByRole('slider')).toBeNull();
    fireEvent.keyDown(screen.getByRole('complementary'), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Close miner details' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('ZeroHistogram', () => {
  it('compares the counts with what chance predicts, the last bucket holding the rest', () => {
    render(<ZeroHistogram counts={[1500, 90, 8, 1, 1, 0, 0, 0, 0]} difficulty={3} />);
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe(
      'Attempts by leading zeros: 0 zeros 1,500, expected 1,500; 1 zero 90, expected 94; 2 zeros 8, expected 6; 3+ zeros 2, expected 0');
  });
});

describe('miner figures', () => {
  it('says a duration in seconds, minutes, hours or days', () => {
    expect([duration(2.18), duration(75), duration(600), duration(7200), duration(400000), duration(Infinity)])
      .toEqual(['2.2\u00a0s', '75\u00a0s', '10.0\u00a0min', '2.0\u00a0h', '5 days', '–']);
  });
});
