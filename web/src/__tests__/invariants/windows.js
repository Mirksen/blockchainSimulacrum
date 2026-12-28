// Not a test: finds every window of the app (dialogs, sheets and drawers) by pressing every
// button once, so a new one takes part in the invariants of this folder from its first day.
import { click, controls, escape, goTo, nameOf, open, reload, returning, visit, wait } from './visit';
import { act } from '@testing-library/react';
import { desk, richest } from './learner';
import { setLanguage } from '../../i18n.js';

const WINDOW = 'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"], .miner-drawer';
export const windows = () => [...document.querySelectorAll(WINDOW)];
/** What a window is called: its label without numbers and names, or its class when that is a name. */
export const titleOf = element => plain(element.getAttribute('aria-label') ?? document.getElementById(element.getAttribute('aria-labelledby'))?.textContent ?? '') || element.className;
/** A name without what differs between two of its kind: numbers, hashes and names of wallets. */
export function plain(name) {
  for (const { name: person } of visit.session.getSnapshot().participants) name = name.replaceAll(person, '');
  return name.replace(/[0-9a-f]{6,}…?[0-9a-f]*|\d[\d.,]*/g, '#').trim();
}

/** The workbench of a visitor who already mined, with one payment waiting. */
export async function desktop(options = {}) {
  returning(options);
  await open('#/');
  await desk('startDemo');
  await desk('mine');
  rest();
  await payment();
}
export async function payment() {
  const [from, to] = richest();
  visit.session.actions.createTransaction(from, to, 0.01);
  await wait(3000);
}

/** Stops everything that runs on its own. */
export function rest() {
  const { actions } = visit.session;
  actions.pause();
  if (visit.session.getSnapshot().settings.autoMine) actions.setAutoMine(false);
  if (visit.session.getSnapshot().settings.autoTransact) actions.setAutoTransact(false);
}

const BUTTONS = 'button, summary, [role="button"]';
export const openers = () => controls(document.body, BUTTONS);
export const openerOf = ({ opener }) => openers().find(button => plain(nameOf(button)) === opener);

// Everything stored except the chain and the missions.
const settings = () => JSON.stringify(Object.entries(localStorage).filter(([key]) => !/chain$|missions$/.test(key)).sort());
async function restore(kept) {
  await act(() => setLanguage('en', false));
  for (const [key] of JSON.parse(settings())) localStorage.removeItem(key);
  for (const [key, value] of JSON.parse(kept)) localStorage.setItem(key, value);
}

/**
 * Every window that a button opens in one of `places`: `{ place, opener, title, via }`; `via` is
 * the button to press first when `opener` is not there from the start.
 */
export async function findWindows(places) {
  const found = new Map();
  const before = settings();
  for (const place of places) {
    await goTo(place);
    const tried = new Set();
    const names = () => openers().map(control => plain(nameOf(control)));
    const via = new Map(names().map(name => [name, null])); // The button that brought a button up.
    for (;;) {
      const button = openers().find(control => !tried.has(plain(nameOf(control))));
      if (!button) break;
      const opener = plain(nameOf(button));
      tried.add(opener);
      await click(button);
      for (const name of names()) if (!via.has(name)) via.set(name, opener);
      const opened = windows().at(-1);
      const title = opened && titleOf(opened);
      if (opened && !found.has(`${title} ${opener}`)) found.set(`${title} ${opener}`, { place, opener, title, via: via.get(opener) });
      for (let i = 0; i < 4 && windows().length; i++) await escape();
      rest();
      if (location.hash !== place) await goTo(place);
      if (settings() !== before) { await restore(before); await reload(place); } // The button changed a preference.
      if (!visit.session.getSnapshot().memPool.length) await payment();
    }
  }
  return [...found.values()];
}
