import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { eventually, expect, openPage, POOL_ROUTE, settle, TELEMETRY_ROUTE } from './workbench.helpers.mjs';
import { readFileSync } from 'node:fs';
const GENESIS = JSON.parse(readFileSync(new URL('../../shared/genesis.json', import.meta.url), 'utf8'));

export async function mockLeaderboard(page) {
  const name = 'fixture-miner-12345';
  const round = { height: 900001, hash: 'a'.repeat(64) };
  const bestHash = '000000' + 'a'.repeat(58);
  const block = { round, header: '00'.repeat(80), coinbase: '0100', branch: [], bestHash, bestZeros: 6, difficulty: 1048576, proofs: 12, foundAt: 1800000000000, inWindow: false, rank: 1 };
  const summary = { bestHash, bestZeros: 6, proofs: 9876, rounds: 250 };
  const mock = async route => {
    const request = route.request();
    assert.equal(request.method(), 'GET', 'Acceptance never writes to the pool');
    const path = new URL(request.url()).pathname;
    let body;
    if (path === '/api/leaderboard') body = { recent: null, allTime: [{ ...block, name }] };
    else if (path === '/api/miner') body = { name, rank: { window: null, allTime: 1 }, summary: { allTime: summary, window: { bestHash: null, bestZeros: null, proofs: 0, rounds: 0 } }, blocks: [block] };
    else if (path === '/api/rounds') body = { genesisHash: GENESIS.hash, rounds: [{ round, name, bestHash, bestZeros: 6, proofs: 1234, miners: 3 }] };
    else return route.abort();
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
  };
  await page.route(TELEMETRY_ROUTE, route => route.abort());
  await page.route(POOL_ROUTE, mock);
  return { name, mock };
}

export async function verifyLeaderboardGrowth(page, output, baseURL) {
  await mkdir(output, { recursive: true });
  const errors = [];
  const onError = error => errors.push(error.message);
  page.on('pageerror', onError);
  const { name, mock } = await mockLeaderboard(page);
  try {
    await page.goto(`${baseURL}/`);
    const digits = page.locator('.leaderboard-ticker-zero').first();
    await digits.waitFor();
    await eventually(async () => assert.equal(await digits.textContent(), '000000'));
    for (const theme of ['dark', 'light']) {
      await eventually(async () => {
        const [ticker, proof, status] = await digits.evaluate((node, theme) => {
          document.documentElement.dataset.theme = theme;
          const sample = document.body.appendChild(document.createElement('span'));
          const color = token => { sample.style.color = `var(${token})`; return getComputedStyle(sample).color; };
          const colors = [getComputedStyle(node).color, color('--proof-color'), color('--green')];
          sample.remove();
          return colors;
        }, theme);
        assert.equal(ticker, proof, `Ticker proof digits in ${theme}`);
        assert.notEqual(ticker, status);
      });
    }
    await page.goto(`${baseURL}/#/pool`);
    await page.getByRole('region', { name: 'Finished rounds' }).waitFor();
    await page.getByRole('region', { name: 'Finished rounds' }).getByRole('link', { name }).click();
    await page.getByRole('heading', { name, exact: true, level: 2 }).waitFor();
    await expect(page.locator('.miner-profile-stats')).toHaveText(/9,876/, { useInnerText: true });
    await page.getByRole('button', { name: 'Verify the block of round 900001' }).click();
    await page.getByText('Check failed. The hash is different, or the block is not tied to this name and round.').waitFor();
    for (const theme of ['dark', 'light']) {
      await page.evaluate(theme => document.documentElement.setAttribute('data-theme', theme), theme);
      for (const width of [320, 390, 768, 1200, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await settle(page);
        const labels = page.locator('.miner-profile-round .miner-profile-cell-label:visible');
        const columns = await eventually(async () => {
          const columns = await page.locator('.miner-profile-table thead').evaluate(head => head.offsetWidth > 1);
          assert.equal(await labels.count(), columns ? 0 : 3, `Round labels at ${width}px`);
          return columns;
        });
        if (!columns) await eventually(async () => assert.deepEqual(await labels.evaluateAll(elements =>
          elements.map(element => getComputedStyle(element, '::before').content.replaceAll('"', ''))), ['Zeros', 'Rarity', 'Blocks']));
        await eventually(async () => {
          const size = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
          assert.ok(size.scroll <= size.width, JSON.stringify({ theme, ...size }));
        });
        await page.screenshot({ path: join(output, `growth-profile-${theme}-${width}.png`), fullPage: true });
      }
    }
    await page.locator('.miner-profile').getByRole('link', { name: 'Leaderboard', exact: true }).click();
    await page.getByRole('region', { name: 'Finished rounds' }).waitFor();
    for (const theme of ['dark', 'light']) {
      await page.evaluate(theme => document.documentElement.setAttribute('data-theme', theme), theme);
      for (const width of [320, 390, 768, 1200, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await settle(page);
        await eventually(async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)));
        await page.screenshot({ path: join(output, `growth-history-${theme}-${width}.png`), fullPage: true });
      }
    }
    assert.deepEqual(errors, []);
  } finally { page.off('pageerror', onError); await page.unroute(POOL_ROUTE, mock); }
}

if (process.argv[1]?.endsWith('leaderboard-growth.acceptance.mjs')) {
  for (const [engine, type] of /** @type {[string, import('playwright').BrowserType][]} */ ([['chrome', chromium], ['webkit', webkit]])) {
    const browser = await type.launch({ headless: true, ...(engine === 'chrome' ? { channel: 'chrome' } : {}) });
    try {
      const page = await openPage(browser, 'returning', { reducedMotion: 'reduce' });
      await verifyLeaderboardGrowth(page, `/tmp/leaderboard-growth-shots/${engine}`, process.env.BASE_URL || 'http://127.0.0.1:4193');
      console.log(`${engine}: populated profiles and history pass five widths and both themes`);
    } finally { await browser.close(); }
  }
}
