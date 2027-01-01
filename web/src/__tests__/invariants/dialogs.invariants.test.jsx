// @vitest-environment jsdom
//
// Every dialog, sheet and drawer of the app. What broke before: a dialog that kept a half-typed
// entry although it was left with Escape, a wrong entry that vanished on Done, a window that was
// thrown away and built again when its subject changed or a block arrived, a mode that only one
// drawer can switch off and that outlived it, and a window that Back left open over another page.
// windows.js finds the windows by pressing every button once, so a new one is included.
import { fireEvent } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FIELDS, click, closeBrowser, controls, escape, goTo, loadParts, nameOf, openBrowser, seeded, textOf, type, visit,
  wait } from './visit';
import { desk } from './learner';
import { desktop, findWindows, openerOf, openers, payment, plain, rest, titleOf, windows } from './windows';

const PLACES = ['#/', '#/chain-lab', '#/pool'];
let all = [];
beforeAll(async () => {
  await loadParts();
  for (const steps of [true, false]) {
    openBrowser();
    await desktop({ steps });
    for (const found of await findWindows(PLACES)) if (!all.some(item => item.title === found.title && item.opener === found.opener)) all.push({ ...found, steps });
    closeBrowser();
  }
});
beforeEach(() => openBrowser());
afterEach(closeBrowser);

it('finds the windows of the app', () => {
  expect(all.length).toBeGreaterThanOrEqual(15);
});

/** Opens one window after the other on the same page and hands each to `check`. */
async function each(check) {
  let count = 0;
  const seen = new Set();
  for (const steps of [true, false]) {
    closeBrowser();
    openBrowser();
    await desktop({ steps });
    // Ways that press another button first come last: that button may raise the difficulty.
    for (const entry of all.filter(item => item.steps === steps).sort((a, b) => Boolean(a.via) - Boolean(b.via))) {
      await goTo(entry.place);
      const way = entry.via && !openerOf(entry) && openers().find(control => plain(nameOf(control)) === entry.via);
      if (way) await click(way);
      const opener = openerOf(entry);
      if (!opener) continue; // A button that comes and goes; the window has another one, see below.
      await click(opener);
      const window = windows().at(-1);
      expect(window && titleOf(window), `"${entry.opener}" in ${entry.place}`).toBe(entry.title);
      seen.add(entry.title);
      count++;
      await check(window, entry);
      for (let i = 0; i < 4 && windows().length; i++) await escape();
      expect(windows().map(titleOf), `"${entry.title}" is closed by Escape`).toEqual([]);
      rest();
      if (!visit.session.getSnapshot().memPool.length) await payment();
    }
  }
  expect([...new Set(all.map(({ title }) => title))].filter(title => !seen.has(title)), 'windows that no lasting button opens: show the way in `desktop` of windows.js').toEqual([]);
  return count;
}

// The button that takes over what a window holds, and the sentence of a window that has none.
const CONFIRM = /^(done|save|apply|use)\b/i;
const confirmOf = window => /apply as you make them/i.test(textOf(window)) ? null : controls(window, 'button').find(button => CONFIRM.test(nameOf(button)));
const typed = window => controls(window, FIELDS).filter(field => field.matches('textarea, input:not([type="checkbox"], [type="radio"], [type="range"])'));

// Opening it pauses mining and a race closes it: no block can arrive behind it (App.jsx, showWelcome).
const AT_REST = ['Welcome to Panorama'];

describe('window', () => {
  it('stays the same, with its focus, when a block arrives', async () => {
    const lost = [];
    const count = await each(async (window, { title, opener }) => {
      if (AT_REST.includes(title)) return expect(visit.session.getSnapshot().run.kind, `"${title}" pauses mining`).toBe('idle');
      const inside = document.activeElement;
      const height = visit.session.getSnapshot().blocks.length;
      await desk('mine');
      await wait(10_000); // At this pace the difficulty stays where it is.
      expect(visit.session.getSnapshot().blocks.length, `a block arrived while "${title}" was open`).toBeGreaterThan(height);
      if (windows().at(-1) !== window) lost.push(`"${title}" (from "${opener}") is gone or was built again`);
      else if (window.contains(inside) && document.activeElement !== inside) lost.push(`"${title}" (from "${opener}") lost its focus on "${nameOf(inside)}"`);
    });
    expect(lost, lost.join('\n')).toEqual([]);
    expect(count, 'windows open while a block arrived').toBeGreaterThanOrEqual(15);
  });

  it('left with Escape or Close keeps nothing that was typed', async () => {
    // Everything a visitor would find again: what is stored and what the simulation holds.
    const kept = () => {
      const { participants, difficulty, halvingInterval, targetSeconds, balances, memPool, blocks } = visit.session.getSnapshot();
      return { address: location.hash, title: document.title, stored: { ...localStorage }, names: participants.map(({ name }) => name), difficulty, halvingInterval,
        targetSeconds, balances, waiting: memPool.length, blocks: blocks.length };
    };
    let fields = 0;
    const count = await each(async (window, entry) => {
      const confirm = confirmOf(window);
      // The ways out: Escape, and every button that closes the window by its name.
      const close = controls(window, 'button').find(button => /^(close|cancel|keep)\b/i.test(nameOf(button)));
      const before = kept();
      if (confirm) {
        for (const field of typed(window)) {
          await type(field, 'Ada-7');
          await wait(1000);
          fields++;
          expect(kept(), `"${entry.title}" took over what was typed into "${nameOf(field)}" before "${nameOf(confirm)}"`).toEqual(before);
        }
      }
      if (close) await click(close);
      else await escape();
      await wait(1000);
      expect(windows().map(titleOf), `"${entry.title}" is closed`).toEqual([]);
      expect(kept(), `"${entry.title}" (from "${entry.opener}") was left without "${confirm ? nameOf(confirm) : 'a choice'}"`).toEqual(before);
    });
    expect(count, 'windows left without a choice').toBeGreaterThanOrEqual(15);
    expect(fields, 'fields that wait for a confirming button').toBeGreaterThanOrEqual(2);
  });

  // An address stands for a page: Back used to change the page under Settings and leave them open.
  it('does not outlive its page, and is not back with it', async () => {
    const count = await each(async (_window, { title, opener, place }) => {
      await goTo('#/hash-lab');
      expect(windows().map(titleOf), `"${title}" (from "${opener}") is open over the page before`).toEqual([]);
      await goTo(place);
      expect(windows().map(titleOf), `"${title}" (from "${opener}") is open again after coming back`).toEqual([]);
    });
    expect(count, 'windows left with Back').toBeGreaterThanOrEqual(15);
  });

  it('keeps a wrong entry with its message until it is put right', async () => {
    const wrong = [];
    let numbers = 0;
    let texts = 0;
    await each(async (window, { title }) => {
      const out = controls(window, 'button').find(button => /^done\b/i.test(nameOf(button)));
      for (const field of typed(window)) {
        const first = field.value;
        const numeric = field.type === 'number' || field.inputMode === 'decimal'; // A field for fractions has no limits to read.
        const limits = field.type === 'number' ? ['', String(Number(field.min) - 1), String(Number(field.max) + 1)] : numeric ? ['', '0', '1000000'] : ['', ' ', 'a', '%'];
        for (const value of limits) {
          await type(field, value);
          const refused = field.getAttribute('aria-invalid') === 'true';
          const say = problem => wrong.push(`"${nameOf(field) || field.id}" in "${title}" with "${value}" ${problem}`);
          if (numeric) { numbers++; if (!refused) say('is not marked as wrong'); } else if (refused) texts++; else { await type(field, first); continue; }
          fireEvent.blur(field);
          await wait(1000);
          if (field.value !== value || field.getAttribute('aria-invalid') !== 'true') say(`turned into "${field.value}" on leaving the field`);
          const said = (field.getAttribute('aria-describedby') ?? '').split(' ').map(id => document.getElementById(id)?.textContent ?? '').join('');
          if (!said.trim()) say('has no message');
          if (out && !out.disabled) await click(out);
          if (windows().at(-1) !== window) { say(`was accepted by "${nameOf(out)}"`); return; }
          await type(field, first);
        }
      }
    });
    expect(wrong, wrong.join('\n')).toEqual([]);
    expect(numbers, 'wrong numbers tried').toBeGreaterThanOrEqual(6);
    expect(texts, 'refused texts tried').toBeGreaterThanOrEqual(3);
  });
});

describe('drawer beside the page', () => {
  // Every window that leaves the page usable, with all buttons that open one of its kind.
  async function drawers() {
    const entries = [];
    await each(async (window, entry) => { if (window.localName !== 'dialog' && !window.closest('dialog')) entries.push(entry); });
    expect(entries.length, 'windows beside the page').toBeGreaterThanOrEqual(1);
    closeBrowser();
    openBrowser();
    return entries;
  }
  const subjects = ({ opener }) => openers().filter(button => plain(nameOf(button)) === opener);

  it('stays in place for the next subject', async () => {
    for (const entry of await drawers()) {
      await desktop({ steps: entry.steps });
      const count = subjects(entry).length;
      expect(count, `subjects of "${entry.title}"`).toBeGreaterThanOrEqual(2);
      await click(subjects(entry)[0]);
      const window = windows().at(-1);
      for (let at = 1; at < count; at++) {
        const label = window.getAttribute('aria-label');
        await click(subjects(entry)[at]);
        expect(windows().at(-1) === window, `"${entry.title}" is still the same window after "${nameOf(subjects(entry)[at])}"`).toBe(true);
        expect(window.getAttribute('aria-label'), 'its subject').not.toBe(label);
        expect(window.contains(document.activeElement), 'the focus is in the window').toBe(true);
      }
    }
  });

  it('takes the modes with it that only it can end', async () => {
    const LEAVE = {
      Escape: escape,
      'its close button': window => click(controls(window, 'button').find(button => /^close\b/i.test(nameOf(button)))),
      'another subject': (window, entry) => click(subjects(entry).at(-1)),
      'another page': async (window, entry) => { await goTo('#/hash-lab'); await goTo(entry.place); },
      'the end of the race': () => desk('mine')
    };
    let modes = 0;
    for (const entry of await drawers()) {
      await desktop({ steps: entry.steps });
      const settings = () => visit.session.getSnapshot().settings;
      const before = settings();
      for (const [way, leave] of Object.entries(LEAVE)) {
        for (let at = 0; ; at++) {
          await click(subjects(entry)[0]);
          const window = windows().at(-1);
          const toggle = controls(window, 'button[aria-pressed], [role="switch"]')[at];
          if (!toggle) { await escape(); break; }
          await click(toggle);
          if (toggle.getAttribute('aria-pressed') === 'true') modes++;
          await leave(window, entry);
          await wait(1000);
          expect(settings(), `"${nameOf(toggle)}" in "${entry.title}" went on after ${way}`).toEqual(before);
          while (windows().length) await escape();
        }
      }
    }
    expect(modes, 'modes switched on').toBeGreaterThanOrEqual(5);
  });
});

describe('payment form', () => {
  it('previews exactly what it would send, and leads to what it refuses', async () => {
    await desktop();
    const random = seeded(11);
    const pick = list => list[Math.floor(random() * list.length)];
    const form = () => document.getElementById('mempool-card-form');
    const waiting = () => visit.session.getSnapshot().memPool.length;
    const sent = { yes: 0, no: 0 };
    for (let i = 0; i < 60; i++) {
      // A new form each time: one that already refused an entry shows more messages.
      if (form()) await click(controls(form(), 'button:not([type="submit"])').at(-1));
      await click(controls(document.body, 'button').find(button => nameOf(button) === 'New transaction'));
      expect(form(), 'the form opens').toBeTruthy();
      const { elements } = form();
      const entry = {
        from: pick([...elements.namedItem('from').options].map(option => option.value)), to: pick([...elements.namedItem('to').options].map(option => option.value)),
        amount: pick(['', '0', '-1', 'one', '0.000000001', '0.00000001', '0.01', '0.25', '0.25', '0.6', '3', '999', '1e-3']),
        reference: pick(['', '', '', 'Coffee', '\u{1F355}'.repeat(30)])
      };
      for (const [name, value] of Object.entries(entry)) await type(elements.namedItem(name), value);
      const preview = Boolean(form().querySelector('.mempool-card-preview'));
      const before = waiting();
      await click(form().querySelector('[type="submit"]'));
      await wait(1000);
      const ok = waiting() > before;
      const what = JSON.stringify(entry);
      expect(preview, `${what} is ${ok ? 'sent' : 'refused'}, the form shows ${preview ? 'a' : 'no'} preview`).toBe(ok);
      sent[ok ? 'yes' : 'no']++;
      if (ok) continue;
      const invalid = [...form().elements].filter(field => field.getAttribute('aria-invalid') === 'true');
      expect(invalid.map(field => field.name), `${what}: one field is marked`).toHaveLength(1);
      expect(document.activeElement === invalid[0], `${what}: the focus is on "${invalid[0].name}"`).toBe(true);
      expect(document.getElementById(invalid[0].getAttribute('aria-describedby'))?.textContent, `${what}: "${invalid[0].name}" says why`).toBeTruthy();
    }
    expect(sent.yes, 'payments sent').toBeGreaterThanOrEqual(5);
    expect(sent.no, 'payments refused').toBeGreaterThanOrEqual(20);
  });
});
