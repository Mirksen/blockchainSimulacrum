import assert from 'node:assert/strict';
import { join } from 'node:path';
import { INTRO_KEY, STOPS } from '../src/lib/introduction.js';
import { atOnce, eventually, expect, gone, menu, openContext, optOut, pageIn, workbench } from './workbench.helpers.mjs';

// The introduction of a first visit (web/DESIGN.md, "Introduction"): twelve stops over two real blocks. At every
// stop something is lit, the card covers none of it and is whole, and only the card answers. Every way out leaves
// the page as it was: nothing dark, nothing out of reach, no window, no held clock.

/** @typedef {{ width: number, height: number }} Size */

/** What the card of a stop talks about. The light may end at the card, but none of this lies under it. */
const SHOWN = {
  miners: '.next-block-lane', tries: '.chain-band-cand .block-assembly', balance: '.wallets-card-row', link: '.intro-tag', inside: '.pan-inspector [data-fact]',
  pool: '.intro-touch', pay: '.details-modal .value-flow', again: '.next-block-lane.is-winner', flow: '.wallets-card-row', after: '.wallets-card-row', loop: '.chain-band-cand .block-assembly', pace: '.pan-target-trigger',
};
/**
 * On a low phone three miners or six wallets do not fit above the card. What the card names is still there: every
 * miner by name, the lit wallet and the first of them all.
 */
const SHOWN_LOW = { ...SHOWN, miners: '.next-block-lane .next-block-nm', balance: '.intro-ring:not([hidden])', flow: 'li:nth-child(-n + 4) > .wallets-card-row', after: 'li:nth-child(-n + 4) > .wallets-card-row' };

/** What is wrong with the picture of a stop. Runs in the page. */
const flaws = (/** @type {string} */ shown) => {
  const stop = /** @type {HTMLElement} */ (document.querySelector('.intro')).dataset.place;
  const box = node => node.getBoundingClientRect();
  const card = document.querySelector('.intro-card'), c = box(card);
  const lit = [...document.querySelectorAll('.intro-ring:not([hidden])')].map(box);
  const shared = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const covered = lit.reduce((sum, ring) => sum + shared(ring, c), 0);
  const words = card.querySelector('.intro-words');
  // How much of a node its windows and the screen show. At `loop` the light travels, and a phone shows one part at a time.
  const share = node => {
    const { left, top, right, bottom, width, height } = box(node), seen = { left: Math.max(0, left), top: Math.max(0, top), right: Math.min(innerWidth, right), bottom: Math.min(innerHeight, bottom) };
    for (let pane = node.parentElement; pane && pane !== document.body; pane = pane.parentElement) {
      if (getComputedStyle(pane).overflowY === 'visible') continue;
      const edge = box(pane);
      Object.assign(seen, { left: Math.max(seen.left, edge.left), top: Math.max(seen.top, edge.top), right: Math.min(seen.right, edge.right), bottom: Math.min(seen.bottom, edge.bottom) });
    }
    return Math.max(0, seen.right - seen.left) * Math.max(0, seen.bottom - seen.top) / (width * height || 1);
  };
  const marks = [...document.querySelectorAll('.intro-marks i:not([hidden])')].map(box);
  return [
    !lit.length && 'nothing is lit',
    lit.some(ring => ring.width < 20 || ring.height < 12) && 'a lit part is only a strip',
    [...document.querySelectorAll(shown)].some(node => shared(box(node), c) > 1) && `the card covers ${shown}`,
    stop !== 'loop' && [...document.querySelectorAll(shown)].some(node => share(node) < .6) && `${shown} is out of sight`,
    covered > 1 && `the card covers ${Math.round(covered)} px² of what is lit`,
    (c.left < -.5 || c.top < -.5 || c.right > innerWidth + .5 || c.bottom > innerHeight + .5) && 'the card leaves the screen',
    [...card.querySelectorAll('*')].some(node => box(node).right > c.right + 1) && 'something is wider than the card',
    words.scrollHeight > words.clientHeight + 1 && `the words need ${words.scrollHeight - words.clientHeight} px more`,
    [...card.querySelectorAll('button')].some(button => box(button).height < 43.5) && 'a button is too low for a finger',
    marks.some(mark => mark.left < 0 || mark.top < 0 || mark.right > innerWidth || mark.bottom > innerHeight) && 'a number leaves the screen',
    marks.some(mark => shared(mark, c) > 1) && 'a number lies on the card',
    document.documentElement.scrollWidth > innerWidth && 'the page is wider than the screen',
    !card.contains(document.activeElement) && 'the focus is not in the card',
  ].filter(Boolean).map(flaw => `${stop}: ${flaw}`);
};

/** What an introduction that has ended left behind. Runs in the page. */
const remains = () => [
  document.querySelector('.intro') && 'the introduction',
  document.getElementById('root').inert && 'a page that does not answer',
  document.getElementById('root').style.paddingBottom && 'room under the page',
  document.querySelector('dialog[open]') && 'an open window',
  document.getAnimations().some(animation => animation.playState === 'paused') && 'a held movement',
  document.querySelector('.next-block-slow') && 'slow motion',
].filter(Boolean);

/** @param {import('playwright').Page} page */
export function introduction(page) {
  const card = stop => page.locator(`.intro[data-place="${stop}"]:not(.is-quiet) .intro-card`);
  return {
    card,
    next: () => page.locator('.intro-card .btn-primary').click(),
    /** Waits until the light is fully on, and the card and the numbers have come to rest. */
    async at(stop) {
      await card(stop).waitFor();
      await page.waitForFunction(() => {
        const rings = [...document.querySelectorAll('.intro-ring:not([hidden])')];
        const places = [document.querySelector('.intro-card'), ...rings].map(node => JSON.stringify(node.getBoundingClientRect())).join();
        const moving = document.getAnimations().some(({ playState, effect }) => playState === 'running' && effect.getTiming().iterations === 1
          && /** @type {KeyframeEffect} */ (effect).target?.closest('.intro-card, .intro-ring, .intro-dark, .intro-marks, .intro-tag'));
        // In frames, not in time: a busy machine draws fewer than eight in a second.
        const rests = globalThis.introPlaces === places && !moving ? globalThis.introRests + 1 : 0;
        Object.assign(globalThis, { introPlaces: places, introRests: rests });
        return rests > 6 && rings.length > 0 && rings.every(ring => Number(ring.style.getPropertyValue('--shut')) === 0);
      }, undefined, { polling: 'raf' });
    },
    async walkTo(stop) {
      for (const name of STOPS.slice(0, STOPS.indexOf(stop))) {
        await card(name).waitFor();
        await this.next();
      }
      await this.at(stop);
    },
  };
}

/**
 * @param {import('playwright').Browser} browser
 * @param {string} base
 * @param {Size} viewport
 * @param {import('playwright').BrowserContextOptions & { storage?: Record<string, string>, errors?: string[], blocked?: string }} [options]
 */
export async function arrive(browser, base, viewport, { storage = {}, errors = [], blocked, ...options } = {}) {
  const context = await openContext(browser, 'first', { viewport, locale: 'en-US', ...options });
  await context.addInitScript(entries => {
    localStorage.setItem('proofofwork-start', 'play');
    for (const [key, value] of Object.entries(entries)) if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
  }, storage);
  const page = await pageIn(context);
  page.setDefaultTimeout(60_000); // A search takes ten seconds on average and sometimes much longer.
  page.on('pageerror', error => errors.push(error.message));
  if (blocked) await page.route(blocked, route => route.abort());
  await page.goto(`${base}/`);
  await page.locator('.welcome-mine').waitFor();
  await optOut(page);
  return page;
}

/**
 * All stops at one size, each with its picture for review.
 * @param {import('playwright').Browser} browser
 * @param {string} base
 * @param {string} output
 * @param {Size & { name?: string, shown?: typeof SHOWN }} size
 */
export async function walk(browser, base, output, { width, height, name = `${width}x${height}`, shown = SHOWN }, options = {}) {
  const errors = [];
  const page = await arrive(browser, base, { width, height }, { errors, ...options });
  const intro = introduction(page);
  await page.locator('.welcome-mine').click();
  for (const stop of STOPS) {
    await intro.at(stop);
    // The wallets light up together first, then the light closes in on the winner.
    if (stop === 'balance') await expect(page.locator('.intro-gain .is-here')).toHaveCount(1);
    await eventually(async () => assert.deepEqual(await page.evaluate(flaws, shown[stop]), [], name), { timeout: 5000 });
    if (output) await page.screenshot({ path: join(output, `introduction-${name}-${STOPS.indexOf(stop) + 1}-${stop}.png`) });
    if (stop !== STOPS.at(-1)) await intro.next();
  }
  // An arrow advances the explanation. Only an explicit choice starts another search.
  await page.keyboard.press('ArrowRight');
  const last = page.locator('.intro-foot');
  await last.getByRole('button', { name: /^(Keep mining|Weiterminen)$/ }).waitFor();
  await last.getByRole('button', { name: /^(Stay paused|Pausiert bleiben)$/ }).press('Enter');
  await isOver(page, `${name}, after the last stop`);
  await atOnce(async () => {
    assert.equal(await page.locator('.chain-band-tile-face').count(), 3, 'Genesis and two explained blocks');
    assert.equal(await page.locator('.next-block-lane.is-live').count(), 0, 'No third search');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'workbench');
  }, { page, after: 1000 });
  assert.deepEqual(errors, [], name);
  await page.context().close();
}

/** A phone turned at every stop, and back: light, card, row and open window follow. */
async function turn(browser, base) {
  const errors = [], upright = { width: 390, height: 844 };
  const page = await arrive(browser, base, upright, { errors, hasTouch: true, isMobile: browser.browserType().name() === 'chromium', locale: 'de-DE' });
  const intro = introduction(page);
  await page.locator('.welcome-mine').click();
  for (const stop of STOPS) {
    await intro.at(stop);
    for (const size of [{ width: 844, height: 390 }, upright]) {
      await page.setViewportSize(size);
      await page.waitForFunction(width => innerWidth === width, size.width); // Or this looks at the picture before.
      await eventually(async () => assert.deepEqual(await page.evaluate(flaws, SHOWN[stop]), [], `turned to ${size.width}x${size.height}`));
    }
    // There and back at once: the page hears of one new size only, and that is the old one.
    await page.setViewportSize({ width: 844, height: 390 });
    await page.setViewportSize(upright);
    await eventually(async () => assert.deepEqual(await page.evaluate(flaws, SHOWN[stop]), [], 'turned there and back'), { timeout: 15_000 });
    await intro.next();
  }
  await isOver(page, 'turned');
  assert.deepEqual(errors, []);
  await page.context().close();
}

/** Nothing is left of the introduction, and it is seen. */
async function isOver(page, label) {
  await gone(page.locator('.intro'));
  await eventually(async () => {
    assert.deepEqual(await page.evaluate(remains), [], `${label}: left behind`);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), INTRO_KEY), '1', `${label}: seen`);
  });
}

/**
 * The ways out: at a stop (`null`), and so many ms after its button, while something moves.
 * @type {[stop: import('../src/lib/introduction.js').Stop, ms: number | null][]}
 */
const EXITS = [['tries', null], ['inside', null], ['pay', null], ['flow', null], ['tries', 300], ['link', 500], ['pool', 400], ['pay', 700], ['again', 1500], ['flow', 600]];

/** @param {import('playwright').Browser} browser @param {string} base */
function leave(browser, base) {
  const errors = [];
  const sizes = [{ width: 1512, height: 860 }, { width: 390, height: 844 }];
  return EXITS.map(([stop, ms], i) => async () => {
    const label = `leaving at ${stop}${ms === null ? '' : `, ${ms} ms after its button`}`;
    const page = await arrive(browser, base, sizes[i % 2], { errors });
    const intro = introduction(page);
    await page.locator('.welcome-mine').click();
    await intro.walkTo(stop);
    if (ms === null && i < 2) await page.locator('.intro-card').getByRole('button', { name: 'Skip', exact: true }).click();
    else {
      if (ms !== null) {
        await intro.next();
        // eslint-disable-next-line no-restricted-properties -- the moment in between is what this looks at
        await page.waitForTimeout(ms);
      }
      await page.keyboard.press('Escape');
    }
    await isOver(page, label);
    // The held clock runs again, and nothing opens or lights up late.
    await atOnce(async () => assert.deepEqual(await page.evaluate(remains), [], `${label}, later`), { page, after: 2500 });
    // The top bar stays where it is; on a phone the cards below the mempool move with every block that is found.
    await page.locator('.top-bar-more').click();
    await expect(page.locator('.top-bar-menu'), `${label}: the page answers`).toBeVisible();
    assert.deepEqual(errors, [], label);
    await page.context().close();
  });
}

/** It starts once by itself, waits for the visitor after "look around", and runs again from the menu. */
async function again(browser, base) {
  const errors = [];
  const page = await arrive(browser, base, { width: 1512, height: 860 }, { errors });
  const intro = introduction(page), { tiles } = workbench(page);
  await page.locator('.welcome-explore').click();
  await intro.at('miners');
  await atOnce(async () => assert.equal(await tiles().count(), 1, 'Looking around does not mine'), { page, after: 1500 });
  await page.keyboard.press('m');
  await atOnce(async () => assert.equal(await page.locator('.next-block-lane.is-live').count(), 0, 'The keys of the page wait'), { page, after: 300 });
  await page.keyboard.press('Escape');
  await isOver(page, 'looked around');
  await page.reload();
  await page.locator('.next-block .btn-primary').waitFor();
  const close = page.locator('.pan-welcome .pan-x');
  await close.click();
  await gone(page.locator('.pan-welcome'));
  await atOnce(async () => assert.equal(await page.locator('.intro').count(), 0, 'It begins by itself only once'), { page, after: 1200 });

  const auto = page.getByRole('button', { name: 'Auto-mine', exact: true });
  await expect(auto, 'A new chain mines on by itself').toHaveAttribute('aria-pressed', 'true');
  await page.locator('.next-block .btn-primary').click();
  await eventually(async () => assert.ok(await tiles().count() > 3), { timeout: 60_000 });
  await menu(page, 'Follow two blocks');
  const blockCount = () => page.locator('.chain-band-tile-face').count();
  let walked = 0;
  for (const stop of STOPS) {
    await intro.at(stop);
    await eventually(async () => assert.deepEqual(await page.evaluate(flaws, SHOWN[stop]), [], 'again, on a longer chain'), { timeout: 5000 });
    if (stop === STOPS.at(-1)) walked = await blockCount();
    await intro.next();
  }
  await isOver(page, 'watched again');
  await eventually(async () => assert.ok(await blockCount() > walked, 'Keep mining starts another search'), { timeout: 60_000 });
  await expect(auto, 'Mining goes on by itself as before').toHaveAttribute('aria-pressed', 'true');

  await auto.click();
  await menu(page, 'Follow two blocks');
  await intro.at('miners');
  await page.evaluate(() => { location.hash = '#/hash-lab'; });
  await gone(page.locator('.intro'));
  await eventually(async () => assert.deepEqual(await page.evaluate(remains), [], 'Another view ends it'));
  assert.deepEqual(errors, []);
  await page.context().close();
}

/** Without its code the visit goes on at once: it never waits in slow motion for a part that does not come. */
async function without(browser, base) {
  const errors = [];
  const page = await arrive(browser, base, { width: 1512, height: 860 }, { errors, blocked: '**/assets/Introduction-*.js' });
  await page.locator('.welcome-mine').click();
  await gone(page.locator('.pan-welcome'));
  await eventually(async () => assert.deepEqual(await page.evaluate(remains), [], 'without its code'));
  await workbench(page).tile(1).waitFor();
  assert.deepEqual(errors, []);
  await page.context().close();
}

/** @param {(() => Promise<unknown>)[]} jobs @param {number} hands */
async function inParallel(jobs, hands) {
  const rest = [...jobs];
  await Promise.all(Array.from({ length: hands }, async () => { for (let job = rest.shift(); job; job = rest.shift()) await job(); }));
}

/**
 * @param {import('playwright').Browser} browser
 * @param {string} base
 * @param {string} output
 */
export async function verifyIntroduction(browser, base, output) {
  const phone = { hasTouch: true, locale: 'de-DE' };
  await inParallel([
    () => again(browser, base),
    () => without(browser, base),
    () => turn(browser, base),
    () => walk(browser, base, output, { width: 1512, height: 860 }),
    // The least room beside an open window, in the language with the longer words.
    () => walk(browser, base, output, { width: 1280, height: 720 }, { locale: 'de-DE' }),
    () => walk(browser, base, output, { width: 390, height: 844 }, { ...phone, storage: { 'proofofwork-light': '1' } }),
    () => walk(browser, base, output, { width: 844, height: 390 }, phone),
    // The least room above the card: the smallest iPhone, with the bars of Safari.
    () => walk(browser, base, output, { width: 375, height: 549, shown: SHOWN_LOW }, phone),
    () => walk(browser, base, output, { width: 768, height: 1024 }, { ...phone, reducedMotion: 'reduce' }),
    ...leave(browser, base)
  ], 6);
  return ['Introduction: twelve stops on six screens and on a turned phone, ten ways out, once by itself, again from the menu, and a visit without its code'];
}
