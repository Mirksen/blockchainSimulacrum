import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { MISSIONS, PROGRESS_VERSION } from '../src/lib/missions.js';
import { START_KEY } from '../src/lib/startChoice.js';
// Locators shared by the browser acceptance scripts.

const TILE = /^(Genesis block 0|Block \d+)(,|$)/;

// The centre of the metal ring in the rendered lid artwork is fixed. Measure
// the visible seal, since a production build can lose its centring transform.
export async function assertSealCentered(root) {
  const { dx, dy } = await root.locator('.block-stamp .seal-disc').evaluate(disc => {
    const lid = disc.closest('.block-assembly').querySelector('.block-lid').getBoundingClientRect();
    const seal = disc.getBoundingClientRect();
    return {
      dx: seal.x + seal.width / 2 - (lid.x + lid.width / 2),
      dy: seal.y + seal.height / 2 - (lid.y + lid.height * .26642)
    };
  });
  assert.ok(Math.abs(dx) < 1 && Math.abs(dy) < 1, `Seal offset from lid centre in ${root}: ${dx}, ${dy} px`);
}

// A returning player who pinned the block details for single-step exercises.
// Seed only missing preferences. The default automatic path, including the
// welcome, is exercised separately by verifyPanorama and the home journey.
export async function asReturningVisitor(target) {
  await target.addInitScript(key => {
    try {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, 'play');
      if (localStorage.getItem('proofofwork-step-by-step') === null) localStorage.setItem('proofofwork-step-by-step', '1');
      localStorage.setItem('proofofwork-panorama-intro', 'hide');
    } catch { /* Storage blocked on purpose by the test. */ }
  }, START_KEY);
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
