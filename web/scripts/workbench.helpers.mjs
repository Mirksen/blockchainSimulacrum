import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect as playwrightExpect } from 'playwright/test';
import { INTRO_KEY } from '../src/lib/introduction.js';
import { MISSIONS, PROGRESS_VERSION } from '../src/lib/missions.js';
import { START_KEY } from '../src/lib/startChoice.js';

// A check waits for its condition, as long as Playwright waits for an element to act on. The app
// needs a frame, a request or a lazy file after most steps, and a slow runner needs more of them.
const PATIENCE = 30_000;

/** Web-first checks: `await expect(locator, 'what it means').toHaveCount(3)`. */
export const expect = playwrightExpect.configure({ timeout: PATIENCE });

/**
 * For what `expect(locator)` has no matcher for: repeats the reads and their asserts together until
 * they hold, and hands back what the callback returns. No user input in here; the callback only looks.
 * @template T
 * @param {() => T | Promise<T>} check
 * @param {{ timeout?: number }} [options]
 * @returns {Promise<T>}
 */
export async function eventually(check, { timeout = PATIENCE } = {}) {
  /** @type {T} */
  let value;
  await playwrightExpect(async () => { value = await check(); }).toPass({ timeout });
  return value;
}

/**
 * For what waiting would hide: a wrong state that goes away by itself. Something must NOT have happened,
 * or the state that a wait just ended on must be complete. Looks once, so it only means something after
 * the event that could have caused the change; `after` gives a late change that many ms to show up.
 * @template T
 * @param {() => T | Promise<T>} check
 * @param {{ page: import('playwright').Page, after: number }} [late]
 * @returns {Promise<T>}
 */
export async function atOnce(check, late) {
  // eslint-disable-next-line no-restricted-properties -- what must not happen has no signal to wait for
  if (late) await late.page.waitForTimeout(late.after);
  return check();
}

// Locators shared by the browser acceptance scripts.

const TILE = /^(Genesis block 0|Block \d+)(,|$)/;

// The centre of the metal ring in the rendered lid artwork is fixed. Measure
// the visible seal, since a production build can lose its centring transform.
export async function assertSealCentered(root) {
  await eventually(async () => {
    const { dx, dy } = await root.locator('.block-stamp .seal-disc').evaluate(disc => {
      const lid = disc.closest('.block-assembly').querySelector('.block-lid').getBoundingClientRect();
      const seal = disc.getBoundingClientRect();
      return {
        dx: seal.x + seal.width / 2 - (lid.x + lid.width / 2),
        dy: seal.y + seal.height / 2 - (lid.y + lid.height * .26642)
      };
    });
    assert.ok(Math.abs(dx) < 1 && Math.abs(dy) < 1, `Seal offset from lid centre in ${root}: ${dx}, ${dy} px`);
  });
}

/**
 * What a visitor brings along from earlier visits; every page is opened for one of them.
 * - `first`: nothing. The welcome, the start question and, in a build with a token, the usage notice
 *   show up, and the script answers them before they cover something it wants to click.
 * - `introduced`: the same, except that the introduction was already seen: after the welcome the page is free.
 * - `returning`: a player who chose free play, closed the welcome, pinned the block details for
 *   single-step exercises and answered the usage notice. Nothing covers the page.
 * - `undecided`: the same player, whose usage notice is still open: for the checks of that notice.
 * @typedef {'first' | 'introduced' | 'returning' | 'undecided'} Visitor
 * @typedef {(route: import('playwright').Route) => unknown} Answer
 * @typedef {import('playwright').BrowserContextOptions & { pool?: Answer, telemetry?: Answer }} VisitOptions
 */

/**
 * Turns a page or context into one of a returning visitor. It seeds only what is missing.
 * @param {import('playwright').Page | import('playwright').BrowserContext} target
 * @param {Visitor} [visitor]
 */
export async function asReturningVisitor(target, visitor = 'returning') {
  await target.addInitScript(([start, usage]) => {
    try {
      if (localStorage.getItem(start) === null) localStorage.setItem(start, 'play');
      if (localStorage.getItem('proofofwork-step-by-step') === null) localStorage.setItem('proofofwork-step-by-step', '1');
      if (usage && localStorage.getItem(usage) === null) localStorage.setItem(usage, 'true');
      localStorage.setItem('proofofwork-panorama-intro', 'hide');
    } catch { /* Storage blocked on purpose by the test. */ }
  }, [START_KEY, visitor === 'undecided' ? '' : 'pow.analytics.enabled']);
}

/**
 * Waits until nothing of it is seen any more. What closes is gone at once, but its picture still leaves
 * (web/DESIGN.md, "Movement"): for a moment both are in the page, and `waitFor` insists on one.
 * @param {import('playwright').Locator} locator
 */
export const gone = locator => expect(locator.filter({ visible: true })).toHaveCount(0);

/**
 * Answers the usage notice of a first visit, before anything else is pressed: the answer takes the
 * focus. Only a build with a token asks, and EXPECT_POSTHOG says that this is one.
 * The answered notice is gone at once, but the page finds the focus a new place three frames later
 * (src/lib/keepFocus.js). This ends after that, so what follows sees the same page on every machine.
 * @param {import('playwright').Page} page
 */
export async function optOut(page) {
  if (process.env.EXPECT_POSTHOG !== '1') return;
  const notice = page.locator('.usage-consent');
  await notice.getByRole('button', { name: /^(Opt out|Widersprechen)$/ }).click();
  await playwrightExpect(notice).toHaveCount(0);
  await page.evaluate(() => new Promise(resolve => {
    let frames = 5;
    const next = () => { if (frames--) requestAnimationFrame(next); else resolve(undefined); };
    next();
  }));
}

// The live mining pool and the analytics host. A browser acceptance run must reach neither:
// a block mined against the live site would land on the public leaderboard (issue #112).
// No other script spells these hosts; scripts/check-isolation.mjs enforces that.
export const POOL_HOST = 'https://api.proofofwork.fyi';
export const TELEMETRY_HOST = 'https://eu.i.posthog.com';
export const POOL_ROUTE = `${POOL_HOST}/**`;
export const TELEMETRY_ROUTE = `${TELEMETRY_HOST}/**`;

const refuse = route => route.abort('connectionrefused');

// Cuts a Page or BrowserContext off from the pool and the analytics host. Call it right after
// creating the page or context, before the first navigation. By default both hosts refuse the
// connection; `pool` and `telemetry` may each be a route handler installed instead (a mock, a
// counter or another refusal). A function that only receives a page layers its overrides with
// `page.route(POOL_ROUTE | TELEMETRY_ROUTE, handler)`: routes registered later answer first.
export async function isolateNetwork(target, { pool = refuse, telemetry = refuse } = {}) {
  await target.route(POOL_ROUTE, pool);
  await target.route(TELEMETRY_ROUTE, telemetry);
}

/**
 * Browser scripts open their pages here and nowhere else: cut off from the live hosts and with a stated
 * visitor. A script that opened its own page forgot one of them, and hung in front of the start question
 * or clicked on the usage notice, which only the builds of CI and the live site show.
 * @param {import('playwright').Browser} browser
 * @param {Visitor} visitor
 * @param {VisitOptions} [options] Of the new context; `pool` and `telemetry` as for `isolateNetwork`.
 */
export async function openContext(browser, visitor, { pool, telemetry, ...options } = {}) {
  // eslint-disable-next-line no-restricted-properties -- here the visitor is stated
  return prepare(await browser.newContext(options), visitor, { pool, telemetry });
}

/**
 * One page with a context of its own that closes with it.
 * @param {import('playwright').Browser} browser
 * @param {Visitor} visitor
 * @param {VisitOptions} [options]
 */
export async function openPage(browser, visitor, { pool, telemetry, ...options } = {}) {
  // eslint-disable-next-line no-restricted-properties -- here the visitor is stated
  return prepare(await browser.newPage(options), visitor, { pool, telemetry });
}

/**
 * Another page of a visitor from `openContext`.
 * @param {import('playwright').BrowserContext} context
 */
export function pageIn(context) {
  // eslint-disable-next-line no-restricted-properties -- `openContext` stated the visitor
  return context.newPage();
}

const CHANCE = readFileSync(new URL('./chance.page.js', import.meta.url), 'utf8');

/**
 * The same keys, names and winners in every run (chance.page.js). A page that is loaded again draws
 * others than before, or a second wallet would get the key of the first.
 * @param {import('playwright').Page | import('playwright').BrowserContext} target
 */
export async function repeatChance(target) {
  await target.addInitScript({ content: `${CHANCE}
    if (location.protocol.startsWith('http')) {
      const visit = Number(sessionStorage.getItem('visit') ?? 0);
      sessionStorage.setItem('visit', String(visit + 1));
      if (visit) seedChance('visit ' + visit);
    }` });
}

/**
 * @template {import('playwright').Page | import('playwright').BrowserContext} T
 * @param {T} target
 * @param {Visitor} visitor
 * @param {{ pool?: Answer, telemetry?: Answer }} network
 * @returns {Promise<T>}
 */
async function prepare(target, visitor, network) {
  await isolateNetwork(target, network);
  await repeatChance(target);
  if (visitor === 'introduced') await target.addInitScript(key => { try { localStorage.setItem(key, '1'); } catch { /* Storage blocked on purpose by the test. */ } }, INTRO_KEY);
  else if (visitor !== 'first') await asReturningVisitor(target, visitor);
  return target;
}

// Stored mission progress (version 2) with every mission before `id` completed, in track order.
export function progressBefore(id, { step = 0, data = {}, skipped = [] } = {}) {
  const index = MISSIONS.findIndex(mission => mission.id === id);
  if (index < 0) throw new Error(`Unknown mission ${id}`);
  return { version: PROGRESS_VERSION, completed: MISSIONS.slice(0, index).map(mission => mission.id), skipped, step, data };
}

export function workbench(page) {
  return {
    tiles: () => page.getByRole('button', { name: TILE }),
    tile: index => page.getByRole('button', { name: index === 0 ? /^Genesis block 0(,|$)/ : new RegExp(`^Block ${index}(,|$)`) }),
    // A click holds a block and a second click lets go, so select only what is not held yet.
    select: async index => {
      const tile = page.getByRole('button', { name: index === 0 ? /^Genesis block 0(,|$)/ : new RegExp(`^Block ${index}(,|$)`) });
      if (await tile.getAttribute('aria-pressed') !== 'true') await tile.click();
    },
    shown: () => page.locator('section.selected-block .card-kit-title').first(),
    mine: index => page.getByRole('region', { name: new RegExp(`^Next block ${index}(,|$)`) }).getByRole('button', { name: 'Mine block', exact: true }),
    // The one chain status: the pill on the chain band (compact below 1024 px).
    chainPill: () => page.locator('button.chain-band-health-sum:visible'),
    // The sideways-scrolling row of the chain band.
    chainScroll: () => page.locator('.chain-band-scroll'),
    // Both lanes open the same drawer. Only an idle miner can be renamed.
    minerButton: name => page.getByRole('button', { name: `${name}: hashpower, attempts and name`, exact: true }),
    liveMinerButton: name => page.getByRole('button', { name: `${name}: hashpower and attempts`, exact: true }),
    minerDrawer: name => page.getByRole('complementary', { name, exact: true })
  };
}

// Open the overflow menu and choose one item by the start of its name.
export async function menu(page, item) {
  const toggle = page.getByRole('button', { name: /^(More|Menu)$/ });
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  await page.locator('.top-bar-menu').getByRole('button', { name: new RegExp(`^${item}`) }).click();
  if (item === 'Restart chain') {
    await page.getByRole('dialog', { name: 'Restart chain' }).getByRole('button', { name: 'Restart chain' }).click();
  }
  // Theme and sound keep the menu open; close it so later steps start from a clean view.
  if (await toggle.getAttribute('aria-expanded') === 'true') await page.keyboard.press('Escape');
}

// What a lab or the pool must leave untouched: chain height, next block and wallets.
export async function snapshot(page) {
  if (!page.url().match(/#\/?$/) && page.url().includes('#/')) {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Panorama' }).click();
  }
  const { tiles } = workbench(page);
  return {
    tiles: await tiles().count(),
    next: await page.locator('section.next-block').getAttribute('aria-label'),
    wallets: await page.getByRole('list', { name: 'Wallets' }).innerText()
  };
}

export async function openTab(page, name) {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click();
}

// After a resize, wait until the top bar has folded (or unfolded) for the new width.
export async function settle(page) {
  await page.waitForFunction(() => (innerWidth < 768) === Boolean(document.querySelector('.top-bar.is-compact')));
}

// Independent check of a displayed 80-byte header: its double SHA-256, reversed for display.
export const headerHash = hex => {
  const once = createHash('sha256').update(Buffer.from(hex, 'hex')).digest();
  return createHash('sha256').update(once).digest().reverse().toString('hex');
};

// The header of a lab block, built here without the app's code: the text stands in for the
// transactions, the lab clock starts at Satoshi's block 0 with ten minutes per block.
export function labHeader({ data, previousHash = '0'.repeat(64), number = 0, bits, nonce }) {
  const bytes = Buffer.alloc(80);
  bytes.writeUInt32LE(1, 0);
  Buffer.from(previousHash, 'hex').reverse().copy(bytes, 4);
  const once = createHash('sha256').update(Buffer.from(data, 'utf8')).digest();
  createHash('sha256').update(once).digest().copy(bytes, 36);
  bytes.writeUInt32LE(1231006505 + number * 600, 68);
  bytes.writeUInt32LE(bits, 72);
  bytes.writeUInt32LE(nonce, 76);
  return bytes.toString('hex');
}
