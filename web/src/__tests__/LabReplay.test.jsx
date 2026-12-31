/* @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DoubleSpendExperiment } from '../components/DoubleSpendExperiment';
import { MerkleProof } from '../components/MerkleProof';
import { NodeViews } from '../components/NodeViews';

const click = name => fireEvent.click(screen.getByRole('button', { name }));
const draws = [];
beforeEach(() => {
  vi.stubGlobal('matchMedia', query => ({ matches: query.includes('no-preference') }));
  Element.prototype.animate = function (frames, { delay, duration }) {
    const animation = { target: this, delay, duration, cancel: vi.fn() };
    draws.push(animation);
    return animation;
  };
});
afterEach(() => {
  cleanup();
  delete Element.prototype.animate;
  draws.length = 0;
  vi.unstubAllGlobals();
});

describe('Lab diagram playback', () => {
  it('only delivers 4A where it arrived, without submitting another prediction', () => {
    const report = vi.fn();
    render(<NodeViews onLessonEvent={report} />);
    const predict = name => fireEvent.click(screen.getByRole('radio', { name }));
    predict('Block 3B');
    click('Deliver competing blocks');
    expect(draws).toHaveLength(4);
    predict('Block 4A');
    click('Deliver block 4A to Node 1');
    expect(draws.slice(0, 4).every(draw => draw.cancel.mock.calls.length)).toBe(true);
    expect(draws).toHaveLength(5);
    expect(draws[4].target.closest('article').querySelector('h3').textContent).toBe('Node 1');
    click('Show sequence');
    expect(draws[5].target).toBe(draws[4].target);
    expect(report).toHaveBeenCalledTimes(2);
    click('Reset node views');
    expect(draws[5].cancel).toHaveBeenCalledOnce();
  });

  it('keeps shipment between draws, holds a tie and never samples again on replay', () => {
    const report = vi.fn();
    const sample = [.9, .1, .9, .1, .1];
    const random = vi.fn(() => sample.shift() ?? .9);
    render(<DoubleSpendExperiment random={random} onLessonEvent={report} />);
    click('2 confirmations');
    click('Run one attempt');
    const order = () => draws.filter(({ target }) => target.matches('li')).sort((a, b) => a.delay - b.delay)
      .map(({ target, delay }) => [target.closest('.is-honest') ? 'honest' : 'attacker', target.textContent, delay]);
    const first = order();
    expect(first).toEqual([
      ['honest', '1', 0], ['attacker', '1', 275], ['honest', '2', 550],
      ['honest', 'Merchant ships', 825], ['attacker', '2', 1425], ['attacker', '3', 2000]
    ]);
    draws.length = 0;
    click('Show sequence');
    expect(order()).toEqual(first);
    expect(random).toHaveBeenCalledTimes(5);
    expect(report).toHaveBeenCalledOnce();
    draws.length = 0;
    click('Run 100 attempts');
    expect(draws).toHaveLength(0);
    expect(screen.getByText('101')).toBeTruthy();
    expect(report).toHaveBeenCalledTimes(2);
    const sampled = random.mock.calls.length;
    click('6 confirmations');
    expect(screen.getByRole('status').textContent).toContain('New setting');
    click('Clear results');
    expect(random).toHaveBeenCalledTimes(sampled);
    expect(report).toHaveBeenLastCalledWith({ type: 'lesson_reset' });
    expect(draws).toHaveLength(0);
    expect(screen.getByRole('status').textContent).toContain('New setting');
    expect(screen.getByText(/Last single attempt/)).toBeTruthy();
  });

  it('ships first at zero confirmations and bounds the duration of a long race', () => {
    let count = 0;
    const random = () => ++count < 500 && count % 2 === 0 ? .1 : .9;
    render(<DoubleSpendExperiment random={random} />);
    click('Run one attempt');
    expect(draws.find(d => d.target.classList.contains('double-spend-ship')).delay).toBe(0);
    expect(draws.filter(d => d.target.classList.contains('double-spend-gap'))).toHaveLength(2);
    expect(Math.max(...draws.map(d => d.delay + d.duration))).toBeLessThan(3500);
  });

  it('traces up to the first mismatch, cancels on typing and leaves evidence alone', () => {
    const report = vi.fn();
    render(<MerkleProof onLessonEvent={report} />);
    const edges = () => draws.filter(d => d.target.matches('path'));
    click(/^Tx 5 /);
    expect(edges()).toHaveLength(4);
    const sibling = screen.getByLabelText(/^Sibling at level 1 /);
    fireEvent.change(sibling, { target: { value: 'f'.repeat(64) } });
    expect(draws.every(d => d.cancel.mock.calls.length)).toBe(true);
    draws.length = 0;
    fireEvent.change(sibling, { target: { value: 'abc' } });
    expect(draws).toHaveLength(0);
    report.mockClear();
    fireEvent.click(screen.getAllByRole('button', { name: 'Show sequence' }).at(-1));
    expect(edges()).toHaveLength(2);
    expect(draws.at(-1).target.dataset.broken).toBe('true');
    expect(report).not.toHaveBeenCalled();
  });
});
