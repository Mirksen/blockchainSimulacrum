// @vitest-environment jsdom
//
// What the browser keeps and what it asks for. What broke before: the chosen theme was gone after
// every reload, and the privacy page did not say that the browser asks the leaderboard server
// before anything is mined. The settings are found in the rendered menus, the stored names in the
// source and in the storage, the requests in the visits.
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { click, closeBrowser, controls, escape, goTo, loadParts, nameOf, open, openBrowser, reload, returning, telemetry, type, visit, wait } from './visit';
import { PAGES, desk } from './learner';
import { desktop, payment, plain, rest, windows } from './windows';
import { preferredLanguage } from '../../i18n/preference';
import { setLanguage } from '../../i18n.js';

beforeAll(loadParts);
beforeEach(() => openBrowser());
afterEach(async () => { await setLanguage('en', false); closeBrowser(); });

// Everything the app stores. `setting`: a control of the frame changes it. `privacy`: how the
// privacy page names it, in English and in German.
const DISPLAY = [/display settings between visits/, /speichert der Browser .* deine Anzeigeeinstellungen/];
const CHAIN = [/Your browser saves your simulated chain, wallets, keys, seed words, transaction references/,
  /speichert der Browser deine simulierte Kette, Wallets, Schlüssel, Wiederherstellungswörter, Verwendungszwecke/];
const STORED = {
  'proofofwork-light': { setting: true, privacy: DISPLAY },
  'proofofwork-step-by-step': { setting: true, privacy: DISPLAY },
  'proofofwork-ticker-hidden': { setting: true, privacy: DISPLAY },
  'proofofwork-chain-view': { setting: true, privacy: DISPLAY },
  'proofofwork-mining-shortcut': { setting: true, privacy: DISPLAY },
  'proofofwork-language': { setting: true, privacy: DISPLAY },
  'proofofwork-rail-collapsed': { privacy: DISPLAY },
  'proofofwork-panorama-intro': { privacy: DISPLAY },
  'proofofwork-tour-seen': { privacy: DISPLAY },
  'proofofwork-introduction-seen': { privacy: DISPLAY },
  'pow.analytics.enabled': { setting: true, privacy: [/Your choice is saved in your browser/, /Dein Browser speichert deine Wahl/] },
  'proofofwork-pool-name': { setting: true, privacy: [/Your browser saves .* miner name/, /speichert der Browser .* Miner-Namen/] },
  'proofofwork-coin-name': { setting: true, privacy: [/Your browser saves .* coin name/, /speichert der Browser .* Coin-Namen/] },
  'proofofwork-chain': { privacy: CHAIN },
  // The number of that save and a name the tab draws at every load, so two tabs notice each other. It never leaves the browser.
  'proofofwork-chain-stamp': { privacy: CHAIN },
  'proofofwork-missions': { privacy: [/Your browser saves .* mission progress/, /speichert der Browser .* Missionsfortschritte/] },
  'proofofwork-start': { privacy: [/Your browser saves .* mission progress/, /speichert der Browser .* Missionsfortschritte/] },
  // The file of the version this tab was reloaded for. It says nothing about the visitor and goes with the tab.
  'proofofwork-reloaded-for': { privacy: null }
};

const FRAME = '.top-bar, .leaderboard-ticker, .wb-rail, .wb-mbar, .chain-view-switch, .settings-dialog, .name-dialog';
const inFrame = () => controls(document.body, 'button, select, input').filter(control => control.closest(FRAME));
const row = control => `${plain(nameOf(control))} = ${['aria-pressed', 'aria-checked', 'aria-expanded'].map(name => control.getAttribute(name)).filter(Boolean).join() ||
  (control.matches('input, select') ? /checkbox|radio/.test(control.type) ? control.checked : control.value : '')}`;
const button = name => controls(document.body, '.top-bar button').find(control => nameOf(control) === name);
const openMenu = async () => {
  const more = document.querySelector('.top-bar-more');
  if (more.getAttribute('aria-expanded') !== 'true') await click(more);
  for (const summary of document.querySelectorAll('.top-bar-menu details:not([open]) summary')) summary.parentElement.open = true;
  await wait();
};
const PLACES = {
  page: async () => {},
  menu: openMenu,
  'the settings': async () => { await openMenu(); await click(button('Settings')); },
  'the name': async () => click(document.querySelector('.pan-identity'))
};
async function show(place) {
  for (let i = 0; i < 4 && (windows().length || document.querySelector('.top-bar-menu')); i++) await escape();
  if (location.hash !== '#/') await goTo('#/');
  await PLACES[place]();
}
/** What the frame of the app says about its settings, place by place. */
async function survey() {
  const rows = [`theme = ${document.documentElement.dataset.theme}`];
  for (const place of Object.keys(PLACES)) {
    await show(place);
    rows.push(...inFrame().map(control => `${place}: ${row(control)}`));
  }
  await show('page');
  return rows;
}
/** A page load: what main.jsx reads before the first picture, then the app. */
async function restart() {
  await wait(5000); // The chain is saved a moment later.
  await setLanguage('en', false);
  await reload();
  telemetry.synchronize();
  await setLanguage(preferredLanguage(), false);
  await wait();
}

describe('a setting', () => {
  // These end with the visit on purpose.
  const VISIT_ONLY = {
    Sound: 'starts on in every visit (web/DESIGN.md, "Sound")',
    'Coin name': 'follows the miner name until the visitor sets one (web/DESIGN.md, "Experiment settings")',
    'Explain mode': 'a mode that Done ends',
    Missions: 'a look at the list; a start choice switches the missions on'
  };
  const kept = rows => rows.filter(text => !Object.keys(VISIT_ONLY).some(name => text.includes(`: ${name}`)));

  it('is the same after a reload', async () => {
    visit.narrow = true; // The narrow layout has every control of the wide one, and its own.
    await desktop();
    const before = await survey();
    const used = new Set();
    for (const place of Object.keys(PLACES).reverse()) {
      for (;;) {
        await show(place);
        // A control as it was at the start: one that something else has changed since stays as it is.
        const control = inFrame().find(element => !used.has(row(element)) && before.includes(`${place}: ${row(element)}`) && !element.matches('.language-switch'));
        if (!control) break;
        used.add(row(control));
        if (control.matches('input:not([type="checkbox"])')) {
          await type(control, control.type === 'number' ? String(Number(control.value) + 3) : 'Synthetic');
          await click(control.closest('dialog').querySelector('.btn-emphasized, [class*="done"]'));
        } else await click(control);
        rest();
      }
    }
    const after = await survey();
    await restart();
    const now = await survey();
    expect(kept(now), 'the settings after a reload').toEqual(kept(after));
    const changed = kept(after).filter(text => !before.includes(text));
    expect(changed.length, `changed: ${changed.join('; ')}`).toBeGreaterThanOrEqual(8);
    const missing = Object.keys(STORED).filter(key => STORED[key].setting && key !== 'proofofwork-language' && localStorage.getItem(key) === null);
    expect(missing, 'settings no control of the frame has changed').toEqual([]);
  });
  it('is the same after a reload, also the language', async () => {
    await desktop();
    const [heading, theme] = [document.title, document.documentElement.lang];
    await click(controls(document.body, '.language-switch')[0]);
    const after = [document.documentElement.lang, nameOf(document.querySelector('.top-bar-more'))];
    expect(after[0]).not.toBe(theme);
    await restart();
    expect([document.documentElement.lang, nameOf(document.querySelector('.top-bar-more'))], heading).toEqual(after);
  });
});

const page = file => readFileSync(`${import.meta.dirname}/../../../public/${file}`, 'utf8').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ');
const PRIVACY = ['privacy.html', 'de/privacy.html'].map(file => [file, page(file)]);
const unnamed = (name, words) => PRIVACY.flatMap(([file, text], language) => words[language].test(text) ? [] : [`${file} does not tell about ${name}: ${words[language]}`]);

describe('what is stored', () => {
  const sources = Object.entries(import.meta.glob(['../../**/*.{js,jsx}', '!../../**/__tests__/**'], { query: '?raw', import: 'default', eager: true }));

  it('is declared here and named on both privacy pages', async () => {
    const written = new Map();
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) { written.set(key, value); setItem.call(this, key, value); });
    await desktop({ guided: true });
    for (const place of PAGES) await goTo(place);
    for (const [file, text] of sources) for (const [, key] of text.matchAll(/'((?:proofofwork-|pow\.)[\w.-]+)'/g)) written.set(key, file);
    expect([...written].filter(([key]) => !STORED[key]).map(([key, where]) => `"${key}" (${where}) is not on the list of this test`)).toEqual([]);
    expect(written.size, 'names of stored values').toBeGreaterThanOrEqual(Object.keys(STORED).length);
    expect(Object.entries(STORED).flatMap(([key, { privacy }]) => privacy ? unnamed(key, privacy) : [])).toEqual([]);
  });
});

describe('what is asked for', () => {
  // Every request to another server; `before`: a visitor who never mined causes it too.
  const API = 'https://api.proofofwork.fyi';
  const RANKINGS = [/also asks this server for the rankings.*, even before you mine/, /Schon bevor du einen Block findest, fragt dein Browser dort die Bestenliste/];
  const ASKED = {
    [`GET ${API}/api/leaderboard`]: { before: true, privacy: RANKINGS },
    [`GET ${API}/api/miner`]: { before: true, privacy: RANKINGS },
    [`GET ${API}/api/rounds`]: { before: true, privacy: RANKINGS },
    [`GET ${API}/api/challenge`]: { before: true, privacy: [/using your miner name, for a mining round, even before you mine/, /Schon bevor du einen Block findest, .* mit deinem Miner-Namen eine Mining-Runde ab/] },
    [`POST ${API}/api/shares`]: { privacy: [/Blocks you mine are submitted to the shared leaderboard at api\.proofofwork\.fyi/, /Blöcke, die du findest, werden an die gemeinsame Bestenliste unter api\.proofofwork\.fyi übermittelt/] },
    'POST https://eu.i.posthog.com/i/v0/e/': { before: true, privacy: [/sends usage events to PostHog/, /sendet die Website Nutzungsereignisse an PostHog/] }
  };
  const asked = () => [...new Set(visit.requests.filter(({ origin }) => origin !== location.origin).map(({ method, origin, path }) => `${method} ${origin}${path}`))];

  it('is declared here and named on both privacy pages', async () => {
    returning();
    await open('#/');
    rest();
    for (const place of PAGES) await goTo(place);
    await goTo('#/pool');
    await click(controls(document.querySelector('main'), 'button').at(-1));
    await wait(60_000);
    const early = asked();
    await goTo('#/');
    await desk('startDemo');
    await payment();
    await desk('mine');
    await wait(5000);
    const all = asked();
    expect(all.filter(request => !ASKED[request]), 'requests that are not on the list of this test').toEqual([]);
    expect(early.filter(request => !ASKED[request].before), 'requests before anything was mined').toEqual([]);
    expect(Object.keys(ASKED).filter(request => !all.includes(request)), 'requests of the list that no visit makes').toEqual([]);
    expect(Object.entries(ASKED).flatMap(([request, { privacy }]) => unnamed(request, privacy))).toEqual([]);
  });
});
