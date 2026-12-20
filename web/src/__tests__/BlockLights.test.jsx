// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import BlockAssembly from '../components/workbench/BlockAssembly';

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('The light strip on a block', () => {
  it('switches from the target to the leading zeros in the proof, even after a retarget', () => {
    const { container, rerender } = render(<BlockAssembly mining difficulty={3} tries={1234} />);
    const lights = () => container.querySelectorAll('.filament i').length;
    expect(lights()).toBe(3);
    expect(container.querySelector('.block-stamp')).toBeNull();
    expect(container.querySelector('.block-display').textContent).toContain('1,234 tries');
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
