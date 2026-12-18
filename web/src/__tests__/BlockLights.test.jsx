// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import BlockAssembly from '../components/workbench/BlockAssembly';

afterEach(cleanup);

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

  it('does not light a segment for an embedded zero', () => {
    const { container } = render(<BlockAssembly hash={'f'.padEnd(64, '0')} />);
    expect(container.querySelector('.filament')).toBeNull();
  });
});
