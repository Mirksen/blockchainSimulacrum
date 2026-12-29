// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { FindNotice } from '../components/workbench/FindNotice';

afterEach(() => { cleanup(); document.body.replaceChildren(); });

const find = { id: '00ab', winner: 'Hal', index: 3, zeros: 2, name: 'Mirko', mined: true };
const identity = (state, more = {}) => ({ signingName: 'Mirko', valid: true, entry: state && { state, height: 3, zeros: 2 }, ...more });
const notice = () => document.querySelector('.pan-success');
const parts = () => [...notice().children].map(part => part.textContent);
const said = () => screen.getByRole('status').textContent;
function place(markup) {
  document.body.insertAdjacentHTML('beforeend', markup);
  return document.body.lastElementChild;
}

it('takes the ticker, then the card, and the top of the view where there is neither', () => {
  const card = place('<div class="wb-next"></div>');
  const ticker = place('<button class="leaderboard-ticker-button" aria-label="Open the leaderboard"></button>');
  const { rerender } = render(<FindNotice find={find} identity={identity()} />);
  expect(notice().parentElement).toBe(ticker);
  // The link keeps its own name and the notice is only seen there.
  expect(notice().getAttribute('aria-hidden')).toBe('true');
  expect(screen.getByRole('button', { name: 'Open the leaderboard' })).toBe(ticker);
  ticker.classList.remove('leaderboard-ticker-button');
  rerender(<FindNotice find={{ ...find }} identity={identity()} />);
  expect(notice().parentElement).toBe(card);
  card.classList.remove('wb-next');
  rerender(<FindNotice find={{ ...find }} identity={identity()} />);
  expect(notice().parentElement.className).toBe('find-notice');
});

it('names the visitor only for a block that goes to the leaderboard', () => {
  const rows = [{ name: 'other', rank: 1 }, { name: 'Mirko', rank: 2 }];
  const { rerender } = render(<FindNotice find={find} identity={identity('sending')} boardRows={rows} />);
  expect(parts()).toEqual(['Mirko', 'Hal mined your block #3 · 2 zeros']);
  rerender(<FindNotice find={find} identity={identity('accepted')} boardRows={rows} />);
  expect(parts()).toEqual(['#2 · Mirko', 'Hal mined your block #3 · 2 zeros']);
  rerender(<FindNotice find={find} identity={identity('failed')} boardRows={rows} />);
  expect(notice().textContent).toBe('Hal mined your block #3 · 2 zeros');
});

it('calls a block under an invalid name local and leaves the name out', () => {
  const name = 'Alpengrün';
  render(<FindNotice find={{ ...find, name }} identity={identity('local', { signingName: name, valid: false })} />);
  expect(parts()).toEqual(['Local only', 'Hal mined your block #3 · 2 zeros']);
  expect(said()).toBe('Local only: Hal mined your block #3 · 2 zeros');
});

it('says each find once: a later answer changes the line, not what is read aloud', () => {
  const { rerender } = render(<FindNotice find={null} identity={identity()} />);
  const region = screen.getByRole('status');
  expect(region.textContent).toBe('');
  rerender(<FindNotice find={find} identity={identity('sending')} />);
  const first = said();
  rerender(<FindNotice find={find} identity={identity('accepted')} boardRows={[{ name: 'Mirko', rank: 1 }]} />);
  expect(said()).toBe(first);
  rerender(<FindNotice find={{ ...find, id: '00cd', index: 4 }} identity={identity('accepted')} />);
  expect(said()).toBe('Hal mined your block #4 · 2 zeros');
  // The answer about #3 says nothing about #4.
  expect(notice().textContent).toBe('Hal mined your block #4 · 2 zeros');
  expect(screen.getByRole('status')).toBe(region);
});
