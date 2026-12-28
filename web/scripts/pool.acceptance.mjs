import assert from 'node:assert/strict';
import { verifyLeaderboardGrowth } from './leaderboard-growth.acceptance.mjs';
import { join } from 'node:path';
import { eventually, expect, menu, openPage, openTab, POOL_HOST, POOL_ROUTE, settle, snapshot } from './workbench.helpers.mjs';

const UNAVAILABLE = 'The leaderboard server is unavailable right now. The simulator keeps working.';
const NAME_RULE = 'Use 3–20 characters: A–Z, a–z, 0–9 or hyphens. For example, write “ue” instead of “ü”.';

// Runs against the preview only: every pool request is refused locally, so no
// leaderboard server (and no remote system) is ever contacted.
export async function verifyPool(page, output, before) {
  const requests = [];
  const errors = [];
  const onError = error => errors.push(error.message);
  const refuse = route => { requests.push(new URL(route.request().url()).pathname); return route.abort('connectionrefused'); };
  page.on('pageerror', onError);
  await page.route(POOL_ROUTE, refuse);
  try {
    const pool = page.locator('section.pool-panel');
    const status = pool.getByRole('status');
    await openTab(page, 'Leaderboard');
    await status.filter({ hasText: UNAVAILABLE }).waitFor();
    await eventually(async () => assert.equal(await status.innerText(), UNAVAILABLE));
    // The ticker may refresh meanwhile; it only ever reads the leaderboard.
    const poolRequests = () => requests.filter(path => path !== '/api/leaderboard' && path !== '/api/rounds');
    await pool.locator('.pool-panel-board').getByText(UNAVAILABLE, { exact: true }).waitFor();
    await expect(pool.getByRole('table')).toHaveCount(0);
    assert.ok(requests.includes('/api/leaderboard'));
    assert.deepEqual(poolRequests(), []);

    const name = pool.getByLabel('Name on the leaderboard', { exact: true });
    await name.fill('ab');
    await expect(pool.getByRole('button', { name: 'Start mining', exact: true })).toHaveCount(0);
    await pool.getByRole('alert').filter({ hasText: NAME_RULE }).waitFor();
    await expect(name).toHaveAttribute('aria-invalid', 'true');
    assert.deepEqual(poolRequests(), [], 'An invalid name must not reach the pool');

    await name.fill('test-miner');
    await expect(pool.getByRole('alert').filter({ hasText: NAME_RULE })).toHaveCount(0);
    const reload = page.waitForRequest(request => request.url() === POOL_HOST + '/api/leaderboard');
    await pool.getByRole('button', { name: 'Check connection' }).press('Enter');
    await reload;
    await status.filter({ hasText: UNAVAILABLE }).waitFor();
    await pool.getByRole('button', { name: 'Check connection', exact: true }).waitFor();
    // The workbench signer asks about the same valid name.
    assert.ok(poolRequests().every(path => path === '/api/challenge'), JSON.stringify(poolRequests()));

    for (const theme of ['light', 'dark']) {
      if (await page.locator('html').getAttribute('data-theme') !== theme) await menu(page, theme === 'light' ? 'Light theme' : 'Dark theme');
      await openTab(page, 'Panorama');
      await openTab(page, 'Leaderboard');
      await status.filter({ hasText: UNAVAILABLE }).waitFor();
      await expect(name, 'The valid name is remembered').toHaveValue('test-miner');
      for (const width of [320, 390, 768, 1200, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await settle(page);
        await eventually(async () => {
          const bounds = await pool.boundingBox();
          assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width, JSON.stringify({ theme, width, bounds }));
        });
        await eventually(async () => {
          const size = await page.evaluate(() => {
            const panel = document.querySelector('.pool-panel');
            return { viewport: innerWidth, pageWidth: document.documentElement.scrollWidth, panelWidth: panel.clientWidth, contentWidth: panel.scrollWidth };
          });
          assert.ok(size.pageWidth <= size.viewport && size.contentWidth <= size.panelWidth, JSON.stringify({ theme, ...size }));
        });
        await page.evaluate(() => scrollTo(0, 0));
        await page.screenshot({ path: join(output, `pool-${theme}-${width}.png`) });
      }
    }
    assert.ok(requests.every(path => path === '/api/leaderboard' || path === '/api/challenge' || path === '/api/rounds'), JSON.stringify(requests));
    await openTab(page, 'Panorama');
    await pool.waitFor({ state: 'hidden' });
    await eventually(async () => assert.deepEqual(await snapshot(page), before, 'The pool leaves the simulator chain and wallets untouched'));
    assert.deepEqual(errors, []);
  } finally {
    page.off('pageerror', onError);
    await page.unroute(POOL_ROUTE, refuse);
  }
  const growthPage = await openPage(page.context().browser(), 'returning', { reducedMotion: 'reduce' });
  try { await verifyLeaderboardGrowth(growthPage, output, new URL(page.url()).origin); }
  finally { await growthPage.close(); }
  return ['Leaderboard: unreachable server shows the unavailable status and table state without page errors',
    'Leaderboard: invalid name blocked inline; leaving keeps the simulator unchanged',
    'Leaderboard: five widths in both themes'];
}
