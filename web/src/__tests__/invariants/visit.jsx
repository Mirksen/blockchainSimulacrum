// Not a test: a whole visit to the real app for the invariants in this folder. Only four things
// are replaced: the key derivation (slow), the starting difficulty (one zero, so a block takes a
// moment), the network (it answers here and writes down every request) and the clock.
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { vi } from 'vitest';

// The clock of the page is not the clock of the machine: a slow one only needs more patience.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const visit = vi.hoisted(() => {
  vi.stubEnv('VITE_POSTHOG_PROJECT_TOKEN', 'phc_invariants');
  return { wallets: 0, session: null, requests: [], events: [], tracked: [], luck: null, draws: 0, racing: null, refused: false, narrow: false, down: false };
});

vi.mock('../../lib/wallet', async importOriginal => ({ ...await importOriginal(), deriveWallet: phrase => {
  const number = phrase ? Number(phrase.split(' ').at(-1)) : ++visit.wallets;
  const privateKey = new Uint8Array(32);
  privateKey[30] = number >> 8;
  privateKey[31] = number & 255;
  return { privateKey, seedPhrase: `synthetic wallet fixture ${number}` };
} }));
vi.mock('../../hooks/useWorkbenchSession', async importOriginal => {
  const actual = await importOriginal();
  const { useState } = await import('react');
  const { browserSearch } = await import('../../lib/workbenchSession');
  return { ...actual, useWorkbenchSession: (config, options) => {
    // `visit.racing` says who may win: another race starts until one of them does.
    const [search] = useState(() => async race => {
      for (let again = 0; ; again++) {
        const result = await browserSearch({ ...race, entrants: race.entrants.map(miner => ({ ...miner, startNonce: miner.startNonce + 5000 * again })) });
        // `visit.refused` hands over a nonce that does not reach the target, so the chain refuses the block.
        if (visit.refused && result.status === 'found') return { ...result, nonce: result.nonce + 1 };
        if (!visit.racing || result.status !== 'found' || visit.racing(result.winner)) return result;
      }
    });
    const hook = actual.useWorkbenchSession({ ...config, miningDifficulty: 1 }, { ...options, search });
    visit.session = hook.session;
    return hook;
  } };
});

import App from '../../App';
import { INGEST_URL, telemetry } from '../../lib/telemetry';
import { GENESIS, proofPrefix } from '../../lib/poolProof';
import { POOL_API } from '../../lib/poolApi';
import { MISSIONS, SOLUTIONS, STORAGE_KEY, initialProgress } from '../../lib/missions';
import { setHelpMode } from '../../lib/hints/helpMode';
import { RAIL_KEY, STEPS_KEY } from '../../lib/storedFlags';

export { RAIL_KEY, telemetry, visit };
export const WELCOME_KEY = 'proofofwork-panorama-intro';

// Every lazy part of the app, loaded before the first test: a visit then never waits for a file.
const parts = import.meta.glob(['../../components/**/*.jsx', '../../lessons/{NetworkReplay,network,networkTime}.{js,jsx}', '../../i18n/de.js']);
export const loadParts = () => Promise.all(Object.values(parts).map(load => load()));

// ---------- the network ----------

const ROUND = { height: 900001, hash: `0000${'ab'.repeat(30)}` };
const RECENT = { from: ROUND.height - 143, to: ROUND.height };
// One leaderboard row for each number of leading zeros a hash on the board can have.
export const BOARD_ZEROS = Array.from({ length: 13 }, (_, zeros) => zeros);
const boardRow = zeros => ({ name: `Miner-${String.fromCharCode(65 + zeros)}`, round: ROUND, header: '00'.repeat(80), coinbase: '00', branch: [],
  bestHash: `${'0'.repeat(zeros)}${'e1d2c3b4a596'.repeat(6)}`.slice(0, 64), bestZeros: zeros, difficulty: 16 ** (zeros - 1), proofs: zeros + 1,
  foundAt: Date.UTC(2026, 0, 2) });
const ROWS = [...BOARD_ZEROS].reverse().map(boardRow);
export const BOARD_HASHES = ROWS.map(row => row.bestHash);
const summary = { bestHash: ROWS[0].bestHash, bestZeros: ROWS[0].bestZeros, proofs: 5, rounds: 2 };

const ANSWERS = {
  '/api/leaderboard': () => ({ recent: { ...RECENT, rows: ROWS }, allTime: ROWS }),
  '/api/challenge': url => ({ name: url.searchParams.get('name'), round: ROUND, minZeros: 1, windowStart: RECENT.from, genesisHash: GENESIS.hash,
    prefix: proofPrefix(GENESIS.hash, ROUND, url.searchParams.get('name')) }),
  '/api/miner': url => ({ name: url.searchParams.get('name'), rank: { window: 1, allTime: 2 }, summary: { window: summary, allTime: summary },
    blocks: ROWS.map((row, at) => ({ ...row, inWindow: true, round: { ...ROUND, height: ROUND.height - at }, rank: at + 1 })) }),
  '/api/rounds': () => ({ genesisHash: GENESIS.hash, rounds: ROWS.map((row, at) => ({ round: { ...ROUND, height: RECENT.from - 1 - at }, name: row.name,
    bestHash: row.bestHash, bestZeros: row.bestZeros, proofs: 9, miners: 3 })) }),
  '/api/shares': () => ({ accepted: true })
};

async function answer(input, init = {}) {
  const url = new URL(input, globalThis.location.href);
  visit.requests.push({ method: init.method ?? 'GET', origin: url.origin, path: url.pathname });
  if (url.href === INGEST_URL) {
    const { event, properties } = JSON.parse(init.body);
    visit.events.push({ event, properties });
    return new Response('{}');
  }
  if (visit.down) throw new TypeError('Failed to fetch');
  const body = url.origin === new URL(POOL_API).origin && ANSWERS[url.pathname];
  return body ? new Response(JSON.stringify(body(url))) : new Response('{}', { status: 404 });
}

// ---------- the browser ----------

const opened = [];
const FIRST = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])';
// What jsdom leaves out of <dialog>: opening focuses the first control, closing gives focus back.
function dialogs() {
  opened.length = 0;
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() {
    this.open = true;
    opened.push({ dialog: this, opener: document.activeElement });
    (this.querySelector('[autofocus]') ?? this.querySelector(FIRST) ?? this).focus();
  } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() {
    this.open = false;
    const at = opened.findIndex(entry => entry.dialog === this);
    if (at >= 0) opened.splice(at, 1)[0].opener?.focus?.();
  } });
}

// A seeded stand-in for Math.random and crypto: the same numbers in every run.
export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = state + 0x6d2b79f5 >>> 0;
    let mixed = Math.imul(state ^ state >>> 15, 1 | state);
    mixed = mixed + Math.imul(mixed ^ mixed >>> 7, 61 | mixed) ^ mixed;
    return ((mixed ^ mixed >>> 14) >>> 0) / 2 ** 32;
  };
}

/** A fresh browser: empty storage, a clock only the test moves, no luck. Call it before each test. */
export function openBrowser({ now = Date.UTC(2026, 0, 15, 12), seed = 1 } = {}) {
  vi.useFakeTimers({ now, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate',
    'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
  const chance = seeded(seed);
  // `visit.luck` 0 or 1 pulls two of three draws to that end: a run of luck, but not for ever.
  visit.draws = 0;
  const random = () => ++visit.draws % 3 === 0 || visit.luck === null ? chance() : Math.min(visit.luck, 0.999999);
  visit.luck = null;
  visit.racing = null;
  visit.refused = false;
  visit.narrow = false;
  visit.down = false;
  vi.spyOn(Math, 'random').mockImplementation(random);
  vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation(array => {
    const size = 2 ** (8 * array.BYTES_PER_ELEMENT);
    // One number is a draw; more of them are a key, which is never a matter of luck.
    for (let i = 0; i < array.length; i++) array[i] = Math.floor((array.length === 1 ? random() : chance()) * size);
    return array;
  });
  vi.stubGlobal('fetch', answer);
  // A browser without layout, for a visitor who asked for less motion. `visit.narrow` is a phone.
  class Watcher { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
  vi.stubGlobal('ResizeObserver', Watcher);
  vi.stubGlobal('IntersectionObserver', Watcher);
  vi.stubGlobal('matchMedia', query => ({ matches: query.includes('prefers-reduced-motion: reduce') || (visit.narrow && query.includes('max-width')), media: query,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal('scrollTo', () => {});
  for (const move of ['scrollTo', 'scrollBy', 'scrollIntoView']) Object.defineProperty(Element.prototype, move, { configurable: true, value() {} });
  dialogs();
  setHelpMode(false);
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, '', '/');
  visit.wallets = 0;
  telemetry.setEnabled(true, false);
  forget();
  const track = telemetry.track;
  if (!vi.isMockFunction(track)) vi.spyOn(telemetry, 'track').mockImplementation((event, properties) => {
    const at = visit.events.length;
    const outcome = track(event, properties);
    if (telemetry.getSnapshot().enabled) visit.tracked.push({ event, properties, sent: visit.events[at] ?? null });
    return outcome;
  });
}
/** What the app wanted to count and the event does not say, in words. */
export const dropped = () => visit.tracked.flatMap(({ event, properties, sent }) => !sent ? [`${event} was not sent`]
  : Object.entries(properties ?? {}).filter(([key, value]) => value !== undefined && sent.properties[key] !== value).map(([key, value]) => `${event} lost ${key}: ${value}`));
/** The end of every test: whatever it did, the events about it said what the app wanted to say. */
export function closeBrowser() {
  const lost = dropped();
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  forget();
  if (lost.length) throw new Error(`usage events without a part of what they count: ${[...new Set(lost)].join('; ')}`);
}
/** Forgets what was sent so far. */
export function forget() {
  visit.requests.length = 0;
  visit.events.length = 0;
  visit.tracked.length = 0;
}

/** Lets `ms` pass for the page, with everything that becomes due in it. */
export const wait = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

/** The storage of a visitor who closed the welcome; `guided` has the missions open. */
export function returning({ guided = false, steps = false, completed = [], skipped = [], review = undefined } = {}) {
  localStorage.setItem(WELCOME_KEY, 'hide');
  localStorage.setItem('proofofwork-tour-seen', '1');
  if (guided) localStorage.setItem(RAIL_KEY, '0');
  if (steps) localStorage.setItem(STEPS_KEY, '1');
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...initialProgress(), completed, skipped, review }));
}
/** The missions before `mission`, as completed ids. */
export const before = mission => MISSIONS.slice(0, MISSIONS.findIndex(item => item.id === (mission.id ?? mission))).map(item => item.id);

/** Opens the app at `address` ('#/hash-lab') and waits until it is there. */
export async function open(address = '#/') {
  history.replaceState(null, '', `/${address}`);
  render(<App />);
  await wait();
  await wait();
}
/** Back, Forward or a changed address, without a reload. */
export async function goTo(address) {
  await act(async () => {
    history.pushState(null, '', `/${address}`);
    globalThis.dispatchEvent(new PopStateEvent('popstate'));
  });
  await wait(20); // The next frame moves the focus.
}
/** Closes the page and opens it again with the same storage. */
export async function reload(address = location.hash || '#/') {
  cleanup();
  await open(address);
}
export const progress = () => JSON.parse(localStorage.getItem(STORAGE_KEY));
export const main = () => document.querySelector('main');

// ---------- the hand ----------

export async function click(element) {
  element.focus?.();
  fireEvent.click(element);
  await wait();
}
/** What a browser does with a key on the focused control: a click, unless the page prevents it. */
export async function press(element, key) {
  element.focus?.();
  const stopped = !fireEvent.keyDown(element, { key, code: key === ' ' ? 'Space' : key });
  if (!stopped && element.matches('button, summary, a[href]') && (key === 'Enter' || (key === ' ' && !element.matches('a')))) element.click();
  else if (!stopped && key === ' ' && element.matches('input[type="checkbox"], input[type="radio"]')) element.click();
  fireEvent.keyUp(element, { key });
  await wait();
}
/** Escape where the focus is; an open dialog that nobody handled it for is asked to close. */
export async function escape() {
  const target = document.activeElement ?? document.body;
  const stopped = !fireEvent.keyDown(target, { key: 'Escape' });
  const top = opened.at(-1)?.dialog;
  if (!stopped && top && !fireEvent(top, new Event('cancel', { cancelable: true }))) await wait();
  await wait();
}
export async function type(field, value) {
  fireEvent.change(field, { target: { value } });
  await wait();
}

// ---------- the eye ----------

const HIDDEN = '[hidden], [aria-hidden="true"], template, script, style';
export function visible(element) {
  if (!element.isConnected || element.closest(HIDDEN)) return false;
  for (let node = element; node !== document.body && node; node = node.parentElement) {
    if (node.style?.display === 'none') return false;
    const parent = node.parentElement;
    if (parent?.localName === 'details' && !parent.open && node.localName !== 'summary') return false;
  }
  return true;
}
/** The words a visitor can read in `root`, block by block. */
export function textOf(root = document.body) {
  const parts = [];
  const walk = node => {
    if (node.nodeType === 3) { parts.push(node.data); return; }
    if (node.nodeType !== 1 || node.matches(HIDDEN) || node.style.display === 'none') return;
    const block = !node.matches('span, b, strong, em, i, small, code, a, u, s, mark, q, sup');
    if (block) parts.push('\n');
    const closed = node.matches('details:not([open])');
    for (const child of node.childNodes) if (!closed || (child.nodeType === 1 && child.matches('summary'))) walk(child);
    if (block) parts.push('\n');
  };
  walk(root);
  return parts.join('').replace(/[ \t]+/g, ' ').replace(/ *\n\s*/g, '\n').trim();
}
export const CONTROLS = 'button, a[href], input, select, textarea, summary, [role="button"], [tabindex="0"]';
export const FIELDS = 'textarea, select, input';
export const controls = (root = document.body, selector = CONTROLS) => [...root.querySelectorAll(selector)]
  .filter(element => visible(element) && !element.disabled && !element.closest('fieldset[disabled], [inert]'));
export const nameOf = element => (element.getAttribute('aria-label') || element.labels?.[0]?.textContent || element.textContent || element.getAttribute('title') ||
  element.id || element.tagName).replace(/\s+/g, ' ').trim().slice(0, 60);
/** Answers the question that ends a guided mission. */
export async function answerQuestion() {
  const id = progress().review;
  const question = document.querySelector('.wb-rail .mission-question.is-current');
  await click(question.querySelectorAll('fieldset button')[SOLUTIONS[id]]);
}
