import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';
import { bitsOfZeros, meetsTarget } from '../../shared/bitcoin-block.mjs';
import { START_KEY } from '../src/lib/startChoice.js';
import { atOnce, eventually, expect, gone, menu, openContext, pageIn, workbench } from './workbench.helpers.mjs';

// A long chain stays smooth because only the blocks around the view are in the page
// (web/DESIGN.md, "Chain band"; useBlockWindow.js). Here with real layout and scrolling: no
// empty stretch in view, every block at its place, and following, holding and Tab as before.
const BLOCKS = 400;
const MOST_TILES = 90;

// The saved form of a real chain of BLOCKS mined blocks, built with the app's own modules.
export async function savedLongChain(blocks = BLOCKS) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const folder = await mkdtemp(join(tmpdir(), 'long-chain-'));
  try {
    const load = async (name, path) => {
      await build({ root, configFile: false, logLevel: 'error', ssr: { noExternal: true },
        build: { ssr: path, outDir: join(folder, name), emptyOutDir: true, rollupOptions: { output: { entryFileNames: 'module.mjs', inlineDynamicImports: true } } } });
      return import(pathToFileURL(join(folder, name, 'module.mjs')).href);
    };
    const { candidateHash, createBlockchain } = await load('chain', 'src/lib/blockchain.js');
    const chain = createBlockchain({ miningDifficulty: 1, halvingEvent: 21 });
    while (chain.blockArray.length <= blocks) {
      // The checks see blocks without any delay and would raise the difficulty: keep it easy.
      Object.assign(chain, { autoBits: bitsOfZeros(1), miningDifficulty: 1, samples: [] });
      const candidate = chain.prepareCandidate(chain.getActiveMiner());
      let nonce = 0;
      while (!meetsTarget(candidateHash(candidate, nonce), candidate.bits)) nonce++;
      assert.equal(chain.acceptBlock(candidate, nonce, candidateHash(candidate, nonce)).status, 'accepted');
    }
    Object.assign(chain, { autoBits: bitsOfZeros(1), miningDifficulty: 1, samples: [] });
    return JSON.stringify({ version: 1, ...chain.toSaved() });
  } finally { await rm(folder, { recursive: true, force: true }); }
}

export async function verifyLongChain(browser, base, output) {
  const saved = await savedLongChain();
  const open = async (width, height, { steps = false } = {}) => {
    const context = await openContext(browser, 'first', { viewport: { width, height }, reducedMotion: 'reduce', locale: 'en-US', hasTouch: width < 600 });
    await context.addInitScript(([key, chain, pinnable]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(key, 'play');
      localStorage.setItem('proofofwork-panorama-intro', 'hide');
      // Step by step a second click lets go of a held block; free play closes its details instead.
      if (pinnable) localStorage.setItem('proofofwork-step-by-step', '1');
      localStorage.setItem('proofofwork-chain', chain);
    }, /** @type {const} */ ([START_KEY, saved, steps]));
    const page = await pageIn(context);
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${base}/`);
    return { context, page, errors };
  };
  const shot = (page, label) => output && page.screenshot({ path: join(output, `long-chain-${label}.png`) });

  /* ---------- the row, wide and compact ---------- */
  for (const [width, height] of [[1512, 860], [390, 664]]) {
    const at = `${width} × ${height}`;
    const { context, page, errors } = await open(width, height, { steps: true });
    try {
      const item = index => page.locator(`.chain-band-row:not(.chain-band-strip) > .chain-band-item[data-index="${index}"]`);
      const row = () => page.evaluate(() => {
        const scroller = document.querySelector('.chain-band-scroll');
        const box = scroller.getBoundingClientRect();
        const items = [...scroller.querySelectorAll('.chain-band-row:not(.chain-band-strip) > .chain-band-item[data-index]')];
        const inView = el => { const b = el.getBoundingClientRect(); return b.width > 0 && b.right > box.left + 1 && b.left < box.right - 1; };
        return { left: scroller.scrollLeft, room: scroller.scrollWidth, end: scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 2,
          tiles: items.length, seen: items.filter(inView).map(el => Number(el.dataset.index)), gap: [...scroller.querySelectorAll('.chain-band-gap')].some(inView),
          step: items.at(-1).getBoundingClientRect().width, starts: Object.fromEntries(items.map(el => [el.dataset.index, el.getBoundingClientRect().left - box.left + scroller.scrollLeft])) };
      });
      // A learner's scroll: only their own hand on the row ends following the newest block.
      const scrollRow = left => page.evaluate(to => {
        const scroller = document.querySelector('.chain-band-scroll');
        scroller.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
        scroller.scrollLeft = to;
      }, Math.max(0, left));
      const settled = wanted => eventually(async () => {
        const now = await row();
        assert.ok(!now.gap && (!wanted || wanted(now)), `${at}: an empty stretch stays in view: ${JSON.stringify({ ...now, starts: undefined })}`);
        return now;
      }, { timeout: 5000 });
      await item(BLOCKS).waitFor();
      const start = await atOnce(async () => {
        const start = await settled(now => now.end);
        assert.ok(start.seen.includes(BLOCKS), `${at}: a restored chain opens at its newest block`);
        return start;
      });
      await shot(page, `${width}`);
      // From the newest end to Genesis and back: near steps, then jumps.
      const places = [...Array.from({ length: 12 }, (_, i) => start.left - i * width * .8), start.room / 2, start.room / 5, 0, start.room * .7];
      for (const place of places) {
        await scrollRow(place);
        await atOnce(async () => {
          const now = await settled();
          assert.ok(now.tiles <= MOST_TILES, `${at}: ${now.tiles} tiles in the page`);
          assert.ok(now.seen.length >= Math.floor(width / now.step) - 1, `${at}: blocks fill the view at ${place}`);
          assert.deepEqual(now.seen, now.seen.map((_, i) => now.seen[0] + i), `${at}: no block is missing in view`);
          assert.ok(Math.abs(now.room - start.room) <= 8, `${at}: the row keeps its length (${start.room}, now ${now.room})`);
          for (const index of now.seen.filter(index => index > 0)) {
            assert.ok(Math.abs(now.starts[index] - now.starts[now.seen.at(-1)] - (index - now.seen.at(-1)) * now.step) < 2, `${at}: block ${index} stands at its place`);
          }
        });
      }
      const middle = await atOnce(async () => {
        const middle = await settled();
        assert.ok(middle.seen[0] > 200, `${at}: the jump lands in the middle, not at ${middle.seen} (${middle.left} of ${middle.room})`);
        return middle;
      });

      // Scrolled back, a new block leaves the view where it is.
      const wb = workbench(page);
      const auto = page.getByRole('button', { name: 'Auto-mine', exact: true });
      if (await auto.getAttribute('aria-pressed') === 'true') await auto.click();
      await wb.mine(BLOCKS + 1).evaluate(button => button.click());
      await wb.mine(BLOCKS + 2).waitFor();
      await atOnce(async () => {
        const after = await settled();
        assert.ok(Math.abs(after.left - middle.left) <= 2, `${at}: the row stays on its blocks (${middle.left}, now ${after.left})`);
      });
      // Holding a block keeps it; letting go returns to the newest one.
      const held = middle.seen[1];
      const face = item(held).locator('.chain-band-tile-face');
      await face.evaluate((/** @type {HTMLElement} */ button) => button.click());
      await expect(face).toHaveAttribute('aria-pressed', 'true');
      await wb.mine(BLOCKS + 2).evaluate(button => button.click());
      await wb.mine(BLOCKS + 3).waitFor();
      await atOnce(async () => assert.equal(await face.getAttribute('aria-pressed'), 'true', `${at}: the held block stays`));
      if (width < 600) {
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.locator('.chain-view-switch').click();
        const number = page.locator(`.chain-timeline-row[data-index="${held}"] .chain-timeline-n`);
        await number.waitFor({ state: 'attached' });
        await eventually(async () => assert.ok(await number.evaluate(el => el.getBoundingClientRect().top > innerHeight)));
        await atOnce(async () => assert.equal(await number.evaluate(el => el.getAnimations().length), 0));
        await number.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await page.waitForFunction(() => document.querySelector('.chain-timeline-row.is-selected .chain-timeline-n')?.getAnimations().length);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.locator('.chain-view-switch').click();
        await face.waitFor();
        await expect(face).toHaveAttribute('aria-pressed', 'true');
      }
      await face.evaluate((/** @type {HTMLElement} */ button) => button.click());
      await settled(now => now.end && now.seen.includes(BLOCKS + 2));
      // At the end the row follows the next block.
      await wb.mine(BLOCKS + 3).evaluate(button => button.click());
      await settled(now => now.end && now.seen.includes(BLOCKS + 3));

      if (width > 1000) {
        // Shift+Tab walks back through the chain, far past what was in the page at first.
        await item(BLOCKS - 2).locator('.chain-band-tile-face').focus();
        const focused = () => page.evaluate(() => Number(document.activeElement?.closest('[data-index]')?.dataset.index ?? -1));
        const visited = new Set();
        for (let press = 0; press < 160 && !visited.has(BLOCKS - 40); press++) {
          await page.keyboard.press('Shift+Tab');
          const index = await atOnce(async () => {
            const index = await focused();
            assert.notEqual(index, -1, `The focus stays in the chain after block ${[...visited].at(-1)}`);
            return index;
          });
          visited.add(index);
          await settled();
        }
        assert.ok(visited.has(BLOCKS - 40) && visited.has(BLOCKS - 25), 'Every earlier block can be reached with the keyboard');
      }

      // The checks stand under their blocks, also in the middle of the chain.
      await wb.chainPill().click();
      await page.getByRole('list', { name: 'Checks per block' }).waitFor();
      await scrollRow((await row()).room / 2);
      const { seen } = await settled(now => now.seen[0] < 300);
      await eventually(async () => {
        const apart = await page.evaluate(index => {
          const check = document.querySelector(`.chain-band-strip [aria-label^="Block ${index}:"]`).getBoundingClientRect();
          const tile = document.querySelector(`.chain-band-item[data-index="${index}"] .chain-band-tile`).getBoundingClientRect();
          return Math.abs(check.left - tile.left);
        }, seen[1]);
        assert.ok(apart < 2, `${at}: the check stands under its block (${apart} px apart)`);
      });
      await shot(page, `${width}-checks`);
      if (width > 1024) {
        await item(seen[1]).locator('.chain-compare').click();
        await page.locator('.chain-evidence').waitFor();
        await item(seen[1]).locator('.chain-compare').hover();
        await page.mouse.wheel(-1000000, 0);
        await settled(now => now.seen.includes(0));
        await atOnce(async () => assert.ok((await row()).seen.includes(0), 'Inspecting a link must not pull the row back after a wheel scroll'), { page, after: 240 });
      }
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }

  /* ---------- the list on a phone ---------- */
  const { context, page, errors } = await open(390, 844);
  try {
    const toggle = workbench(page).chainPill();
    await toggle.tap();
    await page.locator('.chain-band-strip').waitFor();
    // The lazy strip adds height. Neither that resize nor Safari scroll snap
    // should replace the newest pair with a view of the candidate.
    const newest = page.locator(`[data-index="${BLOCKS}"] .chain-compare`);
    await atOnce(async () => {
      const linkBox = await newest.boundingBox();
      assert.ok(linkBox && linkBox.x >= 0 && linkBox.x + linkBox.width <= 390, 'The newest link is visible on first open');
    }, { page, after: 300 });
    await toggle.tap();
    await page.getByRole('button', { name: /list/i }).first().click();
    await page.locator('.chain-timeline-row[data-index]').first().waitFor();
    const look = () => page.evaluate(() => {
      const inView = el => { const b = el.getBoundingClientRect(); return b.height > 0 && b.bottom > 1 && b.top < innerHeight - 1; };
      const rows = [...document.querySelectorAll('.chain-timeline-row[data-index]')];
      return { gap: [...document.querySelectorAll('.chain-timeline-gap')].some(inView), rows: rows.length, seen: rows.filter(inView).map(el => Number(el.dataset.index)),
        tall: document.querySelector('.chain-timeline-list').getBoundingClientRect().height };
    });
    const settled = wanted => eventually(async () => {
      const now = await look();
      assert.ok(!now.gap && (!wanted || wanted(now)), `List: an empty stretch stays in view: ${JSON.stringify(now)}`);
      return now;
    }, { timeout: 5000 });
    const start = await settled(now => now.seen.includes(BLOCKS));
    for (const share of [.05, .1, .3, .6, .9, .45]) {
      await page.evaluate(top => scrollTo(0, top), start.tall * share);
      await atOnce(async () => {
        const now = await settled();
        assert.ok(now.rows <= MOST_TILES, `List: ${now.rows} rows in the page`);
        assert.ok(now.seen.length >= 20, `List: rows fill the view at ${share}: ${now.seen}`);
        assert.deepEqual(now.seen, now.seen.map((_, i) => now.seen[0] - i), 'List: no block is missing in view');
        assert.ok(Math.abs(now.tall - start.tall) <= 40, `List: it keeps its height (${start.tall}, now ${now.tall})`);
      });
    }
    // An opened row stays open while it is far out of view.
    const opened = (await look()).seen[5];
    const line = page.locator(`.chain-timeline-row[data-index="${opened}"] .chain-timeline-sum`);
    await line.click();
    // Free play opens a modal over the list. Let its lazy content arrive
    // before dismissing it; its close button moves as that content loads.
    const inspector = page.getByRole('dialog', { name: `Block #${opened}`, exact: true });
    await inspector.locator('.selected-block').waitFor();
    await page.keyboard.press('Escape');
    await gone(inspector);
    await page.evaluate(() => scrollTo(0, 0));
    await settled(now => now.seen.includes(BLOCKS));
    await expect(line).toHaveAttribute('aria-expanded', 'true');
    // The status belongs at the top, and each check is attached to its own block.
    const health = page.locator('.chain-timeline-health button').first();
    await eventually(async () => assert.ok(await health.evaluate(button => button.getBoundingClientRect().bottom < innerHeight)));
    await health.click();
    const strip = page.getByRole('list', { name: 'Checks per block' });
    await strip.waitFor();
    const box = await strip.evaluate(el => ({ top: el.getBoundingClientRect().top + scrollY, height: el.getBoundingClientRect().height }));
    for (const share of [0, .5, .8]) {
      await page.evaluate(top => scrollTo(0, top), box.top + box.height * share);
      await settled();
      await atOnce(async () => assert.ok(await strip.getByRole('listitem').count() <= MOST_TILES + 1, 'List: only the checks around the view are in the page'));
      await atOnce(async () => assert.equal(await strip.locator('.chain-timeline-row:not(:has(.chain-band-chk))').count(), 0));
    }
    await shot(page, 'list-checks');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
  const kept = await verifyLongSave(browser, base, saved);
  return [...kept, `A chain of ${BLOCKS} blocks keeps at most ${MOST_TILES} tiles in the page; row, checks and list show every block in place while scrolling`];
}

// A chain that localStorage has no room for moves to IndexedDB and stays there, in every engine.
// Here localStorage refuses it as a full one would; the limit in characters: chainStore.test.js.
const CHAIN = 'proofofwork-chain';
export async function verifyLongSave(browser, base, saved) {
  const visit = async ({ database = true } = {}) => {
    const context = await openContext(browser, 'first', { viewport: { width: 1512, height: 860 }, reducedMotion: 'reduce', locale: 'en-US' });
    await context.addInitScript(([start, name, chain, indexed]) => {
      const set = Storage.prototype.setItem;
      if (localStorage.getItem(start) === null) {
        for (const [key, value] of [[start, 'play'], ['proofofwork-panorama-intro', 'hide'], ['proofofwork-step-by-step', '1'], [name, chain]]) set.call(localStorage, key, value);
      }
      Storage.prototype.setItem = function (key, value) {
        if (key === name && value.length > 100_000) throw new DOMException('No room', 'QuotaExceededError');
        return set.call(this, key, value);
      };
      // A full disk ends the whole transaction.
      if (!indexed) /** @type {Omit<IDBObjectStore, 'put'> & { put(value: unknown): void }} */ (IDBObjectStore.prototype).put = function () { try { this.transaction.abort(); } catch { /* Ended already. */ } };
    }, [START_KEY, CHAIN, saved, database]);
    return context;
  };
  const errors = [];
  const load = async (page, next) => {
    await page.goto(`${base}/`);
    await workbench(page).mine(next).waitFor();
    return page;
  };
  const start = async (context, next) => {
    const page = await pageIn(context);
    page.setDefaultTimeout(30000);
    page.on('pageerror', error => errors.push(error.message));
    return load(page, next);
  };
  const mine = async (page, height) => {
    const auto = page.getByRole('button', { name: 'Auto-mine', exact: true });
    if (await auto.getAttribute('aria-pressed') === 'true') await auto.click();
    await workbench(page).mine(height).evaluate(button => button.click());
    await workbench(page).mine(height + 1).waitFor();
  };
  // What the database holds: the number of blocks its head names and the heights it has.
  const inDatabase = page => page.evaluate(name => new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    // Asked before the app has made the database: leave none behind, or the app finds it empty.
    let early = false;
    request.onupgradeneeded = () => { early = true; request.transaction.abort(); };
    request.onerror = () => { if (early) resolve({ count: 0, heights: [] }); else reject(request.error); };
    request.onsuccess = () => {
      const store = request.result.transaction('chain').objectStore('chain');
      const head = store.get('head'), keys = store.getAllKeys(IDBKeyRange.bound(1, 1e9));
      keys.onsuccess = () => { request.result.close(); resolve({ count: head.result?.count ?? 0, heights: keys.result }); };
    };
  }), CHAIN);
  const until = (read, wanted, message) => eventually(async () => {
    const now = await read();
    assert.ok(wanted(now), `${message}: ${JSON.stringify(now).slice(0, 300)}`);
  }, { timeout: 10000 });
  const written = (page, count) => until(() => inDatabase(page), now => now.count === count && now.heights.length === count, `${count} blocks are saved`);
  const local = page => page.evaluate(name => localStorage.getItem(name), CHAIN);
  const status = page => workbench(page).chainPill().textContent();
  const note = async page => {
    await page.getByRole('button', { name: 'More', exact: true }).click();
    const text = await page.locator('.top-bar-menu-saved').textContent();
    await page.keyboard.press('Escape');
    return text;
  };

  const context = await visit();
  try {
    const page = await start(context, BLOCKS + 1);
    const valid = await status(page);
    await mine(page, BLOCKS + 1);
    await written(page, BLOCKS + 1);
    await until(() => local(page), text => text === '{"version":2}', 'localStorage names the long save');
    await eventually(async () => assert.equal(await note(page), 'Chain saved in this browser'));
    await mine(page, BLOCKS + 2);
    await written(page, BLOCKS + 2);
    await load(page, BLOCKS + 3);
    await eventually(async () => assert.equal(await status(page), valid, 'A long chain loads as it was: valid'));
    // Two tabs go on with each other's blocks (two-tabs.acceptance.mjs), here through the database.
    const other = await start(context, BLOCKS + 3);
    await mine(other, BLOCKS + 3);
    await mine(other, BLOCKS + 4);
    await written(other, BLOCKS + 4);
    await mine(page, BLOCKS + 5);
    await written(page, BLOCKS + 5);
    await workbench(other).mine(BLOCKS + 6).waitFor();
    await load(page, BLOCKS + 6);
    await eventually(async () => assert.equal(await status(page), valid, 'The blocks of two tabs make one valid chain'));
    // Restart chain replaces the long save, in the other tab too.
    await menu(page, 'Restart chain');
    await workbench(other).mine(1).or(other.getByRole('button', { name: 'Start demo', exact: true })).first().waitFor();
    await other.close();
    await until(() => inDatabase(page), now => now.count === 0 && now.heights.length === 0, 'Restart empties the database');
    await eventually(async () => assert.equal(JSON.parse(await local(page)).blocks.length, 0));
  } finally { await context.close(); }

  const full = await visit({ database: false });
  try {
    const page = await start(full, BLOCKS + 1);
    await mine(page, BLOCKS + 1);
    await until(() => note(page), text => text === 'No room for the longer chain; an earlier state is saved', 'The menu says what is saved');
    await atOnce(async () => assert.equal(await local(page), saved, 'The older save stays'));
    await load(page, BLOCKS + 1);
  } finally { await full.close(); }
  assert.deepEqual(errors, []);
  return [`A chain beyond localStorage is kept in IndexedDB: ${BLOCKS + 2} blocks after a reload, two tabs, Restart, and the older save when nothing fits`];
}
