// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import BlockAssembly from '../components/workbench/BlockAssembly';
import { setLanguage } from '../i18n.js';

afterEach(async () => { cleanup(); vi.useRealTimers(); await setLanguage('en', false); });

describe('The play matrix', () => {
  it('keeps the same dots through the search, not on inactive models or stored blocks', () => {
    const { container, rerender } = render(<BlockAssembly />);
    const matrix = () => container.querySelector('.play-matrix');
    expect(matrix()).toBeNull();
    rerender(<BlockAssembly playable />);
    const dots = [...matrix().querySelectorAll('.play-dots circle')];
    expect(dots).toHaveLength(41);
    for (const tries of [0, 41088, 1234567890]) {
      rerender(<BlockAssembly mining tries={tries} />);
      expect(matrix().querySelector('.play-dots circle')).toBe(dots[0]);
    }
    rerender(<BlockAssembly />);
    expect(matrix()).toBeNull();
    const hash = '0000a0'.padEnd(64, 'b');
    rerender(<BlockAssembly hash={hash} winner="Hal" />);
    expect(matrix()).toBeTruthy();
    rerender(<BlockAssembly hash={hash} />);
    expect(matrix()).toBeNull();
  });

  it('orders the crest from left to right with the centre ahead of both shoulders', () => {
    const { container } = render(<BlockAssembly mining />);
    const phase = (x, y) => Number(container.querySelector(`.play-dots [cx="${x}"][cy="${y}"]`).style.getPropertyValue('--phase'));
    for (let x = -30; x < 50; x += 10) expect(phase(x, 0)).toBeLessThan(phase(x + 10, 0));
    expect(phase(0, 0)).toBeLessThan(phase(0, 20));
    expect(phase(0, 20)).toBe(phase(0, -20));
  });

  it('keeps the label separate from the localized count, even across a language change', async () => {
    const { container } = render(<BlockAssembly mining tries={1234567890} />);
    const lines = () => [...container.querySelectorAll('.block-display b, .block-display small')].map(el => el.textContent);
    expect(lines()).toEqual(['Attempts', '1,234,567,890']);
    await act(() => setLanguage('de', false));
    expect(lines()).toEqual(['Versuche', '1.234.567.890']);
  });
});

describe('The light strip on a block', () => {
  it('switches from the target to the leading zeros in the proof, even after a retarget', () => {
    const { container, rerender } = render(<BlockAssembly mining difficulty={3} tries={1234} />);
    const lights = () => container.querySelectorAll('.filament i').length;
    expect(lights()).toBe(3);
    expect(container.querySelector('.block-stamp')).toBeNull();
    expect(container.querySelector('.block-display small').textContent).toBe('1,234');
    const hash = '0000a0'.padEnd(64, 'b');
    rerender(<BlockAssembly hash={hash} difficulty={3} winner="Hal" />);
    expect(lights()).toBe(4);
    expect(container.querySelector('.block-stamp')).toBeTruthy();
    expect(container.querySelector('.block-display').textContent).toContain('Hal');
    rerender(<BlockAssembly hash={hash} difficulty={5} />);
    expect(lights()).toBe(4);
    expect(container.querySelector('.block-display')).toBeNull();
  });

  it('finishes the local display when auto-mine immediately finds another block, but not on restore', () => {
    vi.useFakeTimers();
    const hash = '0000a0'.padEnd(64, 'b');
    const { container, rerender } = render(<BlockAssembly hash={hash} winner="Hal" difficulty={3} />);
    expect(container.querySelector('.block-display b').textContent).toBe('Found!');
    act(() => vi.advanceTimersByTime(1500));
    rerender(<BlockAssembly hash={hash} previousMiner="Hal" />);
    expect(container.querySelectorAll('.pixel-zero')).toHaveLength(4);
    act(() => vi.advanceTimersByTime(900));
    expect(container.querySelector('.block-display, .pixel-trail')).toBeNull();
    rerender(<BlockAssembly key="restored" hash={hash} previousMiner="Hal" />);
    expect(container.querySelector('.block-display, .pixel-trail')).toBeNull();
  });

  it('does not light a segment for an embedded zero', () => {
    const { container } = render(<BlockAssembly hash={'f'.padEnd(64, '0')} />);
    expect(container.querySelector('.filament')).toBeNull();
  });
});
