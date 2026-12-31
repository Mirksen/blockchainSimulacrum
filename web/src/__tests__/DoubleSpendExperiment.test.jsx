/* @vitest-environment jsdom */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { DoubleSpendExperiment } from '../components/DoubleSpendExperiment';
import { initialProgress, MISSIONS, reduce } from '../lib/missions';

afterEach(cleanup);

const A = 0.01; // Below every share: the attacker finds the block.
const H = 0.99; // The honest network finds the block.
function sequence(values, rest = H) {
  let index = 0;
  return () => index < values.length ? values[index++] : rest;
}
const button = name => screen.getByRole('button', { name, exact: true });
const group = name => within(screen.getByRole('group', { name }));
const row = name => within(screen.getByRole('list', { name }));
const HONEST = 'Honest chain · pays the merchant';
const ATTACKER = 'Attacker’s secret chain · pays the coin back';

describe('DoubleSpendExperiment', () => {
  it('compares two fresh samples at a fixed share without awarding mission evidence', () => {
    const events = [];
    // A draw of 0.3 is honest at the fixed 25%, even after changing manual settings.
    const draws = [A, ...Array(199).fill(0.3)];
    render(<DoubleSpendExperiment random={sequence(draws)} onLessonEvent={event => events.push(event)} />);
    fireEvent.click(button('40%'));
    const compare = button('Compare 100 orders each');
    expect(compare.disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'Ship now' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'A local reason' } });
    fireEvent.click(compare);
    const results = within(screen.getByRole('region', { name: 'Shipping comparison' }));
    expect(results.getByText('1 of 100')).toBeTruthy();
    expect(results.getByText('0 of 100')).toBeTruthy();
    expect(results.getByText(/a reversal stays possible/)).toBeTruthy();
    expect(screen.getByRole('textbox').readOnly).toBe(true);
    fireEvent.click(button('Run the comparison again'));
    expect(results.getAllByText('0 of 100')).toHaveLength(2);
    expect(events).toEqual([]);
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(button('Start over'));
    expect(screen.getByRole('textbox').value).toBe('');
    expect(button('Compare 100 orders each').disabled).toBe(true);
  });

  it('offers labelled setting groups with 25% and 0 confirmations by default', () => {
    render(<DoubleSpendExperiment random={sequence([])} />);
    const shares = group('Attacker hash share');
    expect(shares.getAllByRole('button').map(item => item.textContent)).toEqual(['10%', '25%', '40%']);
    expect(shares.getByRole('button', { name: '25%' }).getAttribute('aria-pressed')).toBe('true');
    const waits = group('The merchant waits for this many confirmations');
    expect(waits.getAllByRole('button').map(item => item.textContent)).toEqual(['0', '1', '2', '3', '6']);
    expect(button('0 confirmations').getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(button('40%'));
    fireEvent.click(button('6 confirmations'));
    expect(button('40%').getAttribute('aria-pressed')).toBe('true');
    expect(button('25%').getAttribute('aria-pressed')).toBe('false');
    expect(button('6 confirmations').getAttribute('aria-pressed')).toBe('true');
    expect(button('0 confirmations').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('status').textContent).toBe('For six confirmations, wait for the block containing the payment and five more blocks.');
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('counts the payment block as the first confirmation and keeps the last batch tied to its settings', () => {
    render(<DoubleSpendExperiment random={sequence([])} />);
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('not in a block yet');
    for (const [choice, explanation] of [
      ['1 confirmation', 'counts as the first confirmation.'],
      ['2 confirmations', 'and one more block.'],
      ['3 confirmations', 'and two more blocks.'],
      ['6 confirmations', 'and five more blocks.']
    ]) {
      fireEvent.click(button(choice));
      expect(status.textContent).toContain(explanation);
    }
    fireEvent.click(button('Run 100 attempts'));
    fireEvent.click(button('0 confirmations'));
    expect(status.textContent).toBe('New setting · 25% and 0 confirmations. The last batch used 25% and 6 confirmations. Run 100 attempts again.');
  });

  it('compares only the latest batches at the same share, never totals or unrun settings', () => {
    const events = [];
    render(<DoubleSpendExperiment random={sequence([A, A])} onLessonEvent={event => events.push(event)} />);
    const run = () => fireEvent.click(button('Run 100 attempts'));
    const status = () => screen.getByRole('status').textContent;
    run();
    expect(status()).toContain('2 of 100');
    run();
    expect(status()).toContain('0 of 100');
    fireEvent.click(button('6 confirmations'));
    expect(status()).toContain('New setting');
    expect(events).toHaveLength(2);
    run();
    expect(status()).toContain('0 of 100 with immediate shipping');
    fireEvent.click(button('10%'));
    expect(status()).toContain('New setting');
    run();
    expect(status()).not.toContain('with immediate shipping');
    fireEvent.click(button('Clear results'));
    expect(status()).not.toContain('of 100');
    fireEvent.click(button('25%'));
    run();
    expect(status()).not.toContain('with immediate shipping');
  });

  it('draws a reversed attempt with the ship marker at broadcast', () => {
    render(<DoubleSpendExperiment random={sequence([A])} />);
    fireEvent.click(button('Run one attempt'));
    expect(screen.getByRole('status').textContent)
      .toBe('Payment reversed: the secret chain had more work after the merchant shipped.');
    expect(row(HONEST).getAllByRole('listitem').map(item => item.textContent)).toEqual(['Merchant ships']);
    expect(row(ATTACKER).getAllByRole('listitem').map(item => item.textContent)).toEqual(['1']);
    expect(row(ATTACKER).getByRole('listitem', { name: 'Block 1, pays the coin back' })).toBeTruthy();
  });

  it('starts both chains from one shared block, before and after an attempt', () => {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
    render(<DoubleSpendExperiment random={sequence([H, A])} />);
    const picture = group('Last attempt');
    expect(picture.getAllByRole('button').map(item => item.textContent)).toEqual(['start']);
    fireEvent.click(button('Run one attempt'));
    expect(picture.getAllByRole('button', { name: 'Shared start' })).toHaveLength(1);
    fireEvent.click(picture.getByRole('button', { name: 'Shared start' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Shared start' }));
    expect(dialog.getByRole('heading', { name: 'Shared start' })).toBeTruthy();
    expect(dialog.getByText(/^Up to this block, both chains are the same\./)).toBeTruthy();
    expect(dialog.getByText(/^Each chain spends that coin in its own Block 1\./)).toBeTruthy();
  });

  it('marks shipping after the chosen confirmations and caps a long row', () => {
    render(<DoubleSpendExperiment random={sequence([H, A, H])} />);
    fireEvent.click(button('2 confirmations'));
    fireEvent.click(button('Run one attempt'));
    expect(screen.getByRole('status').textContent).toBe('The attacker gave up 20 blocks behind. The payment stays.');
    // 21 honest blocks against 1: the row shows the first six, the hidden count and the last eight.
    expect(screen.getByRole('heading', { name: /^Honest chain/ }).textContent).toContain('21 blocks');
    expect(row(HONEST).getAllByRole('listitem').map(item => item.textContent))
      .toEqual(['1', '2', 'Merchant ships', '3', '4', '5', '6', '7 more', '14', '15', '16', '17', '18', '19', '20', '21']);
    expect(row(HONEST).getByRole('listitem', { name: 'Block 1, pays the merchant' })).toBeTruthy();
    expect(row(ATTACKER).getAllByRole('listitem').map(item => item.textContent)).toEqual(['1']);
    expect(screen.getByText(/The secret chain had 1 block when the goods were shipped\.$/)).toBeTruthy();
  });

  it('adds a results row for each setting and clears them', () => {
    render(<DoubleSpendExperiment random={sequence([], H)} />);
    fireEvent.click(button('Run 100 attempts'));
    expect(screen.getByRole('status').textContent).toBe('Shipped immediately · At 25% hash power, the model reversed 0 of 100 payments.');
    const table = screen.getByRole('table', { name: 'Results this visit' });
    expect(within(table).getAllByRole('columnheader').map(cell => cell.textContent))
      .toEqual(['Attacker hash share', 'Confirmations', 'Attempts', 'Reversed', 'Observed', 'Model estimate']);
    expect(within(table).getAllByRole('row')[1].textContent).toBe('25%010000.00%33.33%');
    expect(within(table).getByRole('rowheader', { name: '25%' })).toBeTruthy();

    fireEvent.click(button('Run one attempt'));
    fireEvent.click(button('10%'));
    fireEvent.click(button('6 confirmations'));
    fireEvent.click(button('Run 100 attempts'));
    const rows = within(table).getAllByRole('row').slice(1).map(item => item.textContent);
    expect(rows).toEqual(['10%610000.00%0.01%', '25%010100.00%33.33%']);
    // The batch leaves the last single attempt in place.
    expect(screen.getByText(/^25% attacker · merchant waits for 0 confirmations/)).toBeTruthy();

    fireEvent.click(button('Clear results'));
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('reports runs in the mission contract and completes Wait for confirmations', () => {
    const events = [];
    let progress = { ...initialProgress(),
      completed: MISSIONS.slice(0, MISSIONS.findIndex(mission => mission.id === 'wait-for-confirmations')).map(mission => mission.id) };
    const random = sequence([A], H);
    render(<DoubleSpendExperiment random={random} coach={{ target: 'chain-lab.confirmations-run', label: 'Run one attempt' }}
      onLessonEvent={event => { events.push(event); progress = reduce(progress, event); }} />);
    expect(button('Run one attempt').closest('[data-coach-target]').className).toContain('is-active');
    expect(button('Run 100 attempts').closest('[data-coach-target]').dataset.coachTarget).toBe('chain-lab.confirmations-batch');

    fireEvent.click(button('Run one attempt'));
    expect(events).toEqual([{ type: 'double_spend_run', share: 25, confirmations: 0, attempts: 1, reversed: 1 }]);
    expect(progress.step).toBe(0); // A lucky first reversal is not a comparison.
    fireEvent.click(button('Run 100 attempts'));
    expect(progress.step).toBe(1);
    fireEvent.click(button('6 confirmations'));
    fireEvent.click(button('10%'));
    fireEvent.click(button('Run 100 attempts'));
    expect(progress.step).toBe(1);
    fireEvent.click(button('25%'));
    fireEvent.click(button('Run 100 attempts'));
    expect(events.at(-1)).toEqual({ type: 'double_spend_run', share: 25, confirmations: 6, attempts: 100, reversed: 0 });
    expect(progress.completed).toContain('wait-for-confirmations');
  });

  it('explains every control and term in short hints and has one filled action', () => {
    render(<DoubleSpendExperiment random={sequence([A])} />);
    fireEvent.click(button('Run one attempt'));
    for (const control of screen.getAllByRole('button')) {
      expect(control.getAttribute('data-hint')?.length, control.textContent).toBeGreaterThan(0);
    }
    const hints = [...document.querySelectorAll('[data-hint]')].map(element => element.getAttribute('data-hint'));
    expect(hints.every(text => text.length <= 320)).toBe(true);
    expect(document.querySelectorAll('[data-hint-term]').length).toBeGreaterThanOrEqual(6);
    expect(document.querySelectorAll('.btn-emphasized')).toHaveLength(1);
    expect(screen.getByText(/never gives up; here they give up 20 blocks behind\./)).toBeTruthy();
  });
});
