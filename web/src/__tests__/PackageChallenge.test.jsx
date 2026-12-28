// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import './fixtures/patience';
import { afterEach, expect, it, vi } from 'vitest';
import { PackageChallenge } from '../lessons/PackageChallenge.jsx';
import { feeRound } from '../lessons/feeRound.js';
import { catalog, url } from '../lessons/catalog';
import { CopyLink } from '../lessons/Classroom';
import { mark } from '../lessons/models';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const example = lang => <PackageChallenge lang={lang} lesson={catalog[lang]['fee-boost']} />;
const button = name => screen.getByRole('button', { name });
const ids = payments => payments.map(payment => payment.id);

it('replays the same block proposals as the simulator and needs a real dependency', () => {
  const base = feeRound(0);
  const mid = feeRound(5);
  const high = feeRound(20);
  expect(ids(base.included)).toEqual(['P1', 'P2', 'P4', 'P5', 'P3']);
  expect(ids(base.waiting)).toEqual(['P6', 'X']);
  expect(mid.included).toEqual(base.included);
  expect(ids(mid.waiting)).toEqual(['Y', 'P6', 'X']);
  expect(mid.pair).toEqual({ fee: 1356, size: 451 });
  expect(ids(high.included)).toEqual(['X', 'Y', 'P1', 'P2', 'P4']);
  expect(high.pair).toEqual({ fee: 4746, size: 451 });
  expect(high.x).toEqual(base.x);
  expect(high.bytes).toBe(1126);
  const separate = feeRound(20, false);
  expect(ids(separate.included)).toContain('Y');
  expect(ids(separate.waiting)).toContain('X');
  expect(separate.pair).toBeNull();
  expect(feeRound(5, false).success).toBe(false);
  expect(mid.included.concat(mid.waiting).map(r => r.fee).sort()).toEqual([226, ...Array(7).fill(1130)].sort());
  expect(mark('BABA')).toEqual([true, true, true, true]);
  expect(mark('BABAA')).toBeNull();
});

it('keeps the original prediction through language and bid changes, then resets the experiment', () => {
  const { rerender } = render(example('en'));
  expect(button('Submit prediction').disabled).toBe(true);
  expect(screen.queryByRole('checkbox')).toBeNull();
  fireEvent.click(screen.getByRole('radio', { name: '20 sat/B' }));
  rerender(example('de'));
  expect(screen.getAllByRole('radio')[1].checked).toBe(true);
  fireEvent.click(button('Vorhersage abgeben'));
  expect(document.activeElement.textContent).toContain('Richtig');
  expect(screen.getByRole('status').textContent).toContain('10,52 sat/B');
  fireEvent.click(screen.getByRole('checkbox'));
  const waiting = () => within(screen.getByRole('list', { name: 'Wartet weiter' }));
  expect(waiting().getByText('X')).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(button('5 sat/B'));
  expect(waiting().getByText('Y')).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('3,01 sat/B');
  rerender(example('en'));
  expect(screen.getByText(/You predicted 20 sat/)).toBeTruthy();
  expect(button('5 sat/B').getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(button('No Y'));
  expect(screen.queryByText('Y')).toBeNull();
  fireEvent.click(button('Predict again'));
  expect(document.activeElement).toBe(screen.getAllByRole('radio')[0]);
  expect(screen.getAllByRole('radio').every(choice => !choice.checked)).toBe(true);
  fireEvent.click(screen.getAllByRole('radio')[0]);
  fireEvent.click(button('Submit prediction'));
  expect(document.activeElement.textContent).toContain('Not quite');
  expect(screen.getByRole('status').textContent).toContain('3.01 sat/B');
});

it('shares only the localized starting case after a prediction', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  render(<>{example('de')}<CopyLink de path={url('de', 'fee-boost')} /></>);
  fireEvent.click(screen.getAllByRole('radio')[1]);
  fireEvent.click(button('Vorhersage abgeben'));
  fireEvent.click(button('Link zur Aufgabe kopieren'));
  expect(await screen.findByText('Link kopiert')).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith(location.origin + '/de/lessons/fee-boost/');
});
