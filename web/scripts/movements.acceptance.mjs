import assert from 'node:assert/strict';
import { savedLongChain } from './long-chain.acceptance.mjs';
import { atOnce, eventually, expect, menu, openPage } from './workbench.helpers.mjs';

// A movement is only a picture (web/DESIGN.md, "Movement"). Right after a press the page already is what
// it is going to be, a picture of the old one takes no press and no focus, and in the end none is left.
// With reduced motion the same presses lead to the same page without a single movement.

/** Notes what starts to move from now on. The pictures are the parts nobody can reach that were not there before. */
function watch() {
  const animate = Element.prototype.animate;
  window.moved = [];
  Element.prototype.animate = function (/** @type {Keyframe[]} */ frames, /** @type {KeyframeAnimationOptions} */ timing) {
    const movement = animate.call(this, frames, timing);
    window.moved.push({ part: `${this.classList[0] ?? this.localName}${timing?.pseudoElement ?? ''}`, movement });
    return movement;
  };
  window.pictures = () => [...document.querySelectorAll('[aria-hidden=true]')]
    .filter(node => /** @type {HTMLElement} */ (node).inert && !node.parentElement.closest('[inert]') && !node.matches('.chain-fold'))
    .map(node => node.classList[0] ?? node.localName);
}

/**
 * Presses `button` and looks in the same moment, before the first frame.
 * @param {import('playwright').Page} page
 * @param {string} button
 * @param {boolean} reduced
 * @param {{ now: Record<string, number>, moves?: string[], picture?: boolean }} expected
 *   now: how many of each the page has right after the press, pictures left out; moves: what is among the parts that
 *   start to move; picture: whether something of the old page leaves as a picture
 */
const press = (page, button, reduced, { now, moves = [], picture = false }) => atOnce(async () => {
  const seen = await page.evaluate(async ([button, parts]) => {
    window.moved = [];
    const node = /** @type {HTMLElement} */ (document.querySelector(button));
    node.focus();
    node.click();
    // React makes the change in a microtask and puts up its picture in one after that. No frame comes in between.
    for (let i = 0; i < 4; i++) await Promise.resolve();
    const now = Object.fromEntries(parts.map(part => [part, [...document.querySelectorAll(part)].filter(node => !node.closest('[inert]')).length]));
    window.running = window.moved.map(({ movement }) => movement);
    return { now, moved: window.moved.map(({ part }) => part), pictures: window.pictures() };
  }, /** @type {const} */ ([button, Object.keys(now)]));
  assert.deepEqual(seen.now, now, `${button}: the page is finished right after the press`);
  assert.equal(seen.pictures.length > 0, picture && !reduced, `${button}: a picture of the old page leaves, seen ${seen.pictures}`);
  if (reduced) assert.deepEqual(seen.moved, [], `${button}: nothing moves with reduced motion`);
  else assert.deepEqual(moves.filter(part => !seen.moved.includes(part)), [], `${button}: missing among ${seen.moved}`);
});

/** What the last press started has come to its end, and nothing of it stays behind. */
const calm = (page, what) => eventually(async () => assert.deepEqual(await page.evaluate(() =>
  [...window.pictures(), ...window.running.filter(({ playState }) => playState === 'running')]), [], `${what}: no picture is left`));

/** Opens the page and waits for the later part of the movements too (src/components/workbench/lateMotion.js). */
async function visit(page, url) {
  const later = page.waitForEvent('requestfinished', request => /\/moves-[^/]*\.js$/.test(request.url()));
  await Promise.all([later, page.goto(url)]);
}

const wide = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

/** The checks open and close, and on a phone the blocks travel between row and list. What is below makes way. */
async function verifyChain(page, reduced, phone) {
  const checks = '.chain-band-health-sum';
  // The first time the checks load on demand: the room for them opens before they are there.
  await press(page, checks, reduced, { now: { [`${checks}[aria-expanded=true]`]: 1 } });
  await page.locator('.chain-band-strip .chain-band-chk').first().waitFor();
  await calm(page, 'Checks');
  await press(page, checks, reduced, { now: { '.chain-band-strip': 0 }, picture: true });
  await calm(page, 'Checks');
  await press(page, checks, reduced, { now: { '.chain-band-strip': 1 }, moves: ['chain-band-chk'] });
  await calm(page, 'Checks');
  await press(page, checks, reduced, { now: { '.chain-band-strip': 0 }, picture: true });
  await calm(page, 'Checks');
  if (!phone) return;

  const change = '.chain-view-switch';
  await page.locator(change).click();
  await page.locator('.chain-timeline-row').first().waitFor();
  // A tap on a row also opens the block in its window, in front of the row that unfolds.
  const row = '.chain-timeline-row[data-index] .chain-timeline-sum';
  for (const expected of [{ now: { '.chain-timeline-det': 1 }, moves: ['chain-timeline-det'] }, { now: { '.chain-timeline-det': 0 }, picture: true }]) {
    await press(page, row, reduced, expected);
    await page.locator('.pan-inspector').waitFor();
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await calm(page, 'Row');
  }
  await press(page, change, reduced, { now: { '.chain-timeline': 0, '.chain-band': 1 }, moves: ['block-assembly'] });
  await calm(page, 'Row and list');
}

async function verifyDesk(page, reduced, phone) {
  const more = '.top-bar-more';
  await press(page, more, reduced, { now: { '.top-bar-menu': 1 } });
  await calm(page, 'Menu');
  await press(page, more, reduced, { now: { '.top-bar-menu': 0 }, picture: true });
  await calm(page, 'Menu');
  await expect(page.locator(more)).toBeFocused();

  // A window that closes gives the page back at once, also to the focus.
  for (const [opener, window_, close] of [['.pan-actions .round-button', '.settings-dialog', '.settings-dialog .close-button'], ['.pan-name', '.pan-dialog', '.pan-dialog .pan-x'],
    ['.wallets-card-row', '.participant-details-modal', '.participant-details-modal .close-button']]) {
    await page.locator(opener).first().press('Enter');
    // Closed before its first frame there would be nothing to leave.
    await expect(page.locator(window_).locator('xpath=ancestor-or-self::dialog')).toHaveCSS('opacity', '1');
    await press(page, close, reduced, { now: { 'dialog[open]': 0 }, picture: true });
    await expect(page.locator(opener).first()).toBeFocused();
    await calm(page, window_);
  }
  await page.evaluate(() => scrollTo(0, 0));

  await verifyChain(page, reduced, phone);

  // The new theme is there at once, also under the circle that spreads from the button.
  const theme = await page.locator('html').getAttribute('data-theme');
  const other = theme === 'dark' ? 'light' : 'dark';
  await page.evaluate(() => { window.moved = []; });
  await page.locator('.theme-button').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', other);
  await eventually(async () => assert.equal(await page.evaluate(() => window.moved.some(({ part }) => part === 'html::view-transition-new(root)')), !reduced, 'The theme spreads as a circle'));
  await eventually(async () => assert.equal(await page.evaluate(() => document.getAnimations().some(({ effect }) =>
    /view-transition/.test(/** @type {KeyframeEffect} */ (effect).pseudoElement ?? ''))), false, 'The circle ends'));
  await page.locator('.theme-button').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

  if (!phone) {
    await press(page, '.top-bar-tabs li:last-child a', reduced, { now: { '.top-bar-tabs .is-current': 1 }, moves: ['is-current::after'] });
    await page.locator('.pool-panel').waitFor();
    await atOnce(async () => assert.ok(await wide(page) <= 0, 'A view that comes in makes the page no wider'));
    await press(page, '.top-bar-tabs li:nth-child(2) a', reduced, { now: { '.wb-grid': 1 }, moves: ['is-current::after', 'wb-grid'] });
    await calm(page, 'Views');
  }

  await verifyTourRide(page, reduced);

  // Last: the chain is gone after it.
  await page.locator('#restart-chain').click();
  await page.locator('.pan-restart').waitFor();
  // The wallets stand below the window of a phone.
  await press(page, '.pan-restart button:last-child', reduced, { picture: true, moves: phone ? ['chain-band-item'] : ['chain-band-item', 'wallets-card-bal'],
    now: { 'dialog[open]': 0, '.chain-band [data-index]:not([data-index="0"])': 0, '.mempool-card-tx[data-txid]': 0 } });
  await calm(page, 'Restart');
}

/** A change in Chain lab runs from block to block, and the words of all three are final before it does. */
async function verifyLab(page, base, reduced) {
  await page.goto(new URL('/?lang=en#/chain-lab', base).href);
  const lab = page.locator('section.chain-lab');
  await lab.getByText('Chain valid', { exact: true }).waitFor();
  await page.evaluate(() => { window.moved = []; });
  await lab.getByLabel('Block 1 data', { exact: true }).fill('An edited parcel record.');
  await lab.getByText('Chain invalid', { exact: true }).waitFor();
  await eventually(async () => assert.equal(await page.evaluate(() => window.moved.filter(({ part }) => part === 'stage-block').length > 0), !reduced, 'The change runs through the lab'));
  await expect(lab.locator('.stage-caption[inert], .stage-link > i')).toHaveCount(0);
}

/** Ring and card of the tour travel to the next stop, and its words are there at once. */
async function verifyTourRide(page, reduced) {
  await menu(page, 'Tour of the simulator');
  await expect(page.locator('.workbench-tour-count')).toHaveText(/^Stop 1 /);
  await eventually(async () => assert.equal(await page.locator('.workbench-tour-ring').evaluate(ring => ring.getAnimations().length), 0, 'The ring rests'));
  const title = await page.locator('.workbench-tour-title').textContent();
  await page.evaluate(() => { window.moved = []; });
  await page.locator('.workbench-tour .btn-primary').click();
  await expect(page.locator('.workbench-tour-title')).not.toHaveText(title);
  await eventually(async () => assert.equal(await page.evaluate(() => window.moved.some(({ part }) => part === 'workbench-tour-ring')), !reduced, 'The ring travels'));
  await page.keyboard.press('Escape');
  await expect(page.locator('.workbench-tour, .workbench-tour-ring')).toHaveCount(0);
}

const GENESIS = { height: 900001, hash: `0000${'ab'.repeat(30)}` };
const entry = (name, zeros, digit) => ({ name, round: GENESIS, header: '00'.repeat(80), coinbase: '00', branch: [], bestHash: '0'.repeat(zeros) + digit.repeat(64 - zeros),
  bestZeros: zeros, difficulty: 16 ** zeros, proofs: 3, foundAt: 0 });

/** A better block of the visitor: the row climbs to its new place, and the page already names that place. */
async function verifyBoard(browser, base, options, reduced) {
  let rows = [entry('fixture-a', 8, '1'), entry('fixture-b', 7, '2'), entry('fixture-c', 6, '3'), entry('fixture-me', 5, '4')];
  const page = await openPage(browser, 'returning', { ...options, pool: route => route.request().method() === 'GET' && new URL(route.request().url()).pathname === '/api/leaderboard'
    ? route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ recent: { from: GENESIS.height - 143, to: GENESIS.height, rows }, allTime: rows }) })
    : route.abort('connectionrefused') });
  try {
    await page.clock.install();
    await page.addInitScript(watch);
    await page.addInitScript(() => localStorage.setItem('proofofwork-pool-name', 'fixture-me'));
    await visit(page, new URL('/?lang=en#/pool', base).href);
    const names = page.locator('.pool-panel-standings').first().locator('.pool-panel-cell-name');
    await expect(names).toHaveText(['fixture-a', 'fixture-b', 'fixture-c', 'fixture-me']);
    await page.locator('.pool-panel-standings').first().scrollIntoViewIfNeeded();

    const verify = '.pool-panel-entry .pool-panel-verify-btn';
    await press(page, verify, reduced, { now: { '.pool-panel-verify-row': 1 }, moves: ['pool-panel-verify'] });
    await calm(page, 'Proof');
    await press(page, verify, reduced, { now: { '.pool-panel-verify-row': 0 }, picture: true });
    await calm(page, 'Proof');

    rows = [rows[0], { ...rows[3], ...entry('fixture-me', 7, '1') }, rows[1], rows[2]];
    await page.evaluate(() => { window.moved = []; });
    await page.clock.fastForward(61_000);
    await expect(names).toHaveText(['fixture-a', 'fixture-me', 'fixture-b', 'fixture-c']);
    await expect(page.locator('[data-own] .pool-panel-cell-hash code').first()).toHaveAttribute('title', rows[1].bestHash);
    await eventually(async () => assert.equal(await page.evaluate(() => window.moved.some(({ part }) => part === 'pool-panel-entry')), !reduced, 'The row climbs'));
    await eventually(async () => assert.equal(await page.locator('.pool-panel-standings td > span[style]').count(), 0, 'The counting rank is gone'));
  } finally { await page.close(); }
}

export async function verifyMovements(browser, base) {
  if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) return [];
  const seed = await savedLongChain(12);
  for (const [width, height, reduced] of /** @type {[number, number, boolean][]} */ ([[1440, 900, false], [390, 844, false], [390, 844, true]])) {
    /** @type {import('playwright').BrowserContextOptions} */
    const options = { viewport: { width, height }, reducedMotion: reduced ? 'reduce' : 'no-preference', serviceWorkers: 'block' };
    const page = await openPage(browser, 'returning', options);
    try {
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(watch);
      await page.addInitScript(chain => {
        localStorage.setItem('proofofwork-chain', chain);
        localStorage.setItem('proofofwork-step-by-step', '0');
      }, seed);
      await visit(page, new URL('/?lang=en', base).href);
      await page.locator('.chain-band-tile-face').first().waitFor();
      await verifyDesk(page, reduced, width < 768);
      await verifyLab(page, base, reduced);
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
    await verifyBoard(browser, base, options, reduced);
  }
  return ['Menu, windows, checks, row and list, theme, views, tour, restart, Chain lab and leaderboard are finished right after the press; only pictures move, and none is left'];
}
