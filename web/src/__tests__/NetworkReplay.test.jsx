// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NetworkLab } from '../lessons/NetworkLab.jsx';
import { NetworkReplay } from '../lessons/NetworkReplay.jsx';

const press = name => fireEvent.click(screen.getByRole('button', { name }));
const seek = time => fireEvent.change(screen.getByRole('slider'), { target: { value: time } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('seeks without replaying, saves the planned future on intervention and cancels animation on exit', () => {
  const cancel = vi.fn();
  vi.stubGlobal('requestAnimationFrame', () => 37);
  vi.stubGlobal('cancelAnimationFrame', cancel);
  render(<NetworkLab lang="en" topic="fork" />);
  press('Next step');
  press('Play network');
  press('Pause');
  expect(cancel).toHaveBeenCalledWith(37);
  seek(90);
  expect(screen.getByRole('status').textContent).toContain('B2');
  press('Mine at A');
  expect(screen.getByRole('table').textContent).toContain('A3');
  press('Reconnect');
  seek(204);
  expect(screen.getAllByRole('cell').map(cell => cell.textContent)).toEqual(Array(3).fill(['B3 · X', '≠ A3 · Y']).flat());
  press('Keep original');
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.getByRole('status').textContent).toContain('Reorg');
  press('Replay');
  press('Back to steps');
  expect(cancel).toHaveBeenCalledTimes(2);
  expect(screen.getByText('Step 5 / 8')).toBeTruthy();
});

it('opens the same block before and after a reorg, never invents a proof and freezes the local clock', () => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
  vi.stubGlobal('requestAnimationFrame', () => 37);
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  render(<NetworkLab lang="en" topic="fork" />);
  press('Play network');
  seek(90);
  press('Play');
  press('Block A1, payment X');
  const detail = () => within(screen.getByRole('dialog', { name: 'Block A1 · Node A' }));
  expect(detail().getByText(/Height 1/)).toBeTruthy();
  expect(detail().getAllByText('unknown')).toHaveLength(2);
  press('Close block');
  expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
  seek(204);
  press('Block A1, payment X');
  expect(detail().getByText(/Known side block/)).toBeTruthy();
  expect(detail().getAllByText('side block')).toHaveLength(3);
  expect(detail().getByText('Mempool')).toBeTruthy();
  expect(document.querySelector('.block-stamp, .filament')).toBeNull();
});

it('runs a learner-defined comparison and restores delay, isolation, and local state on rewind', () => {
  render(<NetworkLab lang="de" topic="fees" />);
  press('Frei ausprobieren');
  press('Ab hier vergleichen');
  fireEvent.change(screen.getByLabelText('A–C'), { target: { value: '40' } });
  press(/^Rechner C /);
  press('C trennen');
  press('Sende Y · 5 sat/B');
  press('C findet Block');
  expect(screen.getByRole('button', { name: /^Rechner C C1 Wartet/ }).getAttribute('aria-description')).toBe('Spitze C1');
  expect(screen.getByRole('button', { name: /C → A · C1/ }).disabled).toBe(true);
  seek(0);
  expect(screen.getByLabelText('A–C').value).toBe('24');
  expect(screen.getByRole('button', { name: 'C trennen' })).toBeTruthy();
  expect(screen.getByRole('button', { name: /^Rechner C G Wartet/ })).toBeTruthy();
  press('Weiter zum nächsten Ereignis');
  expect(screen.getByLabelText('A–C').value).toBe('40');
  press('Variante behalten');
  expect(screen.queryByRole('table')).toBeNull();
});

it('shows the mode in Panorama, keeps its run when it is chosen again and starts over only on request', () => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
  vi.stubGlobal('requestAnimationFrame', () => 37);
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  render(<NetworkReplay panorama demo close={() => {}} />);
  const time = () => /** @type {HTMLInputElement} */ (screen.getByRole('slider')).value;
  const active = () => within(screen.getByRole('group', { name: 'Mode' })).getAllByRole('button')
    .filter(mode => mode.getAttribute('aria-pressed') === 'true').map(mode => mode.textContent);
  const node = () => screen.getByRole('heading', { name: /^Node/ }).textContent;
  expect(active()).toEqual(['✓Demo']);

  seek(90);
  press(/^Node C /);
  press('Play');
  press('Demo');
  expect([time(), node(), active()]).toEqual(['90', 'Node C', ['✓Demo']]);
  expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();

  // A variant of the demonstration is still the demonstration.
  press('What if A finds the third block instead of B?');
  press('Demo');
  expect(screen.getByRole('heading', { name: 'Variant' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
  expect([time(), node(), active()]).toEqual(['90', 'Node C', ['✓Demo']]);
  press('Keep variant');
  expect(active()).toEqual(['✓Demo']);
  press('Restart');
  expect([time(), node(), active()]).toEqual(['0', 'Node A', ['✓Demo']]);
  expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'What if A finds the third block instead of B?' })).toBeTruthy();

  press('Free play');
  expect(active()).toEqual(['✓Free play']);
  expect(screen.getByText(/^In free play you decide/)).toBeTruthy();
  press(/^Node B /);
  press('Mine at B');
  press('Free play');
  expect([node(), active()]).toEqual(['Node B', ['✓Free play']]);
  expect(screen.getByRole('button', { name: /^Node B B1/ })).toBeTruthy();
  press('Restart');
  expect([node(), active()]).toEqual(['Node A', ['✓Free play']]);
  expect(screen.getByRole('button', { name: /^Node B G/ })).toBeTruthy();
  press('Demo');
  expect([time(), active()]).toEqual(['0', ['✓Demo']]);
  expect(screen.getByText(/Press Play and watch payment X/)).toBeTruthy();
});
