// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import './fixtures/patience';
import { afterEach, expect, it, vi } from 'vitest';
import { Experiment } from '../lessons/Experiment';
import { Challenge, Classroom, CopyLink } from '../lessons/Classroom';
import { Lesson } from '../lessons/Lesson';
import { pages, url } from '../lessons/catalog';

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
  fireEvent.click(button(/^Node B /));
  fireEvent.click(button('Mine at B'));
  const toggle = screen.getByText(/^Deliver messages manually/);
  fireEvent.click(toggle);
  const queue = within(toggle.parentElement);
  fireEvent.click(queue.getByRole('button', { name: /^A → C · A1/ }));
  fireEvent.click(queue.getByRole('button', { name: /^B → C · B2/ }));
  const node = button(/^Node C A1 Waiting/);
  expect(node.getAttribute('aria-description')).toBe('Tip A1');
  fireEvent.click(node);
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
    expect(document.activeElement).toBe(document.body);
    const de = lang === 'de';
    fireEvent.click(screen.getAllByRole('radio')[0]);
    fireEvent.click(button(de ? 'Vorhersage abgeben' : 'Submit prediction'));
    const followUp = within(screen.getByText(de ? 'Ein neuer Fall' : 'A new case').parentElement);
    const choices = followUp.getAllByRole('button');
    fireEvent.click(choices[1 - answer]);
    expect(followUp.getByRole('status').textContent).toMatch(/Check again|Prüfe noch einmal/);
    fireEvent.click(choices[answer]);
    expect(followUp.getByRole('status').textContent).toMatch(/Exactly|Genau/);
    const retry = button(de ? 'Erneut vorhersagen' : 'Predict again');
    retry.focus();
    fireEvent.click(retry);
    expect(document.activeElement).toBe(screen.getAllByRole('radio')[0]);
    expect(screen.getAllByRole('radio').every(input => !input.checked)).toBe(true);
    expect(screen.queryByText(de ? 'Ein neuer Fall' : 'A new case')).toBeNull();
  });
}

it('waits for all four answers and starts a clean round', () => {
  render(<Challenge lang="de" />);
  expect(document.activeElement).toBe(document.body);
  for (const index of [1, 0, 1, 0]) {
    expect(screen.queryByText(/richtig/)).toBeNull();
    fireEvent.click(screen.getAllByRole('radio')[index]);
    fireEvent.click(button('Vorhersage abgeben'));
    expect(document.activeElement).toBe(screen.queryAllByRole('radio')[0] ?? screen.getByRole('heading', { level: 2 }));
  }
  expect(screen.getByText('BABA')).toBeTruthy();
  expect(screen.getByText('4 / 4 richtig')).toBeTruthy();
  button('Neue Runde').focus();
  fireEvent.click(button('Neue Runde'));
  expect(screen.getByRole('heading', { name: '1 / 4 · Gebühren' })).toBeTruthy();
  expect(document.activeElement).toBe(screen.getAllByRole('radio')[0]);
  expect(screen.getAllByRole('radio').every(input => !input.checked)).toBe(true);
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

it.each(pages.filter(Boolean))('%s: an answer from the clipboard stays with the address that was copied', async page => {
  /** @type {{ href: string, resolve: () => void, reject: (reason: Error) => void }[]} */
  const copies = [];
  vi.stubGlobal('navigator', { clipboard: { writeText: href => new Promise((resolve, reject) => copies.push({ href, resolve, reject })) } });
  const lesson = lang => <Lesson lang={lang} page={page} onLanguage={() => {}} />;
  const { rerender } = render(lesson('en'));
  const copy = async de => fireEvent.click(await screen.findByRole('button', { name: de ? 'Link zur Aufgabe kopieren' : 'Copy exercise link' }));
  const answers = () => [...document.querySelectorAll('.actions > [role=status]')].map(status => status.textContent);
  const settle = (index, how) => act(async () => copies[index][how](new Error('Denied')));

  await copy();
  await settle(0, 'resolve');
  expect(answers()).toEqual(['Link copied']);
  rerender(lesson('de'));
  expect(answers()).toEqual(['']);
  rerender(lesson('en'));
  expect(answers()).toEqual(['']);

  for (const how of ['resolve', 'reject']) {
    await copy();
    rerender(lesson('de'));
    await settle(copies.length - 1, how);
    expect(answers()).toEqual(['']);
    rerender(lesson('en'));
    expect(answers()).toEqual(['']);
  }

  rerender(lesson('de'));
  await copy(true);
  await settle(3, 'resolve');
  expect(answers()).toEqual(['Link kopiert']);
  expect(copies.map(({ href }) => href)).toEqual(['en', 'en', 'en', 'de'].map(lang => location.origin + url(lang, page === 'classroom' ? 'challenge' : page)));
});

it('a language switch takes the answer about the link, not the class result', async () => {
  vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
  const lesson = lang => <Lesson lang={lang} page="classroom" onLanguage={() => {}} />;
  const { rerender } = render(lesson('en'));
  const input = () => /** @type {HTMLInputElement} */ (screen.getByRole('textbox'));
  fireEvent.change(input(), { target: { value: 'BABA' } });
  fireEvent.click(button('Add pair'));
  fireEvent.change(input(), { target: { value: 'AB' } });
  fireEvent.click(button('Copy exercise link'));
  expect(await screen.findByText('Link copied')).toBeTruthy();
  for (const lang of ['de', 'en']) {
    rerender(lesson(lang));
    expect(screen.queryByText(/^Link (copied|kopiert)$/)).toBeNull();
    expect(screen.getAllByText('1 / 1')).toHaveLength(4);
    expect(input().value).toBe('AB');
  }
});
