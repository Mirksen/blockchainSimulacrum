import assert from 'node:assert/strict';
import { mockLeaderboard } from './leaderboard-growth.acceptance.mjs';
import { verifyViewportDetails } from './viewport-details.acceptance.mjs';
import { eventually, expect, openPage } from './workbench.helpers.mjs';

// A fitting page can still hide a letter, an icon or a focus indicator inside a control.
export async function verifyDesign(browser, baseURL) {
  await verifyViewportDetails(browser, baseURL);
  const page = await openPage(browser, 'first', { viewport: { width: 320, height: 700 }, reducedMotion: 'reduce', locale: 'de' });
  try {
    await page.addInitScript(() => {
      localStorage.setItem('proofofwork-panorama-intro', 'hide');
      localStorage.setItem('proofofwork-pool-name', 'Ada-42');
    });
    const go = path => page.goto(`${baseURL}/?lang=de#/${path}`);
    await go('');
    const title = page.locator('.pan-name');
    await expect(title).toHaveAttribute('aria-label', /Ada-42.*Miner-Namen ändern/);
    await eventually(async () => assert.ok(await title.evaluate(button => button.scrollWidth <= button.clientWidth &&
      button.querySelector('span').scrollWidth <= button.querySelector('span').clientWidth), 'Short owner and pencil fit'));
    await expect(page.locator('.chain-view-switch span'), 'List has a visible label').toBeVisible();
    const mine = page.locator('.next-block-action .btn-primary');
    const auto = page.locator('.next-block-action .repeat-toggle');
    if (await auto.getAttribute('aria-pressed') !== 'true') await auto.click();
    for (const theme of ['dark', 'light']) {
      await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
      await page.keyboard.press('Tab');
      await mine.focus();
      for (const half of [mine, auto]) {
        await eventually(async () => assert.ok(await half.evaluate(button => {
          const style = getComputedStyle(button);
          return button.matches(':focus-visible') && style.outlineStyle === 'solid' && parseFloat(style.outlineWidth) >= 2 &&
            style.outlineColor === style.color && style.outlineColor !== style.backgroundColor;
        }), `Each filled half has its own contrasting keyboard focus in ${theme}`));
        await page.keyboard.press('Tab');
      }
    }
    const back = page.locator('.next-block-lane-end button').filter({ hasText: 'Dorian' });
    await back.click();
    await page.setViewportSize({ width: 1512, height: 860 });
    await eventually(async () => assert.ok(await back.evaluate(button => button.querySelector('svg') && button.scrollWidth <= button.clientWidth),
      'The check mark fits alongside the German backing label'));
    await page.setViewportSize({ width: 320, height: 700 });
    await page.locator('.wb-network').click();
    const transport = page.locator('.net-desk .net-controls');
    await eventually(async () => assert.ok(await transport.evaluate(row => new Set([...row.querySelectorAll('button')].map(b => b.offsetTop)).size === 1 &&
      row.scrollWidth <= row.clientWidth), 'Playback controls stay together'));
    await page.keyboard.press('Escape');
    await go('chain-lab/fork');
    await page.locator('input[value=rewrite]').check();
    await page.locator('.fork-picture-root').waitFor();
    await eventually(async () => assert.ok(await page.locator('.fork-picture-branch.is-shared .fork-picture-label').evaluate(label =>
      label.scrollWidth <= label.clientWidth && label.scrollHeight <= label.clientHeight), 'Shared start fits before the fork'));
    await go('basics/sealed-pages');
    await eventually(async () => assert.ok(await page.locator('.basics-sealed-controls .stage-label').evaluate((/** @type {HTMLElement} */ label) =>
      label.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(label).lineHeight))), 'Raten stays on one line'));

    const { name } = await mockLeaderboard(page);
    for (const path of ['pool', `pool/${name}`]) {
      await go(path);
      const hash = page.locator('.pool-panel-record-facts code, .miner-profile-facts code');
      await expect(hash).toHaveText(/^[0-9a-f]{64}$/);
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 700 });
        await eventually(async () => {
          const lines = await hash.evaluate(code => {
            const range = document.createRange();
            const text = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
            const rows = new Map();
            while (text.nextNode()) {
              for (let i = 0; i < /** @type {Text} */ (text.currentNode).length; i++) {
                range.setStart(text.currentNode, i);
                range.setEnd(text.currentNode, i + 1);
                const y = Math.round(range.getBoundingClientRect().top);
                rows.set(y, (rows.get(y) ?? 0) + 1);
              }
            }
            return [...rows.values()];
          });
          assert.deepEqual(lines, width === 320 ? [16, 16, 16, 16] : [32, 32], `${path} at ${width}px`);
        });
      }
    }
    return [
      'Narrow German controls, keyboard focus in both themes and whole record hash rows',
      'Phone layouts keep the block, welcome choices, menu, next action and static ticker entries in view',
    ];
  } finally { await page.close(); }
}
