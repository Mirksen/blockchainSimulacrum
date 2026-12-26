// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageChallenge } from '../components/basics/PageChallenge';
import { telemetry } from '../lib/telemetry';

vi.mock('../lib/telemetry', () => ({ telemetry: { track: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const choice = name => screen.getByRole('checkbox', { name, exact: true });
const button = name => screen.getByRole('button', { name, exact: true });
const reveal = () => button('Change page 2 and check');

describe('PageChallenge', () => {
  it('requires an explicit prediction and keeps No pages exclusive', () => {
    render(<PageChallenge />);

    expect(reveal().disabled).toBe(true);
    fireEvent.click(reveal());
    expect(screen.getByText('Pack three boxes')).toBeTruthy();
    expect(screen.queryByText('Pack four boxes')).toBeNull();
    expect(telemetry.track).not.toHaveBeenCalled();

    fireEvent.click(choice('Page 1'));
    fireEvent.click(choice('Page 3'));
    expect(reveal().disabled).toBe(false);

    fireEvent.click(choice('No pages'));
    expect(choice('No pages').checked).toBe(true);
    expect(choice('Page 1').checked).toBe(false);
    expect(choice('Page 3').checked).toBe(false);
    expect(reveal().disabled).toBe(false);

    fireEvent.click(choice('Page 2'));
    expect(choice('Page 2').checked).toBe(true);
    expect(choice('No pages').checked).toBe(false);
    fireEvent.click(choice('Page 2'));
    expect(reveal().disabled).toBe(true);

    fireEvent.click(choice('No pages'));
    fireEvent.click(choice('No pages'));
    expect(reveal().disabled).toBe(true);
  });

  it('reveals a wrong prediction, keeps the optional reason, and resets both', () => {
    render(<PageChallenge />);

    expect(document.activeElement).toBe(document.body);
    const summary = screen.getByText('Explain your prediction (optional)');
    expect(summary.parentElement.open).toBe(false);
    fireEvent.click(summary);
    const reason = screen.getByRole('textbox');
    fireEvent.change(reason, { target: { value: 'The seals might still fit.' } });
    expect(reveal().disabled).toBe(true);
    fireEvent.click(choice('No pages'));
    reveal().focus();
    fireEvent.click(reveal());

    expect(document.activeElement).toBe(screen.getByRole('region', {
      name: 'Compare your prediction', description: /Not quite:.*Start by sealing/,
    }));

    expect(screen.getByText('Pack four boxes')).toBeTruthy();
    expect(screen.getByText('Not quite: pages 2 and 3 need new seals, page 1 does not.')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Choose every page that needs a new seal' }).disabled).toBe(true);
    expect(reason.value).toBe('The seals might still fit.');
    expect(reason.readOnly).toBe(true);
    expect(telemetry.track.mock.calls).toEqual([
      ['experiment_action', { view: 'page-challenge', action: 'prediction_revealed', correct: false }],
    ]);

    button('Try again').focus();
    fireEvent.click(button('Try again'));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Which seals need replacing?' }));
    expect(screen.getByText('Pack three boxes')).toBeTruthy();
    expect(screen.getAllByRole('checkbox').every(input => !input.checked)).toBe(true);
    expect(screen.getByRole('group', { name: 'Choose every page that needs a new seal' }).disabled).toBe(false);
    expect(reason.value).toBe('');
    expect(reason.readOnly).toBe(false);
    expect(reveal().disabled).toBe(true);
  });

  it('keeps the stored prints through the edit and breaks only the stale link during repair', () => {
    render(<PageChallenge />);
    const sheets = within(screen.getByRole('list', { name: 'Notebook pages' })).getAllByRole('listitem');
    const value = (sheet, label) => within(sheet).getByText(label).closest('dt').nextElementSibling.querySelector('code').title;
    const seals = () => sheets.map(sheet => {
      const stored = value(sheet, 'Stored seal');
      expect(stored).toMatch(/^00[0-9a-f]{62}$/);
      return stored;
    });
    // The blocks on the stage carry the same stored seals.
    const stage = () => within(screen.getByRole('region', { name: 'Page seals' })).getAllByRole('listitem');
    const links = () => [value(sheets[1], 'From page 1'), value(sheets[2], 'From page 2')];
    const initial = seals();
    expect(new Set(initial).size).toBe(3);
    expect(stage().map(block => block.dataset.seal)).toEqual(initial);
    expect(links()).toEqual(initial.slice(0, 2));
    fireEvent.click(choice('Page 2'));
    expect(screen.queryByText('With the edit')).toBeNull();
    expect(screen.queryByText('Replaced')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(sheets.every(sheet => !sheet.hasAttribute('data-check'))).toBe(true);

    fireEvent.click(reveal());
    expect(seals()).toEqual(initial);
    expect(links()).toEqual(initial.slice(0, 2));
    expect(value(sheets[1], 'With the edit')).not.toBe(initial[1]);
    expect(sheets.map(sheet => sheet.dataset.check)).toEqual(['fits', 'broken', 'built-on-broken']);
    expect(within(sheets[2]).getByText(/Its own seal still fits/)).toBeTruthy();
    expect(stage()[2].querySelector('.stage-link[data-broken="true"]')).toBeNull();

    fireEvent.click(button('Reseal page 2'));
    const middle = seals()[1];
    expect(middle).not.toBe(initial[1]);
    expect(seals()).toEqual([initial[0], middle, initial[2]]);
    expect(value(sheets[1], 'Replaced')).toBe(initial[1]);
    expect(links()).toEqual(initial.slice(0, 2));
    expect(sheets.map(sheet => sheet.dataset.check)).toEqual(['fits', 'fits', 'broken']);
    expect(within(sheets[2]).getByText('This page still points to the old seal on page 2.')).toBeTruthy();
    expect(stage()[2].querySelector('.stage-link[data-broken="true"]')).toBeTruthy();

    fireEvent.click(button('Relink and reseal page 3'));
    expect(seals().slice(0, 2)).toEqual([initial[0], middle]);
    expect(seals()[2]).not.toBe(initial[2]);
    expect(value(sheets[2], 'Replaced')).toBe(initial[2]);
    expect(links()).toEqual([initial[0], middle]);
    expect(sheets.every(sheet => sheet.dataset.check === 'fits')).toBe(true);
    expect(stage()[2].querySelector('.stage-link[data-broken="true"]')).toBeNull();

    // The way on is the one filled action; another round stays quiet.
    expect([...document.querySelectorAll('.btn-emphasized')].map(node => node.textContent)).toEqual(['See the recap']);
    expect(screen.getByRole('link', { name: 'See the recap' }).getAttribute('href')).toBe('#/basics/bridge');
    fireEvent.click(button('Try again'));
    expect(seals()).toEqual(initial);
    expect(links()).toEqual(initial.slice(0, 2));
    expect(screen.queryByText('Replaced')).toBeNull();
  });

  it('accepts pages 2 and 3 as the correct prediction without requiring a reason', () => {
    render(<PageChallenge />);

    fireEvent.click(choice('Page 2'));
    fireEvent.click(choice('Page 3'));
    fireEvent.click(reveal());
    expect(screen.getByText('Your prediction matches the checks.')).toBeTruthy();
    expect(telemetry.track.mock.calls).toEqual([
      ['experiment_action', { view: 'page-challenge', action: 'prediction_revealed', correct: true }],
    ]);

    fireEvent.click(button('Reseal page 2'));
    fireEvent.click(button('Relink and reseal page 3'));
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Compare your prediction' }));
    expect(screen.getByText('All three pages fit again. Page 3 contains the seal of page 2, so it needed a new one too. Page 1 comes before the edit and kept its seal.')).toBeTruthy();
    expect(screen.getByText('Your prediction matches the checks.')).toBeTruthy();
  });
});
