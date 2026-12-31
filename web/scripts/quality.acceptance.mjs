import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { verifyLessons } from './lessons.acceptance.mjs';
import { verifyPaymentJourney } from './payment-journey.acceptance.mjs';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { stripVTControlCharacters } from 'node:util';
import { fileURLToPath } from 'node:url';
import { atOnce, eventually, expect, gone, menu, openContext, pageIn } from './workbench.helpers.mjs';

const require = createRequire(import.meta.url);
const base = process.env.BASE_URL || 'http://127.0.0.1:4187';
const root = fileURLToPath(new URL('..', import.meta.url));
let server, browser;
try {
  if (!process.env.BASE_URL) {
    server = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url)), 'preview', '--host', '127.0.0.1', '--port', '4187', '--strictPort'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    server.stdout.on('data', data => { log += data; });
    server.stderr.on('data', data => { log += data; });
    let ready = false;
    for (let i = 0; i < 100; i++) {
      if (server.exitCode !== null) throw new Error(`Preview exited: ${log}`);
      try { if (stripVTControlCharacters(log).includes(base) && (await fetch(base)).ok) { ready = true; break; } } catch { /* Startup only. */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready, `Preview did not start: ${log}`);
  }
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const auditPage = async page => (await page.evaluate(async () => (await globalThis.axe.run(document, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }
  })).violations.map(v => ({ id: v.id, targets: v.nodes.map(node => node.target) }))));
  await verifyLessons(browser, base, auditPage);
  await verifyPaymentJourney(browser, base, auditPage);
  // A first visit: Panorama welcome, Choose a starting point, then the first Basics scene after
  // "I know what a hash is" (the live site is never answered with "Bitcoin is new to me").
  for (const [width, height] of [[360, 860], [1512, 860]]) {
    const context = await openContext(browser, 'introduced', { viewport: { width, height }, reducedMotion: 'reduce' });
    const page = await pageIn(context);
    await page.addInitScript({ path: require.resolve('axe-core/axe.min.js') });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${base}/`);
    const welcome = page.getByRole('dialog', { name: 'Welcome to Panorama' });
    await welcome.getByRole('heading', { name: 'Who will mine the next block?' }).waitFor();
    await welcome.locator('.block-assembly').waitFor();
    await eventually(async () => assert.ok(await welcome.locator('.pan-welcome').evaluate(el => el.scrollWidth <= el.clientWidth), `Welcome fits at ${width}px`));
    for (const theme of ['dark', 'light']) {
      await page.evaluate(theme => document.documentElement.setAttribute('data-theme', theme), theme);
      await eventually(async () => assert.deepEqual(await auditPage(page), [], `Welcome ${theme} ${width}px`));
    }
    await welcome.getByRole('button', { name: 'Close', exact: true }).click();
    await menu(page, 'Choose a starting point');
    const question = page.getByRole('region', { name: 'Where do you want to start?', exact: true });
    const notice = page.getByRole('region', { name: 'This site counts usage', exact: true });
    await question.waitFor();
    await expect(page.getByRole('main')).toHaveAttribute('aria-label', 'Start');
    await page.getByRole('link', { name: 'Skip to content', exact: true }).focus();
    await page.keyboard.press('Enter');
    await eventually(async () => assert.equal(await page.evaluate(() => document.activeElement.id), 'workbench'));
    for (const [label, ready] of /** @type {const} */ ([['Start question', question],
      ['Basics scene 1', page.locator('[data-coach-target="basics.copy-photo"].is-active')]])) {
      if (label !== 'Start question') {
        if (width > 600 && await notice.count()) await notice.getByRole('button', { name: 'Opt out', exact: true }).click();
        await question.getByRole('button', { name: /^I know what a hash is/ }).click();
      }
      await ready.waitFor();
      for (const theme of ['dark', 'light']) {
        await page.evaluate(theme => document.documentElement.setAttribute('data-theme', theme), theme);
        await eventually(async () => assert.deepEqual(await auditPage(page), [], `${label} ${theme} ${width}px`));
        await eventually(async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label}: horizontal overflow`));
      }
    }
    await expect(page).toHaveURL(/#\/basics$/);
    if (width <= 600 && await notice.count()) {
      await eventually(async () => {
        const main = await page.getByRole('main').boundingBox();
        const card = await notice.boundingBox();
        assert.ok(card.y + card.height <= main.y, 'The mobile notice sits above the first Basics controls and hint');
      });
      await eventually(async () => {
        const optOut = await notice.getByRole('button', { name: 'Opt out', exact: true }).boundingBox();
        const ok = await notice.getByRole('button', { name: 'OK', exact: true }).boundingBox();
        assert.equal(optOut.y, ok.y, 'Both choices are available in the same row');
        assert.equal(optOut.width, ok.width, 'Both choices have the same width');
        assert.ok(optOut.height === ok.height && ok.height >= 44, 'Both choices have the same touch target height');
      });
      await expect(notice.getByRole('link', { name: 'Privacy policy', exact: true })).toHaveAttribute('href', '/privacy.html#dark');
      await page.getByRole('button', { name: 'Send photo to Bob', exact: true }).click();
      await expect(page.getByText('Bob got a copy. Alice still has hers.', { exact: true })).toBeVisible();
      await atOnce(async () => assert.ok(await notice.isVisible(), 'Basics works while the notice awaits an answer'));
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
  for (const [width, height] of [[360, 860], [1512, 860], [390, 320]]) {
    // The checks below expect the workbench, and the usage notice beside it.
    const context = await openContext(browser, 'undecided', { viewport: { width, height }, reducedMotion: 'reduce' });
    const page = await pageIn(context);
    // Browser instrumentation runs before navigation, including on production's
    // script-src 'self' pages. Keep the application's CSP enforced.
    await page.addInitScript({ path: require.resolve('axe-core/axe.min.js') });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const verifyNoticeFocus = async () => {
      if (!await page.getByRole('region', { name: 'This site counts usage', exact: true }).count()) return;
      await page.getByRole('button', { name: 'Reset text experiment', exact: true }).focus();
      for (const key of [null, 'Tab', 'Shift+Tab']) {
        if (key) await page.keyboard.press(key);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await eventually(async () => assert.equal(await page.evaluate(() => {
          const a = document.activeElement.getBoundingClientRect(), b = document.querySelector('.usage-consent').getBoundingClientRect();
          return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        }), false, 'Usage notice must not cover the focused lab action'));
      }
      // The mobile notice scrolls with the page. Bring its choices back into
      // view after tabbing through the lab, then check the whole row fits.
      if (width <= 600) await page.getByRole('button', { name: 'Opt out', exact: true }).scrollIntoViewIfNeeded();
      for (const name of ['Opt out', 'OK']) {
        await eventually(async () => assert.ok(await page.getByRole('button', { name, exact: true }).evaluate(button => {
          const a = button.getBoundingClientRect(), b = button.closest('.usage-consent').getBoundingClientRect();
          return a.top >= b.top && a.bottom <= b.bottom && a.top >= 0 && a.bottom <= innerHeight;
        }), `${name} must stay visible on the notice`));
      }
    };
    const audit = async label => {
      await eventually(async () => assert.deepEqual(await auditPage(page), [], `${label} ${width}px`));
      await eventually(async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label}: horizontal overflow`));
    };
    if (height === 320) {
      await page.goto(`${base}/#/hash-lab`);
      await page.getByRole('button', { name: 'Reset text experiment', exact: true }).waitFor();
      await verifyNoticeFocus();
      assert.deepEqual(errors, []);
      await context.close();
      continue;
    }
    for (const route of ['', '#/hash-lab', '#/chain-lab']) {
      await page.goto(`${base}/${route}`);
      await page.getByRole('main').waitFor();
      if (route === '#/chain-lab' && width === 360) await page.getByRole('combobox', { name: 'Chain lab experiment' }).waitFor();
      else if (route) await page.getByRole('navigation', { name: /^(Hash|Chain) lab experiment$/ }).waitFor();
      const view = await page.getByRole('main').getAttribute('aria-label');
      await page.getByRole('link', { name: 'Skip to content', exact: true }).focus();
      await page.keyboard.press('Enter');
      await eventually(async () => assert.equal(await page.evaluate(() => document.activeElement.id), 'workbench'));
      await atOnce(async () => assert.equal(await page.getByRole('main').getAttribute('aria-label'), view));
      if (route === '#/hash-lab') await verifyNoticeFocus();
      for (const theme of ['dark', 'light']) {
        await page.evaluate(theme => document.documentElement.setAttribute('data-theme', theme), theme);
        await audit(`${route || 'workbench'} ${theme}`);
      }
      if (!route) {
        const notice = page.locator('.app-shell > .usage-consent');
        if (await notice.count()) await eventually(async () => assert.ok(await notice.evaluate(el => el.getBoundingClientRect().bottom <= document.querySelector('.wb-shell').getBoundingClientRect().top),
          'The notice must not cover simulator controls, even before a visitor answers it'));
        const newTransaction = page.getByRole('button', { name: 'New transaction', exact: true });
        await newTransaction.click();
        await page.getByRole('button', { name: 'Cancel', exact: true }).focus();
        await page.keyboard.press('Enter');
        await expect(newTransaction).toBeFocused();
        const miner = page.getByRole('button', { name: 'Hal: hashpower, attempts and name', exact: true });
        await miner.click();
        const drawer = page.getByRole('complementary', { name: 'Hal', exact: true });
        const close = drawer.getByRole('button', { name: 'Close miner details' });
        await close.waitFor();
        await drawer.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
        await eventually(async () => assert.equal((await drawer.boundingBox()).x, 0));
        await expect(close).toBeFocused();
        await eventually(async () => assert.ok(await close.evaluate(el => getComputedStyle(el, '::before').boxShadow !== 'none')));
        if (width >= 1280) {
          await eventually(async () => assert.ok(await page.locator('.wallets-card-nm').evaluateAll(names =>
            names.length > 0 && names.every(el => el.scrollWidth <= el.clientWidth)), 'Wallet names fit beside the miner drawer'));
          await eventually(async () => assert.ok((await miner.boundingBox()).x >= (await drawer.boundingBox()).width));
          await page.getByRole('button', { name: 'Dorian: hashpower, attempts and name' }).click();
          await page.getByRole('complementary', { name: 'Dorian', exact: true }).waitFor();
          await expect(drawer).toHaveCount(0);
          await miner.click();
          await close.waitFor();
        }
        await close.press('Escape');
        await gone(drawer);
        await expect(miner).toBeFocused();
        if (width >= 1024) {
          const face = page.locator('.chain-band-tile-face').first();
          await page.keyboard.press('Tab');
          await face.focus();
          const explanation = page.getByRole('group', { name: 'Full hash of block 0', exact: true });
          await expect(explanation).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(explanation).not.toBeVisible();
          await expect(face).toBeFocused();
        }
      }
    }
    await page.goto(`${base}/`);
    await page.getByRole('button', { name: width < 768 ? 'Menu' : 'More', exact: true }).click();
    await page.locator('.top-bar-menu').getByRole('button', { name: 'Restart chain', exact: true }).hover();
    await page.getByRole('tooltip').waitFor();
    await page.locator('.top-bar-menu').getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('dialog', { name: 'Settings', exact: true }).waitFor();
    for (const theme of ['dark', 'light']) {
      await page.evaluate(theme => document.documentElement.setAttribute('data-theme', theme), theme);
      await audit(`Settings ${theme}`);
    }
    const shortcut = page.getByRole('checkbox', { name: 'Enable M to mine or re-mine a block', exact: true });
    await shortcut.uncheck();
    await page.keyboard.press('Escape');
    await eventually(async () => assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), width < 768 ? 'Menu' : 'More'));
    await page.reload();
    await eventually(async () => assert.equal(await page.evaluate(() => localStorage.getItem('proofofwork-mining-shortcut')), '0'));
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log('Quality: WCAG A/AA axe checks in both themes, 360px/desktop, start question and first Basics scene, skip link, dialog focus return and shortcut preference passed');
} finally { await browser?.close(); server?.kill(); }
