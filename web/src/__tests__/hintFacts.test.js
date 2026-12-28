// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { setLanguage } from '../i18n.js';
import { pages, catalog } from '../lessons/catalog';
import { WORKBENCH_HINTS } from '../lib/hints/workbench';
import { POOL_HINTS } from '../lib/hints/pool';

afterEach(() => setLanguage('en'));

it.each(['en', 'de'])('counts the experiments and predictions as the lessons show them (%s)', async language => {
  await setLanguage(language);
  const experiments = pages.filter(page => page && !['challenge', 'classroom'].includes(page));
  const predictions = Number(catalog[language][''].challenge.match(/\d+/)[0]);
  const { text } = WORKBENCH_HINTS['lesson.labs'];
  expect(text.match(/\d+/g).map(Number)).toEqual([experiments.length, predictions]);
});

it.each(['en', 'de'])('explains the first place with the smallest hash, wherever the ranking is explained (%s)', async language => {
  await setLanguage(language);
  const smallest = language === 'de' ? /kleinste Hash/ : /smallest hash/i;
  for (const text of [WORKBENCH_HINTS['nav.pool'].text, POOL_HINTS['pool.rank'].text]) {
    expect(text).toMatch(smallest);
    expect(text).toMatch(language === 'de' ? /Stellen/ : /digits decide/);
  }
});

it.each(['en', 'de'])('names the characters a public name may have (%s)', async language => {
  await setLanguage(language);
  for (const text of [WORKBENCH_HINTS['next.your-name']().text, POOL_HINTS['pool.name'].text]) expect(text).toMatch(/A–Z, a–z, 0–9/);
});
