import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';
import { bitsOfZeros, meetsTarget } from '../../shared/bitcoin-block.mjs';
import { START_KEY } from '../src/lib/startChoice.js';
import { isolateNetwork, workbench } from './workbench.helpers.mjs';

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
      return import(pathToFileURL(join(folder, name, 'module.mjs')));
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
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'en-US', hasTouch: width < 600 });
    await isolateNetwork(context);
    await context.addInitScript(([key, chain, pinnable]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(key, 'play');
      localStorage.setItem('proofofwork-panorama-intro', 'hide');
      // Step by step a second click lets go of a held block; free play closes its details instead.
      if (pinnable) localStorage.setItem('proofofwork-step-by-step', '1');
      localStorage.setItem('proofofwork-chain', chain);
    }, [START_KEY, saved, steps]);
    const page = await context.newPage();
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
      const settled = async wanted => {
        const until = Date.now() + 5000;
        for (;;) {
          const now = await row();
          if (!now.gap && (!wanted || wanted(now))) return now;
          assert.ok(Date.now() < until, `${at}: an empty stretch stays in view: ${JSON.stringify({ ...now, starts: undefined })}`);
          await page.waitForTimeout(20);
        }
      };
      await item(BLOCKS).waitFor();
      const start = await settled(now => now.end);
      assert.ok(start.seen.includes(BLOCKS), `${at}: a restored chain opens at its newest block`);
      await shot(page, `${width}`);
      // From the newest end to Genesis and back: near steps, then jumps.
      const places = [...Array.from({ length: 12 }, (_, i) => start.left - i * width * .8), start.room / 2, start.room / 5, 0, start.room * .7];
      for (const place of places) {
        // Only the learner's own hand ends following the newest block, so each step is one.
        await page.evaluate(left => {
          const scroller = document.querySelector('.chain-band-scroll');
          scroller.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
          scroller.scrollLeft = left;
        }, Math.max(0, place));
        const now = await settled();
        assert.ok(now.tiles <= MOST_TILES, `${at}: ${now.tiles} tiles in the page`);
        assert.ok(now.seen.length >= Math.floor(width / now.step) - 1, `${at}: blocks fill the view at ${place}`);
        assert.deepEqual(now.seen, now.seen.map((_, i) => now.seen[0] + i), `${at}: no block is missing in view`);
        assert.ok(Math.abs(now.room - start.room) <= 8, `${at}: the row keeps its length (${start.room}, now ${now.room})`);
        for (const index of now.seen.filter(index => index > 0)) {
          assert.ok(Math.abs(now.starts[index] - now.starts[now.seen.at(-1)] - (index - now.seen.at(-1)) * now.step) < 2, `${at}: block ${index} stands at its place`);
        }
      }
      const middle = await settled();
      assert.ok(middle.seen[0] > 200, `${at}: the jump lands in the middle, not at ${middle.seen} (${middle.left} of ${middle.room})`);

      // Scrolled back, a new block leaves the view where it is.
      const wb = workbench(page);
      const auto = page.getByRole('button', { name: 'Auto-mine', exact: true });
      if (await auto.getAttribute('aria-pressed') === 'true') await auto.click();
      await wb.mine(BLOCKS + 1).evaluate(button => button.click());
      await wb.mine(BLOCKS + 2).waitFor();
      const after = await settled();
      assert.ok(Math.abs(after.left - middle.left) <= 2, `${at}: the row stays on its blocks (${middle.left}, now ${after.left})`);
      // Holding a block keeps it; letting go returns to the newest one.
      const held = middle.seen[1];
      const face = item(held).locator('.chain-band-tile-face');
      await face.evaluate(button => button.click());
      assert.equal(await face.getAttribute('aria-pressed'), 'true');
      await wb.mine(BLOCKS + 2).evaluate(button => button.click());
      await wb.mine(BLOCKS + 3).waitFor();
      assert.equal(await face.getAttribute('aria-pressed'), 'true', `${at}: the held block stays`);
      await face.evaluate(button => button.click());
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
          const index = await focused();
          assert.notEqual(index, -1, `The focus stays in the chain after block ${[...visited].at(-1)}`);
          visited.add(index);
          await settled();
        }
        assert.ok(visited.has(BLOCKS - 40) && visited.has(BLOCKS - 25), 'Every earlier block can be reached with the keyboard');
      }

      // The checks stand under their blocks, also in the middle of the chain.
      await wb.chainPill().click();
      await page.getByRole('list', { name: 'Checks per block' }).waitFor();
      await page.evaluate(() => { const el = document.querySelector('.chain-band-scroll'); el.scrollLeft = el.scrollWidth / 2; });
      const { seen } = await settled(now => now.seen[0] < 300);
      const apart = await page.evaluate(index => {
        const check = document.querySelector(`.chain-band-strip [aria-label^="Block ${index}:"]`).getBoundingClientRect();
        const tile = document.querySelector(`.chain-band-item[data-index="${index}"] .chain-band-tile`).getBoundingClientRect();
        return Math.abs(check.left - tile.left);
      }, seen[1]);
      assert.ok(apart < 2, `${at}: the check stands under its block (${apart} px apart)`);
      await shot(page, `${width}-checks`);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }

  /* ---------- the list on a phone ---------- */
  const { context, page, errors } = await open(390, 844);
  try {
    await page.getByRole('button', { name: /list/i }).first().click();
    await page.locator('.chain-timeline-row[data-index]').first().waitFor();
    const look = () => page.evaluate(() => {
      const inView = el => { const b = el.getBoundingClientRect(); return b.height > 0 && b.bottom > 1 && b.top < innerHeight - 1; };
      const rows = [...document.querySelectorAll('.chain-timeline-row[data-index]')];
      return { gap: [...document.querySelectorAll('.chain-timeline-gap')].some(inView), rows: rows.length, seen: rows.filter(inView).map(el => Number(el.dataset.index)),
        tall: document.querySelector('.chain-timeline-list').getBoundingClientRect().height };
    });
    const settled = async wanted => {
      const until = Date.now() + 5000;
      for (;;) {
        const now = await look();
        if (!now.gap && (!wanted || wanted(now))) return now;
        assert.ok(Date.now() < until, `List: an empty stretch stays in view: ${JSON.stringify(now)}`);
        await page.waitForTimeout(20);
      }
    };
    const start = await settled(now => now.seen.includes(BLOCKS));
    for (const share of [.05, .1, .3, .6, .9, .45]) {
      await page.evaluate(top => scrollTo(0, top), start.tall * share);
      const now = await settled();
      assert.ok(now.rows <= MOST_TILES, `List: ${now.rows} rows in the page`);
      assert.ok(now.seen.length >= 20, `List: rows fill the view at ${share}: ${now.seen}`);
      assert.deepEqual(now.seen, now.seen.map((_, i) => now.seen[0] - i), 'List: no block is missing in view');
      assert.ok(Math.abs(now.tall - start.tall) <= 40, `List: it keeps its height (${start.tall}, now ${now.tall})`);
    }
    // An opened row stays open while it is far out of view.
    const opened = (await look()).seen[5];
    const line = page.locator(`.chain-timeline-row[data-index="${opened}"] .chain-timeline-sum`);
    await line.click();
    await page.evaluate(() => scrollTo(0, 0));
    await settled(now => now.seen.includes(BLOCKS));
    assert.equal(await line.getAttribute('aria-expanded'), 'true');
    // The checks below the list, two in a row.
    await page.locator('.chain-timeline-health button').first().evaluate(button => button.click());
    const strip = page.getByRole('list', { name: 'Checks per block' });
    await strip.waitFor();
    const box = await strip.evaluate(el => ({ top: el.getBoundingClientRect().top + scrollY, height: el.getBoundingClientRect().height }));
    for (const share of [0, .5, .8]) {
      await page.evaluate(top => scrollTo(0, top), box.top + box.height * share);
      await settled();
      assert.ok(await strip.getByRole('listitem').count() <= 2 * MOST_TILES, 'List: only the checks around the view are in the page');
    }
    await shot(page, 'list-checks');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
  return [`A chain of ${BLOCKS} blocks keeps at most ${MOST_TILES} tiles in the page; row, checks and list show every block in place while scrolling`];
}
