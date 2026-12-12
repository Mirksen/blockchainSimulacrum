// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

    const reason = screen.getByRole('textbox');
    fireEvent.change(reason, { target: { value: 'The seals might still fit.' } });
    expect(reveal().disabled).toBe(true);
    fireEvent.click(choice('No pages'));
    fireEvent.click(reveal());

    expect(screen.getByText('Pack four boxes')).toBeTruthy();
    expect(screen.getByText('Your selection differed from the pages that needed new seals.')).toBeTruthy();
    expect(screen.getByRole('group').disabled).toBe(true);
    expect(reason.value).toBe('The seals might still fit.');
    expect(reason.readOnly).toBe(true);
    expect(telemetry.track.mock.calls).toEqual([
      ['experiment_action', { view: 'page-challenge', action: 'prediction_revealed', correct: false }],
    ]);

    fireEvent.click(button('Try again'));
    expect(screen.getByText('Pack three boxes')).toBeTruthy();
    expect(screen.getAllByRole('checkbox').every(input => !input.checked)).toBe(true);
    expect(screen.getByRole('group').disabled).toBe(false);
    expect(reason.value).toBe('');
    expect(reason.readOnly).toBe(false);
    expect(reveal().disabled).toBe(true);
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
    expect(screen.getByText('All three pages fit together again. Page 1 kept its original seal.')).toBeTruthy();
    expect(screen.getByText('Your prediction matches the checks.')).toBeTruthy();
  });
});
