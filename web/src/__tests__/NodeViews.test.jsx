/* @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NodeViews } from '../components/NodeViews';

afterEach(cleanup);

const QUESTIONS = {
  tie: 'Node 2 gets block 3B first, then 3A. Which tip will Node 2 select?',
  extend: 'Block 4A reaches only Node 1. Which tip will Node 1 select?',
  switch: 'Block 4A now reaches Node 2. Which tip will Node 2 select?',
};

const button = name => screen.getByRole('button', { name, exact: true });
const node = number => within(screen.getByRole('article', { name: `Node ${number}`, exact: true }));
const hasTip = (number, block) => expect(node(number).getByText(`Block ${block}`, { exact: true })).toBeTruthy();
// Each node draws both histories with their accumulated work.
const work = number => [...screen.getByRole('article', { name: `Node ${number}`, exact: true }).querySelectorAll('.fork-picture-label')]
  .map(item => item.textContent).filter(text => text.startsWith('Branch'));
const question = stage => within(screen.getByRole('group', { name: QUESTIONS[stage] }));
const predict = (stage, block) => fireEvent.click(question(stage).getByRole('radio', { name: `Block ${block}` }));
const status = () => screen.getByRole('status').textContent;

describe('NodeViews', () => {
  it('keeps each first-seen tip in a tie and converges as more valid work reaches both nodes', () => {
    render(<NodeViews />);
    hasTip(1, 2);
    hasTip(2, 2);

    predict('tie', '3B');
    fireEvent.click(button('Deliver competing blocks'));
    expect(node(1).getByText('3A, then 3B')).toBeTruthy();
    expect(node(2).getByText('3B, then 3A')).toBeTruthy();
    expect(work(1)).toEqual(['Branch A · 48 work units', 'Branch B · 48 work units']);
    expect(work(2)).toEqual(['Branch A · 48 work units', 'Branch B · 48 work units']);
    hasTip(1, '3A');
    hasTip(2, '3B');

    predict('extend', '4A');
    fireEvent.click(button('Deliver block 4A to Node 1'));
    expect(work(1)).toEqual(['Branch A · 64 work units', 'Branch B · 48 work units']);
    expect(work(2)).toEqual(['Branch A · 48 work units', 'Branch B · 48 work units']);
    hasTip(1, '4A');
    hasTip(2, '3B');

    predict('switch', '4A');
    fireEvent.click(button('Deliver block 4A to Node 2'));
    expect(work(2)).toEqual(['Branch A · 64 work units', 'Branch B · 48 work units']);
    hasTip(1, '4A');
    hasTip(2, '4A');
    expect(status()).toContain('This switch is called a reorganization (reorg).');
    expect(screen.queryByRole('radio')).toBeNull();

    fireEvent.click(button('Replay example'));
    hasTip(1, 2);
    hasTip(2, 2);
    expect(node(1).getByText('Waiting for blocks')).toBeTruthy();
    predict('tie', '3A');
    fireEvent.click(button('Deliver competing blocks'));
    hasTip(1, '3A');
    hasTip(2, '3B');
  });

  it('asks for a prediction before every delivery and reports each reveal', () => {
    const onLessonEvent = vi.fn();
    render(<NodeViews onLessonEvent={onLessonEvent} />);

    const deliver = button('Deliver competing blocks');
    expect(deliver.disabled).toBe(true);
    expect(deliver.parentElement.classList.contains('hint-wrap')).toBe(true);
    expect(deliver.parentElement.getAttribute('data-hint')).toMatch(/^Pick a prediction first\./);
    expect(question('tie').getAllByRole('radio').map(radio => radio.checked)).toEqual([false, false]);
    fireEvent.click(deliver);
    expect(onLessonEvent).not.toHaveBeenCalled();
    hasTip(2, 2);

    predict('tie', '3A');
    expect(deliver.disabled).toBe(false);
    fireEvent.click(deliver);
    expect(status()).toContain('You predicted Block 3A. Not this time: Node 2 selected Block 3B.');
    expect(status()).toContain('Both histories have equal work, so Node 2 keeps 3B, the block it received first.');

    const extend = button('Deliver block 4A to Node 1');
    expect(extend.disabled).toBe(true);
    expect(question('extend').getAllByRole('radio').map(radio => radio.checked)).toEqual([false, false]);
    predict('extend', '4A');
    fireEvent.click(extend);
    expect(status()).toContain('You predicted Block 4A. Your prediction held.');
    expect(status()).not.toContain('Not this time');

    predict('switch', '4A');
    fireEvent.click(button('Deliver block 4A to Node 2'));
    expect(status()).toContain('You predicted Block 4A. Your prediction held. Branch A now has more work than branch B, so Node 2 switches from 3B to 4A.');

    expect(onLessonEvent.mock.calls.map(([event]) => event)).toEqual([
      { type: 'nodes_revealed', stage: 'tie', prediction: '3A', correct: false },
      { type: 'nodes_revealed', stage: 'extend', prediction: '4A', correct: true },
      { type: 'nodes_revealed', stage: 'switch', prediction: '4A', correct: true },
    ]);

    fireEvent.click(button('Replay example'));
    expect(onLessonEvent).toHaveBeenCalledTimes(4);
    expect(onLessonEvent).toHaveBeenLastCalledWith({ type: 'lesson_reset' });
    expect(status()).not.toContain('You predicted');
    expect(button('Deliver competing blocks').disabled).toBe(true);
    expect(question('tie').getAllByRole('radio').map(radio => radio.checked)).toEqual([false, false]);
  });

  it('gives every prediction option a hint and marks the question for the mission coach', () => {
    render(<NodeViews coach={{ target: 'chain-lab.nodes-predict', label: 'Predict first' }} />);
    const group = screen.getByRole('group', { name: QUESTIONS.tie });
    expect(group.closest('[data-coach-target="chain-lab.nodes-predict"]').classList.contains('is-active')).toBe(true);
    for (const radio of question('tie').getAllByRole('radio')) {
      const text = radio.closest('label').getAttribute('data-hint');
      expect(text.length).toBeGreaterThan(0);
      expect(text.length).toBeLessThanOrEqual(320);
    }
  });

  it('resets mid-example with the mission, clears predictions and moves focus to the first question', () => {
    const onLessonEvent = vi.fn();
    render(<NodeViews onLessonEvent={onLessonEvent} />);
    predict('tie', '3B');
    fireEvent.click(button('Deliver competing blocks'));
    predict('extend', '3A');
    button('Reset node views').focus();
    fireEvent.click(button('Reset node views'));
    expect(onLessonEvent).toHaveBeenCalledTimes(2);
    expect(onLessonEvent).toHaveBeenLastCalledWith({ type: 'lesson_reset' });
    expect(button('Deliver competing blocks').disabled).toBe(true);
    expect(document.activeElement).toBe(question('tie').getByRole('radio', { name: 'Block 3A' }));
    expect(status()).not.toContain('You predicted');
    hasTip(1, 2);
    hasTip(2, 2);
  });

  it('keeps keyboard focus on the next question after a delivery', () => {
    render(<NodeViews />);
    predict('tie', '3B');
    button('Deliver competing blocks').focus();
    fireEvent.click(button('Deliver competing blocks'));
    expect(document.activeElement).toBe(question('extend').getByRole('radio', { name: 'Block 3A' }));
  });
});
