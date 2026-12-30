// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { locale, setLanguage, t, useLanguage } from '../i18n.js';
import { preferredLanguage } from '../i18n/preference.js';
import { initialProgress, MISSIONS, reduce, textOf } from '../lib/missions';
import { questions } from '../lib/missionQuestions';
import { stopsFor } from '../lib/tour';
import { hint } from '../lib/hints/stepped';
import { ShippingQuestion } from '../components/ShippingQuestion';

const switchTo = lang => act(async () => { await setLanguage(lang); });
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  history.replaceState(null, '', '/');
  await setLanguage('en', false);
});

it('prefers explicit links, then a saved choice, then browser language; a blocked store still permits switching', async () => {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue('de-AT');
  expect(preferredLanguage()).toBe('de');
  await setLanguage('en');
  expect(preferredLanguage()).toBe('en');
  history.replaceState(null, '', '/?lang=de#/chain-lab/repair');
  expect(preferredLanguage()).toBe('de');
  await setLanguage('en');
  expect(location.search + location.hash).toBe('?lang=en#/chain-lab/repair');
  history.replaceState(null, '', '/?lang=unsupported');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  await setLanguage(preferredLanguage());
  expect(locale()).toBe('de');
  expect(document.documentElement.lang).toBe('de');
  await expect(setLanguage('fr')).rejects.toThrow(RangeError);
  expect(locale()).toBe('de');
});

it('translates both tones, all missions, questions, tour and hints from the current snapshot, not module initialization', async () => {
  const progress = reduce(initialProgress(), { type: 'copy_tried', kind: 'photo' });
  const snapshot = JSON.stringify(progress);
  const collect = () => MISSIONS.map(mission => ({
    id: mission.id,
    titles: ['plain', 'technical'].map(tone => textOf(mission.title, tone)),
    instructions: mission.steps.map(step => textOf(step.text)),
    prediction: questions[mission.id].predict,
    expected: questions[mission.id].expected,
    why: questions[mission.id].reason
  }));
  const en = collect();
  const tour = stopsFor('technical');
  const explanation = hint('block.nonce')['data-hint'];
  await setLanguage('de');
  collect().forEach((mission, index) => {
    expect(mission.id).toBe(en[index].id);
    expect(mission.expected).toBe(en[index].expected);
    expect(mission.prediction).not.toBe(en[index].prediction);
    expect(mission.why).not.toBe(en[index].why);
    expect(mission.instructions).not.toEqual(en[index].instructions);
  });
  expect(stopsFor('technical')).not.toEqual(tour);
  expect(hint('block.nonce')['data-hint']).not.toEqual(explanation);
  expect(JSON.stringify(progress)).toBe(snapshot);
  await setLanguage('en');
  expect(collect()).toEqual(en);
});

it('keeps entered data literal, and detects missing messages or interpolation arguments', async () => {
  await setLanguage('de');
  expect(t('{coinName} · virtual', { coinName: '<b>{coinName}</b>' })).toContain('<b>{coinName}</b>');
  expect(() => t('Missing example')).toThrow(/Missing translation/);
  expect(() => t('{coinName} · virtual', {})).toThrow(/coinName/);
});

function Shipping() {
  useLanguage();
  return <ShippingQuestion random={() => 0.9} />;
}

it('keeps a prediction, free text and computed result across both switches', async () => {
  render(<Shipping />);
  fireEvent.click(document.querySelector('summary'));
  fireEvent.click(screen.getAllByRole('radio')[0]);
  const reason = screen.getByRole('textbox');
  fireEvent.change(reason, { target: { value: 'A → B {note}' } });
  await switchTo('de');
  expect(screen.getAllByRole('radio')[0].checked).toBe(true);
  expect(screen.getByRole('textbox').value).toBe('A → B {note}');
  fireEvent.click(screen.getByRole('button'));
  const result = [...document.querySelectorAll('meter')].map(element => element.value);
  expect(result).toHaveLength(2);
  await switchTo('en');
  expect(screen.getByText('You chose to ship now.')).toBeTruthy();
  expect([...document.querySelectorAll('meter')].map(element => element.value)).toEqual(result);
});
