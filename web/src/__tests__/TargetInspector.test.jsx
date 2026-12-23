// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TargetInspector } from '../components/workbench/TargetInspector';
import { bitsOfZeros } from '../../../shared/bitcoin-block.mjs';

// jsdom has no ResizeObserver; the browser checks cover the placement.
beforeEach(() => vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const trigger = nextBlock => {
  render(<section className="next-block"><TargetInspector nextBlock={nextBlock} /></section>);
  return screen.getByRole('button').textContent;
};

describe('TargetInspector', () => {
  it('names a target of whole zeros by its zeros', () => {
    expect(trigger({ bits: bitsOfZeros(4), difficulty: 4 })).toBe('Target 0000');
  });
  it('shows the first digits of an adjusted target, so a change within the same zeros is visible', () => {
    expect(trigger({ bits: 0x1e166ff2, difficulty: 4 })).toBe('Target 0000166f');
  });
  it('explains the target on hover, stays open after a click and changes nothing', () => {
    trigger({ bits: bitsOfZeros(4), difficulty: 4 });
    const button = screen.getByRole('button');
    fireEvent.mouseEnter(button);
    expect(screen.getByRole('tooltip', { hidden: true }).textContent).toContain('Valid when hash ≤ target');
    fireEvent.mouseLeave(button);
    expect(screen.queryByRole('tooltip', { hidden: true })).toBeNull();
    fireEvent.click(button);
    fireEvent.mouseLeave(button);
    expect(screen.getByRole('tooltip', { hidden: true })).toBeTruthy();
    expect(screen.getAllByRole('button', { hidden: true })).toHaveLength(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip', { hidden: true })).toBeNull();
  });
});
