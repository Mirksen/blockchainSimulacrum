// @vitest-environment jsdom
//
// What the usage events say, over real visits. What broke before: a changed setting whose value
// the event did not accept, a first look at a mission counted while another scene was on the
// screen, sharing switched on again without a view or a mission, one event for each keystroke,
// settings the app changed itself counted as the visitor's, and errors without the file they
// arose in. The pages, missions, settings and files come from the app.
import { act, cleanup } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { before, click, closeBrowser, controls, dropped, forget, goTo, loadParts, main, nameOf, open, openBrowser, returning, telemetry, type, visit, wait } from './visit';
import { PAGES, addressOf, desk, offered } from './learner';
import { desktop, rest } from './windows';
import { createTelemetry } from '../../lib/telemetry';
import { MISSIONS } from '../../lib/missions';

beforeAll(loadParts);
beforeEach(() => openBrowser());
afterEach(closeBrowser);

const told = () => visit.events.map(({ event, properties }) => ({ event, ...Object.fromEntries(Object.entries(properties)
  .filter(([key]) => !/^\$|^(event_id|app|schema_version)$/.test(key))) }));
const words = events => events.map(event => JSON.stringify(event)).sort();

describe('a visit', () => {
  // What an open page says by itself; every other event stands for something the visitor did.
  const byItself = (event, guided) => /^(app|view|experiment)_opened$/.test(event) || (guided && event === 'mission_started');

  it('that only looks and waits counts nothing the visitor did', async () => {
    const counted = [];
    const seen = [];
    for (const options of [null, {}, { guided: true }, { steps: true }]) {
      for (const page of PAGES) {
        closeBrowser();
        openBrowser();
        if (options) returning(options);
        await open(page);
        await wait(page === '#/' ? 120_000 : 10_000);
        seen.push(...told().map(({ event }) => event));
        counted.push(...told().filter(({ event }) => !byItself(event, options?.guided)).map(event => `${page} ${JSON.stringify(options)}: ${JSON.stringify(event)}`), ...dropped());
      }
    }
    expect(counted, counted.join('\n')).toEqual([]);
    expect(seen.filter(event => event.endsWith('_opened')).length, 'views opened').toBeGreaterThanOrEqual(4 * PAGES.length);
  });
  it('is opened the same way when sharing is switched on again', async () => {
    const opening = () => words(told().filter(({ event }) => event !== 'app_opened'));
    const views = new Map(MISSIONS.map(mission => [mission.view, mission]));
    let missions = 0;
    for (const [page, options] of [...PAGES.map(page => [page, {}]), ...[...views.values()].map(mission => [addressOf(mission), { guided: true, completed: before(mission) }])]) {
      closeBrowser();
      openBrowser();
      returning({ steps: true, ...options });
      await open(page);
      const first = opening();
      missions += first.filter(event => event.includes('mission_started')).length;
      await act(async () => telemetry.setEnabled(false));
      forget();
      await act(async () => telemetry.setEnabled(true));
      expect(opening(), `${page} ${JSON.stringify(options)}`).toEqual(first);
    }
    expect(missions, 'mission starts, one for each view').toBe(views.size);
  });
});

describe('a mission', () => {
  it.each(MISSIONS.map(mission => [mission.id, mission]))('%s counts as started where it can be seen', async (id, mission) => {
    const starts = () => told().filter(({ event }) => event === 'mission_started');
    returning({ guided: true, steps: true, completed: before(mission) });
    const own = addressOf(mission);
    const others = PAGES.filter(page => page !== own);
    await open(others[0]);
    for (const page of others) {
      await goTo(page);
      expect(starts(), `${id} is not on ${page}`).toEqual([]);
    }
    await goTo(own);
    expect(starts(), own).toEqual([{ event: 'mission_started', mission: id, step: mission.steps[0].id }]);
  });
});

describe('a setting', () => {
  // Around every limit a setting has today, whole numbers and fractions, and both ends of a switch.
  const VALUES = [-1, 0, 0.5, 1, 1.25, 2, 2.5, 3, 9, 10, 10.5, 33.3, 50, 59.9, 99.5, 100, 100.5, 101, 599.5, 600, 601, true, false];
  const NOT_A_SETTING = ['setSigner']; // Who signs a block: a function, not a choice of the visitor.
  const calls = { toggleMiner: miner => [[miner], [miner]], setMinerShare: miner => VALUES.map(value => [miner, value]) };
  const now = () => { const { halvingInterval, targetSeconds, difficulty, settings, participants } = visit.session.getSnapshot();
    return Object.entries({ halvingInterval, targetSeconds, difficulty, ...settings, ...Object.fromEntries(participants.flatMap(({ publicKey, hashpower, minerEnabled }) =>
      [[`hashpower ${publicKey}`, hashpower], [`mining ${publicKey}`, minerEnabled]])) }); };

  it('that changes tells its new value', async () => {
    await desktop();
    const miner = visit.session.getSnapshot().participants.find(({ isMiner }) => isMiner).name;
    const settings = Object.keys(visit.session.actions).filter(name => /^(set|toggle)/.test(name) && !NOT_A_SETTING.includes(name));
    for (const setting of settings) {
      let accepted = 0;
      for (const values of (calls[setting] ?? (() => VALUES.map(value => [value])))(miner)) {
        const was = new Map(now());
        forget();
        visit.session.actions[setting](...values);
        await wait();
        const moved = now().filter(([key, value]) => was.get(key) !== value).map(([, value]) => value);
        // A share is a part of the whole: the event tells the one that was set, others may move.
        if (setting === 'setMinerShare' && moved.length) moved.splice(0, Infinity, visit.session.getSnapshot().participants.find(({ name }) => name === miner).hashpower);
        const sent = told().filter(({ event }) => /^(settings|difficulty)_changed$/.test(event));
        expect(sent.length, `events after ${setting}(${values.join()})`).toBe(moved.length ? 1 : 0);
        if (!moved.length) continue;
        accepted++;
        expect(moved, `${setting}(${values.join()}) sent ${JSON.stringify(sent[0])}`).toContain(sent[0].value);
      }
      expect(accepted, `values "${setting}" accepts; if it needs others, add them to "calls"`).toBeGreaterThanOrEqual(2);
    }
    expect(settings.length, 'settings').toBeGreaterThanOrEqual(8);
  });
});

describe('an error', () => {
  const ORIGIN = location.origin;
  // Every file of the app that may be loaded on demand, as the build names it. The search worker
  // is not part of the page: its errors arrive as messages.
  const files = Object.keys(import.meta.glob(['../../components/**/*.jsx', '../../lessons/**/*.{js,jsx}', '../../i18n/*.js', '../../lib/**/*.js', '!**/*.worker.js']))
    .map(path => `/assets/${path.split('/').at(-1).replace(/\.jsx?$/, '')}-Ab_4-xYz.js`);
  const reported = async (client, stack) => {
    const error = new TypeError('synthetic');
    error.stack = stack;
    forget();
    await client.reportError(error);
    return visit.events[0].properties.$exception_list[0].stacktrace.frames.map(({ filename, lineno, colno }) => `${filename.slice(ORIGIN.length)}:${lineno}:${colno}`);
  };
  // What the three engines write for the same error; `at` is where it arose, `by` who called.
  const ENGINES = {
    Chromium: (at, by) => `TypeError: synthetic\n    at Object.look (${at}:1:234)\n    at async show (${by}:2:3)`,
    'Chromium, a message of two lines': (at, by) => `TypeError: synthetic\nand more\n    at ${at}:1:234\n    at async show (${by}:2:3)`,
    Firefox: (at, by) => `look@${at}:1:234\nasync*show@${by}:2:3\n`,
    'Firefox, outside a function': (at, by) => `@${at}:1:234\nshow@${by}:2:3\n`,
    WebKit: (at, by) => `look@${at}:1:234\nshow@${by}:2:3\n[native code]`,
    'WebKit, outside a function': (at, by) => `${at}:1:234\nmodule code@${by}:2:3`
  };

  it.each(Object.keys(ENGINES))('names the file and the line it arose in, in %s', async engine => {
    const loaded = ['/assets/index-Zy_9-wVu.js'];
    const script = document.head.appendChild(document.createElement('script'));
    script.type = 'text/plain'; // Never run here.
    script.src = loaded[0];
    vi.spyOn(performance, 'getEntriesByType').mockImplementation(kind => kind === 'resource' ? loaded.slice(1).map(path => ({ name: ORIGIN + path })) : []);
    try {
      const client = createTelemetry({ projectToken: 'phc_invariants' }); // The entry file is on the page, the others are not.
      expect(await reported(client, ENGINES[engine](ORIGIN + loaded[0], ORIGIN + loaded[0]))).toEqual([`${loaded[0]}:1:234`, `${loaded[0]}:2:3`]);
      for (const file of files) { // Each of them arrives after the start.
        loaded.push(file);
        expect((await reported(client, ENGINES[engine](ORIGIN + file, ORIGIN + loaded[0])))[0], `the first frame of an error in ${file}`).toBe(`${file}:1:234`);
      }
    } finally { script.remove(); }
    expect(files.length, 'files').toBeGreaterThan(60);
  });
});

describe('typing', () => {
  it('counts once and not for each character', async () => {
    const counted = [];
    const seen = new Set();
    for (const page of PAGES) {
      closeBrowser();
      openBrowser();
      returning({ steps: true });
      await open(page);
      // Some fields only count once something was done with them, so every button is pressed first.
      if (page === '#/') await click(main().querySelector('[data-coach-target="workbench.new-transaction"] button'));
      else for (const button of offered().filter(element => element.matches('button'))) {
        if (!button.isConnected) continue;
        await click(button);
        rest();
      }
      // A field for a number is a list of choices: every number in it is one.
      for (const field of controls(main(), 'textarea, input:not([type="checkbox"], [type="radio"], [type="range"], [type="number"])')) {
        const name = nameOf(field);
        if (seen.has(name) || field.readOnly || !field.isConnected) continue;
        seen.add(name);
        forget();
        for (let length = 1; length <= 12; length++) await type(field, 'twelve chars'.slice(0, length));
        if (visit.events.length > 1) counted.push(`"${name}" on ${page} sent ${visit.events.length} events for 12 characters: ${words(told())[0]}`);
      }
    }
    expect(counted, counted.join('\n')).toEqual([]);
    expect(seen.size, `fields typed into: ${[...seen].join()}`).toBeGreaterThanOrEqual(8);
  });
});

describe('what was started', () => {
  // How a visitor leaves something that runs. A race here never ends by itself.
  const LEAVE = {
    'Pause': () => act(async () => { visit.session.actions.pause(); }),
    'a restart': () => act(async () => { visit.session.actions.reset(); }),
    'another page': () => goTo('#/hash-lab'),
    'closing the page': () => cleanup(),
    'its own end': () => { visit.racing = null; },
    'a block that the chain refuses': () => { visit.racing = null; visit.refused = true; }
  };
  const START = {
    'one block': () => visit.session.actions.mine(),
    'the demo': () => visit.session.actions.startDemo(),
    'Auto-mine': () => { visit.session.actions.setAutoMine(true); visit.session.actions.mine(); },
    'mining an edited block again': () => visit.session.actions.remine(1)
  };
  it.each(Object.keys(START).flatMap(start => Object.keys(LEAVE).map(leave => [start, leave])))('%s ends once, by %s', async (start, leave) => {
    returning();
    await open('#/');
    if (start !== 'the demo') await desk('startDemo');
    rest();
    if (start === 'mining an edited block again') await act(async () => { visit.session.actions.tamper(1, 0, 7); });
    forget();
    visit.racing = () => false;
    await act(async () => { void START[start](); });
    await wait(100);
    const begun = told().filter(({ event }) => event.endsWith('_started'));
    expect(begun.length, `${start} runs`).toBeGreaterThan(0);
    await LEAVE[leave]();
    await wait(500);
    rest();
    await wait(5000);
    for (const { event, operation_id: id } of told().filter(({ event }) => event.endsWith('_started'))) {
      const ends = told().filter(other => new RegExp(`^${event.slice(0, -8)}_(completed|cancelled|failed)$`).test(other.event) && other.operation_id === id);
      expect(ends.length, `ends of ${event} ${id ?? ''}: ${words(ends)}`).toBe(1);
    }
  });
});
