import assert from 'node:assert/strict';
import { join } from 'node:path';
import { eventually, expect, openPage } from './workbench.helpers.mjs';
import { mockLeaderboard } from './leaderboard-growth.acceptance.mjs';

export async function verifyLabMotion(browser, base, output) {
  const page = await openPage(browser, 'returning', { viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'no-preference', locale: 'en-US' });
  await mockLeaderboard(page);
  const button = name => page.getByRole('button', { name, exact: true });
  const open = id => page.goto(base + '/#/chain-lab/' + id);
  const shot = name => page.screenshot({ path: join(output, 'lab-' + name + '.png') });
  try {
    await open('nodes');
    await button('Hide ticker').tap();
    await page.reload();
    await button('Show ticker').waitFor();
    await expect(page.locator('.leaderboard-ticker-track')).toHaveCount(0);
    await button('Show ticker').tap();
    await page.locator('.leaderboard-ticker-track').waitFor();

    await page.getByRole('radio', { name: 'Block 3B' }).check();
    await button('Deliver competing blocks').tap();
    await shot('prediction');
    // Read the actual animation timing in the same frame as the replay.
    const timings = () => button('Show sequence').evaluate((/** @type {HTMLElement} */ control) => {
      control.click();
      return [...document.querySelectorAll('[data-arrival]')].map(tile =>
        [tile.querySelector('.lab-block-id').textContent, tile.getAnimations()[0]?.effect.getTiming().delay ?? null]);
    });
    await eventually(async () => assert.deepEqual(await timings(), [['#3A', 0], ['#3B', 420], ['#3A', 420], ['#3B', 0]]));
    await shot('delivery');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await eventually(async () => assert.ok((await timings()).every(([, delay]) => delay === null)));
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // A view change fires popstate and then hashchange, and each moves the focus in its next
    // frame. Typing before the second one would lose the focus again.
    await page.evaluate(() => {
      window.viewChanged = new Promise(done => {
        addEventListener('hashchange', () => requestAnimationFrame(() => requestAnimationFrame(done)), { once: true });
      });
    });
    await open('merkle');
    await page.evaluate(() => window.viewChanged);
    await page.getByRole('button', { name: 'Reset example' }).waitFor();
    await page.waitForFunction(() => document.activeElement?.id === 'workbench');
    const sibling = page.getByLabel(/^Sibling at level 1 /);
    await sibling.fill('f'.repeat(64));
    const local = sibling.locator('..');
    await expect(local.getByText(/First mismatch at level 2/).filter({ visible: true })).not.toHaveCount(0);
    await expect(sibling).toBeFocused();
    await shot('mismatch');
    await local.getByRole('button').tap();
    await shot('proof');

    await open('fork');
    await page.getByLabel('Alternative hash power', { exact: true }).press('End');
    await button('Mine one block').tap();
    await button('Show sequence').waitFor();
    await shot('fork');
    await button('Show sequence').tap();
    const tile = page.locator('.fork-experiment [data-arrival]');
    await eventually(async () => {
      const box = await tile.boundingBox();
      const ticker = await page.locator('.leaderboard-ticker').boundingBox();
      assert.ok(box.y >= ticker.y + ticker.height && box.y + box.height <= 844, JSON.stringify(box));
    });
    await shot('block');
    return ['Touch replay keeps block arrivals clear of the ticker, respects reduced motion and explains a broken proof at the edit'];
  } finally { await page.close(); }
}
