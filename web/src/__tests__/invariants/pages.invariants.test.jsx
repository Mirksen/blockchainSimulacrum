// @vitest-environment jsdom
//
// What looking around must not do, on every page. What broke before: explain mode that still
// pressed the focused button on Enter or answered a tap with nothing, tabs and experiments that
// threw away what was typed, a list that started the missions by being opened, and a part that
// stayed empty after one failed request.
// The pages come from the addresses the app links to, the controls from the rendered page.
import { act, fireEvent } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FIELDS, RAIL_KEY, click, closeBrowser, controls, escape, goTo, loadParts, main, nameOf, open, openBrowser, press, returning, textOf, type, visible,
  visit, wait } from './visit';
import { PAGES, changed, lab, offered } from './learner';
import { desktop, plain, windows } from './windows';
import { setHelpMode } from '../../lib/hints/helpMode';

beforeAll(loadParts);
beforeEach(() => openBrowser());
afterEach(closeBrowser);

/** What a visitor would call changed: the address, what is stored, the simulation, the entries and what is open. */
function state() {
  const { blocks, memPool, participants, difficulty, halvingInterval, targetSeconds, settings, run } = visit.session.getSnapshot();
  return JSON.stringify({ address: location.hash, stored: { ...localStorage }, blocks: blocks.length, waiting: memPool.length,
    miners: participants.map(({ name, minerEnabled, hashpower }) => [name, minerEnabled, hashpower]), difficulty, halvingInterval, targetSeconds, settings, run: run.kind,
    entries: [...document.querySelectorAll(FIELDS)].map(field => `${field.value} ${field.checked}`),
    open: [...document.querySelectorAll('[aria-expanded="true"], [aria-pressed="true"], [aria-current], details[open], dialog[open]')].map(nameOf) }, null, 1);
}

// Buttons that every page repeats are tried once.
function fresh(seen) {
  return control => { const name = plain(nameOf(control)); if (seen.has(name)) return false; seen.add(name); return true; };
}

describe('explain mode', () => {
  const inMode = async page => { setHelpMode(false); await goTo(page); await act(async () => setHelpMode(true)); };
  const outside = control => !control.closest('[data-hint-help-ui], [data-hint-help-toggle]');

  it('explains a control and never uses it', async () => {
    await desktop();
    const did = [];
    const seen = new Set();
    for (const page of PAGES) {
      await inMode(page);
      const before = state();
      for (const control of controls(document.querySelector('.app-shell')).filter(outside).filter(fresh(seen))) {
        for (const [way, use] of [['Enter', () => press(control, 'Enter')], ['Space', () => press(control, ' ')], ['A click', () => click(control)]]) {
          await use();
          if (state() === before) continue;
          did.push(`${way} on "${nameOf(control)}" in ${page} did what the control does`);
          await inMode(page);
          break;
        }
      }
    }
    expect(did, did.join('\n')).toEqual([]);
    expect(seen.size, 'different controls tried').toBeGreaterThan(150);
  });

  it('answers every tap', async () => {
    await desktop();
    let under = null;
    Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: () => { const path = []; for (let node = under; node; node = node.parentElement) path.push(node); return path; } });
    const silent = [];
    const seen = new Set();
    let empty = 0;
    for (const page of PAGES) {
      await inMode(page);
      const places = [...controls(document.querySelector('.app-shell')), ...document.querySelectorAll('.app-shell h2, .app-shell h3, .app-shell p, .app-shell td, .app-shell svg, .app-shell section')]
        .filter(visible).filter(outside).filter(fresh(seen));
      for (const place of places) {
        under = place;
        const shield = document.querySelector('.hint-help-catch');
        const rest = 'Tap anything to see what it means.';
        fireEvent.pointerDown(shield, { pointerType: 'touch' });
        fireEvent.click(shield, { clientX: 5, clientY: 5 });
        await wait();
        const bubble = document.querySelector('[role="tooltip"].hint-layer');
        const banner = textOf(document.querySelector('.hint-help-banner'));
        if (!bubble) empty++;
        if (!bubble && banner.includes(rest)) silent.push(`"${nameOf(place)}" (${place.localName}) in ${page}`);
      }
    }
    delete document.elementsFromPoint;
    expect(silent, `a tap on these changed nothing:\n${silent.join('\n')}`).toEqual([]);
    expect(seen.size, 'different places tapped').toBeGreaterThan(300);
    expect(empty, 'places without an explanation of their own').toBeGreaterThan(20);
  });
});

describe('tabs', () => {
  // Tabs of one lab: buttons of a navigation that say which of them is pressed.
  const tabs = () => controls(main(), 'nav button[aria-pressed]');
  const choices = () => controls(lab(), FIELDS).filter(field => !field.readOnly)
    .map(field => `${nameOf(field)} = ${field.type === 'radio' || field.type === 'checkbox' ? field.checked : field.value}`)
    .concat(controls(lab(), 'button[aria-pressed="true"]').map(button => `pressed ${nameOf(button)}`));

  it('keep every entry while another one is open', async () => {
    const groups = new Map();
    for (const page of PAGES) {
      closeBrowser();
      openBrowser();
      returning();
      await open(page);
      const names = tabs().map(nameOf);
      if (names.length > 1 && !groups.has(names.join())) groups.set(names.join(), page);
    }
    expect(groups.size, 'labs with tabs').toBeGreaterThanOrEqual(2);
    let entries = 0;
    for (const [names, page] of groups) {
      closeBrowser();
      openBrowser();
      returning();
      await open(page);
      const left = [];
      for (let at = 0; at < tabs().length; at++) {
        await click(tabs()[at]);
        const name = nameOf(tabs()[at]);
        for (const field of offered().filter(item => item.matches('textarea, input:not([type="checkbox"], [type="radio"])'))) {
          if (!field.isConnected) continue;
          await type(field, field.type === 'range' ? field.max : /^\d+$/.test(field.value) ? '5' : changed(field.value || 'abc', 1, 1));
          entries++;
        }
        for (const field of offered().filter(item => item.matches('input[type="radio"]:not(:checked)')).slice(-1)) await click(field);
        left.push([name, choices()]);
      }
      for (const [at, [name, chosen]] of left.entries()) {
        await click(tabs()[at]);
        expect(choices(), `"${name}" (${page}) after ${names}`).toEqual(chosen);
      }
    }
    expect(entries, 'entries typed').toBeGreaterThanOrEqual(8);
  });
});

// Panels whose open state is a setting of its own: the ticker, and the mission rail once the missions are on.
// With the missions off, opening their list must not switch them on.
const REMEMBERED = guided => ['proofofwork-ticker-hidden', ...(guided ? [RAIL_KEY] : [])];

describe('a list, menu or panel', () => {
  it('opens and closes without a trace', async () => {
    const traces = [];
    let count = 0;
    for (const guided of [false, true]) {
      closeBrowser();
      openBrowser();
      await desktop({ guided });
      const seen = new Set();
      for (const page of PAGES) {
        await goTo(page);
        const trace = () => Object.entries({ address: location.hash, 'length of the history': history.length, blocks: visit.session.getSnapshot().blocks.length, ...localStorage })
          .filter(([key]) => !REMEMBERED(guided).includes(key));
        const before = new Map(trace());
        const differs = () => trace().filter(([key, value]) => before.get(key) !== value).map(([key]) => key).join(', ');
        for (const control of controls(document.body, '[aria-expanded], [aria-haspopup], summary').filter(fresh(seen))) {
          if (!control.isConnected) continue;
          const name = nameOf(control);
          await click(control);
          count++;
          const opened = differs();
          if (windows().length) await escape();
          else if (control.isConnected) await click(control);
          const closed = differs();
          if (!opened && !closed) continue;
          traces.push(`"${name}" in ${page}${guided ? ' with the missions on' : ''} changed: ${opened || closed}`);
          break;
        }
      }
    }
    expect(traces, traces.join('\n')).toEqual([]);
    expect(count, 'lists, menus and panels opened').toBeGreaterThanOrEqual(30);
  });
});

describe('a new page', () => {
  it('takes the focus once and leaves it to the visitor from then on', async () => {
    await desktop();
    const taken = [];
    for (const page of PAGES) {
      await act(async () => {
        history.pushState(null, '', `/${page}`);
        globalThis.dispatchEvent(new PopStateEvent('popstate'));
      });
      await wait(50);
      const [first] = controls(main());
      if (!first) continue;
      act(() => first.focus());
      await act(async () => { globalThis.dispatchEvent(new HashChangeEvent('hashchange')); });
      await wait(50);
      if (document.activeElement !== first) taken.push(`${page} took the focus from "${nameOf(first)}"`);
    }
    expect(taken, taken.join('\n')).toEqual([]);
  });
});

describe('a field', () => {
  const TEXT = 'textarea, input:not([type="checkbox"], [type="radio"], [type="range"], [type="number"])';
  const fields = () => controls(main(), TEXT).filter(field => !field.readOnly);
  /** What the page says after `entries` went into one of its fields. */
  async function after(page, index, entries) {
    closeBrowser();
    openBrowser();
    returning({ steps: true });
    await open(page);
    const field = fields()[index];
    if (!field) return null;
    for (const entry of entries) await type(field, entry);
    return { name: nameOf(field), page: `${textOf(main())}\n${[...main().querySelectorAll(FIELDS)].map(({ value }) => value).join('\n')}` };
  }

  it('ends the same, typed letter by letter or entered at once', async () => {
    // The hash lab counts every new text as a try and stops at a hash that starts with 0. No beginning of this text has one.
    const text = 'two words';
    const letters = Array.from(text, (_, at) => text.slice(0, at + 1));
    const differ = [];
    let tried = 0;
    for (const page of PAGES) for (let index = 0; ; index++) {
      const typed = await after(page, index, letters);
      if (!typed) break;
      tried++;
      if (typed.page !== (await after(page, index, [text])).page) differ.push(`"${typed.name}" on ${page}`);
    }
    expect(differ, differ.join('\n')).toEqual([]);
    expect(tried, 'fields').toBeGreaterThan(5);
  });
});

describe('a part whose data did not come', () => {
  const lines = () => textOf(main()).split('\n');
  let parts = 0;

  it.each(PAGES)('of %s is there on request or by itself once the server answers again', async page => {
    const visitPage = async () => { closeBrowser(); openBrowser(); returning(); };
    await visitPage();
    await open(page);
    await wait(100);
    const usual = { names: controls(main()).map(nameOf), lines: lines() };
    await wait(120_000);
    const later = lines();
    await visitPage();
    visit.down = true;
    await open(page);
    await wait(100);
    visit.down = false;
    if (lines().join() !== usual.lines.join()) parts++;
    // What is only there after a failure is the way out of it. One way may turn another one back into the usual button.
    const ways = controls(main()).map(nameOf).filter(name => !usual.names.includes(name));
    for (const name of ways) for (const control of controls(main()).filter(item => nameOf(item) === name).slice(0, 1)) await click(control);
    await wait(120_000);
    const now = lines();
    expect(later.filter(line => !now.includes(line)), `${page} stays without this; offered: ${ways.join(', ') || 'nothing'}`).toEqual([]);
    expect(document.activeElement, 'the focus after the way out').not.toBe(ways.length ? document.body : null);
  });
  it('is missing on some page', () => { expect(parts).toBeGreaterThanOrEqual(2); });
});
