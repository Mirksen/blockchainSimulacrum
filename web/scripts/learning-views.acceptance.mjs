// Exercise the real deep links at the same sizes as the workbench, including
// the independent classroom exercise and the miner detail nested in the board.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { eventually, expect, menu, openPage, progressBefore } from './workbench.helpers.mjs';
import { CHAIN_EXPERIMENTS, MISSIONS } from '../src/lib/missions.js';
import { lessonHash } from '../src/lib/learningLinks.js';

// A returning learner should never have to hunt down the next instruction.
async function checkCurrent(page, index) {
  const rail = page.locator('.mission-rail-full:visible');
  await rail.waitFor();
  await expect(rail.locator('.mission-rail-mission')).toHaveCount(MISSIONS.length);
  const active = rail.locator('.mission-rail-mission').nth(index);
  await active.locator('.mission-rail-show').waitFor();
  await eventually(async () => assert.ok(await active.locator('.mission-rail-show').evaluate(button => {
    const { top, bottom } = button.getBoundingClientRect();
    const pane = button.closest('.mission-rail-scroll').getBoundingClientRect();
    return top >= pane.top && bottom <= Math.min(innerHeight, pane.bottom);
  }), 'The next instruction is in view'), { timeout: 3000 });
}

const views = [
  ['start', '.start-choice .block-assembly'],
  ...MISSIONS.filter(m => m.view === 'basics').map((m, i) => [lessonHash('basics', m.id).slice(2), `.basics-step[aria-current][aria-label^="Scene ${i + 1}:"]`]),
  ['basics/bridge', '.basics-words'], ['page-challenge', '.page-challenge'],
  ['hash-lab', '.hash-lab'],
  ...CHAIN_EXPERIMENTS.map(id => [lessonHash('chain-lab', id).slice(2), id === 'repair' ? '.stage-model .block-assembly' : '.chain-lab']),
  ['pool', '.pool-panel'], ['pool/Example', '.miner-profile']
];

const server = process.env.BASE_URL ? null : await preview({ preview: { host: '127.0.0.1', port: 4196 } });
const base = process.env.BASE_URL || server.resolvedUrls.local[0].replace(/\/$/, '');
const output = process.env.SCREENSHOTS;
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const [width, height] of [[1512, 860], [390, 844], [1366, 657], [2560, 1310]]) {
    const page = await openPage(browser, 'first', { viewport: { width, height }, reducedMotion: width === 390 ? 'reduce' : 'no-preference' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const check = async (label, theme) => {
      await page.evaluate(() => document.fonts.ready);
      await eventually(async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${label} overflows at ${width}`));
      assert.deepEqual(errors, [], label);
      if (output) {
        await page.evaluate(() => scrollTo(0, 0));
        await page.screenshot({ path: `${output}/${label.replace('/', '-')}-${theme}-${width}.png`, animations: 'disabled' });
      }
    };
    await page.goto(`${base}/#/start`);
    await page.locator('.start-choice').waitFor();
    for (const theme of ['dark', 'light']) {
      if (theme === 'light') await menu(page, 'Light theme');
      for (const [path, selector] of views) {
        await page.goto(`${base}/#/${path}`);
        await page.waitForFunction(path => location.hash === '#/' + path, path);
        await page.locator(selector).first().waitFor();
        await page.getByRole('link', { name: 'Skip to content' }).press('Enter');
        await eventually(async () => assert.equal(await page.evaluate(() => document.activeElement.id), 'workbench'));
        await check(path, theme);
      }
      const rail = width < 1024 ? '.mission-rail-bar' : '.mission-rail-access';
      await page.locator(rail).press('Enter');
      await page.locator('.mission-rail-full:visible').waitFor();
      await page.locator('.miner-profile').waitFor();
      await checkCurrent(page, 0);
      await check('missions', theme);
      await page.getByRole('button', { name: 'Go to Basics', exact: true }).click();
      await page.locator('.basics').waitFor();
      if (width >= 1024) {
        const photo = page.getByRole('button', { name: 'Send photo to Bob' });
        await eventually(async () => assert.ok(await photo.evaluate(button => button.getBoundingClientRect().bottom <= innerHeight), `First action clipped at ${width}`));
      }
      await page.getByRole('button', { name: /Hide missions|Collapse mission rail/ }).click();
    }
    if (width === 390 || width === 1366) {
      for (const [index, mission] of MISSIONS.entries()) {
        await page.evaluate(progress => {
          localStorage.setItem('proofofwork-start', 'new');
          localStorage.setItem('proofofwork-rail-collapsed', '0');
          localStorage.setItem('proofofwork-missions', JSON.stringify(progress));
        }, progressBefore(mission.id));
        await page.reload();
        if (width < 1024) await page.locator('.mission-rail-bar').press('Enter');
        await checkCurrent(page, index);
        assert.deepEqual(errors, [], mission.id);
      }
    }
    await page.close();
  }
} finally {
  await browser.close();
  await server?.close();
}
