// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Experiment } from '../lessons/Experiment';
import { Challenge, Classroom, CopyLink } from '../lessons/Classroom';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const button = name => screen.getByRole('button', { name });

it('requires a prediction, explains the tie and supports manual reordering independently', () => {
  render(<Experiment lang="en" topic="fork" />);
  expect(button('Submit prediction').disabled).toBe(true);
  fireEvent.click(screen.getByRole('radio', { name: 'A1' }));
  fireEvent.click(button('Submit prediction'));
  expect(screen.getByText('Not quite · B2')).toBeTruthy();
  fireEvent.click(button('Next step'));
  fireEvent.click(button('Try free play'));
  fireEvent.click(button('Mine at A'));
  fireEvent.click(button(/^Node B,/));
  fireEvent.click(button('Mine at B'));
  const toggle = screen.getByText(/^Deliver messages manually/);
  fireEvent.click(toggle);
  const queue = within(toggle.parentElement);
  fireEvent.click(queue.getByRole('button', { name: /^A → C · A1/ }));
  fireEvent.click(queue.getByRole('button', { name: /^B → C · B2/ }));
  fireEvent.click(button(/^Node C, tip A1/));
  expect(screen.getByRole('group', { name: 'Local chain' }).textContent).toBe('GA1X');
  expect(screen.getByText(/Equal work. C keeps A1/, { selector: '[role=status]' })).toBeTruthy();
  fireEvent.click(button('Back to steps'));
  expect(screen.getByText('Step 5 / 8')).toBeTruthy();
  fireEvent.click(button('Predict again'));
  expect(button('Submit prediction').disabled).toBe(true);
});

for (const lang of ['en', 'de']) {
  it.each([['fees', 0], ['fork', 1], ['power', 1], ['halving', 0]])(`${lang} %s: an independent new case, explanation, retry and reset`, (topic, answer) => {
    render(<Experiment lang={lang} topic={topic} />);
    const de = lang === 'de';
    fireEvent.click(screen.getAllByRole('radio')[0]);
    fireEvent.click(button(de ? 'Vorhersage abgeben' : 'Submit prediction'));
    const followUp = within(screen.getByText(de ? 'Ein neuer Fall' : 'A new case').parentElement);
    const choices = followUp.getAllByRole('button');
    fireEvent.click(choices[1 - answer]);
    expect(followUp.getByRole('status').textContent).toMatch(/Check again|Prüfe noch einmal/);
    fireEvent.click(choices[answer]);
    expect(followUp.getByRole('status').textContent).toMatch(/Exactly|Genau/);
    fireEvent.click(button(de ? 'Erneut vorhersagen' : 'Predict again'));
    expect(screen.queryByText(de ? 'Ein neuer Fall' : 'A new case')).toBeNull();
  });
}

it('waits for all four answers and starts a clean round', () => {
  render(<Challenge lang="de" />);
  for (const index of [1, 0, 1, 0]) {
    expect(screen.queryByText(/richtig/)).toBeNull();
    fireEvent.click(screen.getAllByRole('radio')[index]);
    fireEvent.click(button('Vorhersage abgeben'));
  }
  expect(screen.getByText('BABA')).toBeTruthy();
  expect(screen.getByText('4 / 4 richtig')).toBeTruthy();
  fireEvent.click(button('Neue Runde'));
  expect(screen.queryByText('BABA')).toBeNull();
  expect(button('Vorhersage abgeben').disabled).toBe(true);
});

it('tallies identical anonymous codes separately and can undo the last one', () => {
  render(<Classroom lang="en" />);
  const input = screen.getByRole('textbox');
  for (const value of ['BA', 'BABA', 'baba']) {
    fireEvent.change(input, { target: { value } });
    fireEvent.click(button('Add pair'));
  }
  expect(screen.getAllByText('2 / 2')).toHaveLength(4);
  expect(screen.getAllByText('Discuss')).toHaveLength(4);
  fireEvent.click(button('Undo last'));
  expect(screen.getAllByText('1 / 1')).toHaveLength(4);
  fireEvent.change(input, { target: { value: 'BABB' } });
  fireEvent.click(button('Add pair'));
  expect(screen.getByText('Discuss').closest('th').textContent).toContain('Halving');
  fireEvent.click(button('Undo last'));
  fireEvent.click(button('Undo last'));
  expect(screen.queryByText('Discuss')).toBeNull();
  expect(localStorage.length).toBe(0);
});

it('only shares the exercise path and offers a copyable URL on clipboard refusal', async () => {
  vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('Denied')) } });
  render(<CopyLink de path="/de/lessons/fees/" />);
  fireEvent.click(button('Link zur Aufgabe kopieren'));
  expect(await screen.findByText(`${location.origin}/de/lessons/fees/`)).toBeTruthy();
});
