// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TargetPicker } from '../components/workbench/TargetPicker';
import { bitsOfZeros } from '../../../shared/bitcoin-block.mjs';

afterEach(cleanup);
const trigger = nextBlock => {
  render(<TargetPicker nextBlock={{ challenge: false, ...nextBlock }} onDifficulty={vi.fn()} onResume={vi.fn()} />);
  return screen.getByRole('button').textContent;
};

describe('TargetPicker', () => {
  it('names a target of whole zeros by its zeros', () => {
    expect(trigger({ bits: bitsOfZeros(4), difficulty: 4 })).toBe('Target 0000');
  });
  it('shows the first digits of an adjusted target, so a change within the same zeros is visible', () => {
    expect(trigger({ bits: 0x1e166ff2, difficulty: 4 })).toBe('Target 0000166f');
  });
});
