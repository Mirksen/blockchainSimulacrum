import { verifyLabMotion } from './lab-motion.acceptance.mjs';
import { verifyPanoramaMotion } from './panorama-motion.acceptance.mjs';
import { verifyMovements } from './movements.acceptance.mjs';
import { verifyMerkleMission } from './new-missions.acceptance.mjs';
import { verifyViewportDetails } from './viewport-details.acceptance.mjs';
import { verifyTour } from './tour.acceptance.mjs';
import { verifySteadyDesk } from './steady-desk.acceptance.mjs';
import { verifyNotesPlace } from './notes-place.acceptance.mjs';
import { verifyLongChain } from './long-chain.acceptance.mjs';
import { verifyTwoTabs } from './two-tabs.acceptance.mjs';
import { verifyIntroduction } from './introduction.acceptance.mjs';
import { verifyMissionInView } from './missions-visibility.acceptance.mjs';
// Layout checks in WebKit, the engine of Safari on iPhone: the Chrome acceptance
// (scripts/acceptance.mjs) does not see engine-specific layout. Today: the blocks of the
// chain band stand apart, with the link between them, on a phone and on a desktop.
// Pool and telemetry requests are refused, so no live data changes.
import { assertSealCentered, atOnce, eventually, expect, menu, openContext, optOut, pageIn, workbench } from './workbench.helpers.mjs';
import { webkit, devices } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('..', import.meta.url));
const baseURL = process.env.BASE_URL || 'http://127.0.0.1:4182';
let server, browser;

// Mines blocks #2–#3 after the demo and returns the left/right edges of every tile in the row.
const tileEdges = async (context, band) => {
  const page = await pageIn(context);
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(baseURL);
  const wb = workbench(page);
  await page.getByRole('button', { name: 'Start demo', exact: true }).click();
  await wb.mine(2).waitFor();
  for (const next of [2, 3]) { await wb.mine(next).click(); await wb.mine(next + 1).waitFor(); }
  await assertSealCentered(wb.tile(2));
  const edges = await page.evaluate(selector => {
    const scroll = document.querySelector(`${selector} .chain-band-scroll`);
    scroll.scrollLeft = 0;
    return [...scroll.querySelectorAll('.chain-band-row:not(.chain-band-strip) .chain-band-item')].map(item => {
      const tile = item.querySelector('.chain-band-tile, .chain-band-cand').getBoundingClientRect();
      return [Math.round(tile.left), Math.round(tile.right)];
    });
  }, band);
  if (band.endsWith('.is-compact')) {
    const card = page.getByRole('region', { name: 'Block 3', exact: true });
    await card.getByRole('button', { name: 'Tamper with this block', exact: true }).click();
    const form = card.getByRole('form');
    await form.getByLabel('New amount').fill('0.1');
    await form.getByRole('button', { name: 'Change amount', exact: true }).click();
    await card.getByText('Hash mismatch', { exact: true }).waitFor();
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await eventually(async () => {
        const hashes = await card.locator('.selected-block-hash').evaluateAll(nodes => nodes.map(node => {
          const row = node.closest('dd').getBoundingClientRect();
          const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
          const range = document.createRange();
          let fits = true;
          while (walker.nextNode()) {
            range.selectNodeContents(walker.currentNode);
            fits &&= [...range.getClientRects()].every(rect => rect.left >= row.left - 0.5 && rect.right <= row.right + 0.5);
          }
          return { length: node.textContent.length, fits };
        }));
        assert.equal(hashes.length, 3, 'Current, stored and previous hashes are shown');
        assert.deepEqual(hashes, Array(3).fill({ length: 64, fits: true }), `All hash characters fit at ${width}px`);
      });
    }
  }
  assert.deepEqual(errors, []);
  await page.close();
  return edges;
};

// A first visit: the three answers of the start question stack inside the screen, and after
// "I know what a hash is" the first and the widest Basics scene (Sealed pages) fit without
// horizontal overflow.
const firstVisit = async (context, label) => {
  const page = await pageIn(context);
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(baseURL);
  await page.getByRole('dialog', { name: 'Welcome to Panorama' }).getByRole('button', { name: 'Close', exact: true }).click();
  await menu(page, 'Choose a starting point');
  const question = page.getByRole('region', { name: 'Where do you want to start?', exact: true });
  await question.waitFor();
  await optOut(page);
  const fits = async what => {
    await eventually(async () => {
      const size = await page.evaluate(() => ({ viewport: innerWidth, page: document.documentElement.scrollWidth }));
      assert.ok(size.page <= size.viewport, `${label} ${what}: horizontal overflow ${JSON.stringify(size)}`);
    });
  };
  await fits('start question');
  await eventually(async () => {
    const boxes = await question.locator('.start-choice-option').evaluateAll(options => options.map(option => {
      const box = option.getBoundingClientRect();
      return [Math.round(box.left), Math.round(box.right), Math.round(box.top), Math.round(box.bottom)];
    }));
    const width = await page.evaluate(() => innerWidth);
    assert.equal(boxes.length, 3, `${label}: three answers`);
    for (let i = 0; i < boxes.length; i++) {
      assert.ok(boxes[i][0] >= 0 && boxes[i][1] <= width, `${label}: answer ${i + 1} inside the screen: ${JSON.stringify(boxes)}`);
      if (i) assert.ok(boxes[i][2] >= boxes[i - 1][3] || boxes[i][0] >= boxes[i - 1][1], `${label}: answer ${i + 1} clear of answer ${i}: ${JSON.stringify(boxes)}`);
    }
  });
  await question.getByRole('button', { name: /^I know what a hash is/ }).click();
  await page.getByRole('heading', { level: 2, name: 'The copy problem', exact: true }).waitFor();
  await fits('Basics scene 1');
  await page.getByRole('button', { name: /^Scene 6: / }).click();
  await page.getByRole('heading', { level: 2, name: 'Sealed pages', exact: true }).waitFor();
  await fits('Basics scene 6');
  if (page.viewportSize().width < 768) {
    await page.setViewportSize({ width: 320, height: 680 });
    await page.goto(new URL('/de/lessons/fork/', baseURL).href);
    await page.locator('.prediction label').first().tap();
    await page.locator('.prediction button').tap();
    await page.getByRole('button', { name: 'Netzwerk abspielen' }).tap();
    await page.getByLabel('Tempo', { exact: true }).waitFor();
    await eventually(async () => {
      const heights = await page.locator('.net-lab select').evaluateAll((/** @type {HTMLElement[]} */ fields) => fields.map(field => field.offsetHeight));
      assert.ok(heights.length >= 5 && heights.every(height => height >= 44), `Network touch targets: ${heights}`);
    });
    await fits('network replay');
  }
  assert.deepEqual(errors, []);
  await context.close();
};

// Three things only Safari on iPhone does: it keeps a legend as wide as before the phone
// turned, it shows the focus ring after a tap, and it zooms into fields under 16 px.
const iPhone = async context => {
  const page = await pageIn(context);
  page.setDefaultTimeout(60000);
  const { width, height } = page.viewportSize();
  await page.setViewportSize({ width: 734, height: 343 });
  await page.goto(new URL('/?lang=de#/chain-lab/nodes', baseURL).href);
  await page.locator('.stage-view .stage').waitFor();
  await page.setViewportSize({ width, height });
  await page.waitForFunction(value => document.documentElement.clientWidth === value, width);
  await eventually(async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, 'Two nodes fits after the phone turns upright'));
  const large = page.locator('.stage-input').first();
  await page.goto(new URL('/?lang=de#/hash-lab', baseURL).href);
  await large.waitFor();
  await eventually(async () => assert.ok(await large.evaluate(field => parseFloat(getComputedStyle(field).fontSize)) >= 20, 'The large field of the Hash lab keeps its size'));

  await page.goto(new URL('/?lang=de', baseURL).href);
  await page.locator('.mempool-card-action button').first().tap();
  const fields = page.locator('.mempool-card :is(input:not([type=checkbox], [type=radio]), select)');
  await fields.first().waitFor();
  await eventually(async () => {
    const sizes = await fields.evaluateAll(all => all.map(field => parseFloat(getComputedStyle(field).fontSize)));
    assert.ok(sizes.length >= 4 && sizes.every(size => size >= 16), `Payment fields on touch: ${sizes}`);
  });
  await page.locator('.wallets-card-row').first().tap();
  const close = page.getByRole('dialog').getByRole('button', { name: 'Details schließen', exact: true });
  await close.waitFor();
  await page.waitForFunction(() => document.activeElement?.closest('[role=dialog], dialog'));
  await atOnce(async () => assert.equal(await page.getByRole('tooltip').count(), 0, 'Opening a wallet by tap covers nothing with a hint'), { page, after: 500 });
  await context.close();
};

// Each tile face starts one link width after the previous face ends (the 3D side is
// drawn into that link, so the visible gap is the link minus --block-depth).
const assertApart = (label, edges, minGap) => {
  assert.ok(edges.length >= 4, `${label}: ${JSON.stringify(edges)}`);
  for (let i = 1; i < edges.length; i++) {
    const gap = edges[i][0] - edges[i - 1][1];
    assert.ok(gap >= minGap, `${label}: tile ${i} starts ${gap} px after tile ${i - 1} (expected ≥ ${minGap}): ${JSON.stringify(edges)}`);
  }
};

try {
  if (!process.env.BASE_URL) {
    server = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url)), 'preview', '--host', '127.0.0.1', '--port', new URL(baseURL).port, '--strictPort'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    server.stdout.on('data', data => { log += data; });
    server.stderr.on('data', data => { log += data; });
    let ready = false;
    for (let i = 0; i < 100 && !ready; i++) {
      if (server.exitCode !== null) throw new Error(`Preview exited: ${log}`);
      try { ready = stripVTControlCharacters(log).includes(baseURL) && (await fetch(baseURL)).ok; } catch { /* Startup only. */ }
      if (!ready) await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready, `Preview did not start: ${log}`);
  }
  browser = await webkit.launch({ headless: true });
  for (const [label, options] of /** @type {[string, import('playwright').BrowserContextOptions][]} */ ([['phone', devices['iPhone 13']], ['desktop', { viewport: { width: 1512, height: 860 } }]])) {
    const context = await openContext(browser, 'introduced', { ...options, reducedMotion: 'reduce' });
    await firstVisit(context, label);
  }
  const turned = await openContext(browser, 'returning', { ...devices['iPhone 13'], reducedMotion: 'reduce' });
  await iPhone(turned);
  const phone = await openContext(browser, 'returning', { ...devices['iPhone 13'], reducedMotion: 'reduce' });
  // compact band: 16 px link
  assertApart('phone', await tileEdges(phone, '.chain-band.is-compact'), 16);
  const desktop = await openContext(browser, 'returning', { viewport: { width: 1512, height: 860 }, reducedMotion: 'reduce' });
  // full band: 32 px link
  assertApart('desktop', await tileEdges(desktop, '.chain-band:not(.is-compact)'), 32);
  // The German legend must fit its column when the seal moves beside the payment.
  const keys = await pageIn(desktop);
  await keys.goto(new URL('/?lang=de#/chain-lab/keys', baseURL).href);
  const legend = keys.locator('.signature-lab-seal legend');
  await legend.waitFor();
  await expect(keys.locator('html')).toHaveAttribute('lang', 'de');
  await keys.evaluate(() => document.fonts.ready);
  for (const width of [1024, 1080]) {
    await keys.setViewportSize({ width, height: 768 });
    await eventually(async () => assert.ok(await legend.evaluate(el => el.getBoundingClientRect().right <=
      el.closest('.signature-lab-seal').getBoundingClientRect().right + 1), `German key legend at ${width}px`));
  }
  await keys.close();
  await verifyMerkleMission(browser, baseURL, process.env.SCREENSHOT_DIR || '/tmp', false);
  const screenshots = process.env.SCREENSHOT_DIR
    ? join(process.env.SCREENSHOT_DIR, 'webkit')
    : await mkdtemp(join(tmpdir(), 'proofofwork-webkit-'));
  await mkdir(screenshots, { recursive: true });
  await verifyViewportDetails(browser, baseURL);
  await verifyPanoramaMotion(browser, baseURL);
  for (const result of await verifyMovements(browser, baseURL)) console.log(`WebKit: ${result}`);
  await verifyLabMotion(browser, baseURL, screenshots);
  for (const result of await verifySteadyDesk(browser, baseURL)) console.log(`WebKit: ${result}`);
  for (const result of await verifyNotesPlace(browser, baseURL)) console.log(`WebKit: ${result}`);
  for (const result of await verifyLongChain(browser, baseURL, screenshots)) console.log(`WebKit: ${result}`);
  for (const result of await verifyTwoTabs(browser, baseURL)) console.log(`WebKit: ${result}`);
  for (const result of await verifyMissionInView(browser, baseURL)) console.log(`WebKit: ${result}`);
  for (const result of await verifyIntroduction(browser, baseURL, screenshots)) console.log(`WebKit: ${result}`);
  for (const result of await verifyTour(browser, baseURL, screenshots)) console.log(`WebKit: ${result}`);
  console.log('WebKit layout: start question and Basics scenes fit; chain band blocks stand apart; edited block hashes fit at 390 px and 320 px');
} finally {
  await browser?.close();
  server?.kill();
}
