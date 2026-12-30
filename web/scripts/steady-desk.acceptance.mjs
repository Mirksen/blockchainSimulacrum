import assert from 'node:assert/strict';
import { atOnce, expect, openPage, optOut } from './workbench.helpers.mjs';

// While blocks are found one after the other, no card of the desk changes its place: a visitor who reads the
// wallets must not lose the line (web/DESIGN.md, "Screen sizes"). On a phone a block used to take the
// payments, the coinbase and the hint out of the mempool at once, and the wallets jumped by up to 487 px, twice per block.
/** Window, the narrowest in German with its longer words, and whether the figures under Details are open. @type {[width: number, height: number, details?: boolean][]} */
const DESKS = [[320, 568], [390, 844], [390, 844, true], [740, 900], [844, 390], [1024, 768], [1440, 900]];
const ROUNDS = 3;

/** Notes in every frame where the cards are and which line does not fit its place, until `rounds` receipts came and went. */
const watch = (/** @type {number} */ rounds) => new Promise(resolve => {
  const pool = document.querySelector('.wb-mempool .mempool-card');
  /** @type {Record<string, number[]>} */
  const places = {};
  const states = new Set(), cut = new Set();
  let receipts = 0, receipt = false;
  const look = () => {
    const now = !pool.querySelector('.is-coinbase');
    if (receipt && !now) receipts++;
    receipt = now;
    states.add(now ? 'receipt' : pool.querySelectorAll('.mempool-card-tx[data-txid]').length ? 'waiting' : 'empty');
    for (const line of pool.querySelectorAll('.mempool-card-list > li')) {
      if (line.scrollHeight > line.clientHeight + 1 || line.scrollWidth > line.clientWidth + 1) cut.add(line.textContent);
    }
    for (const card of document.querySelectorAll('.wb-grid > div')) {
      const top = Math.round(card.getBoundingClientRect().top + scrollY);
      const seen = places[card.className] ??= [];
      if (!seen.some(before => Math.abs(before - top) <= 1)) seen.push(top);
    }
    if (receipts < rounds) requestAnimationFrame(look);
    else resolve({ places, states: [...states].sort(), cut: [...cut] });
  };
  look();
});

/** @param {import('playwright').Browser} browser @param {string} base */
export async function verifySteadyDesk(browser, base) {
  if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) return [];
  await Promise.all(DESKS.map(async ([width, height, details]) => {
    const name = `${width} x ${height}${details ? ' with Details' : ''}`;
    const page = await openPage(browser, 'introduced', { viewport: { width, height }, locale: width === 320 ? 'de-DE' : 'en-US' });
    try {
      page.setDefaultTimeout(120_000);
      await page.goto(base);
      await page.locator('.welcome-mine').click();
      await page.locator('.chain-band-item[data-index="1"]').first().waitFor({ state: 'attached' });
      await optOut(page);
      if (details) {
        await page.locator('.chain-details-toggle').click();
        await expect(page.locator('.mempool-card-space')).toBeVisible();
      }
      await page.locator('.wallets-card-row').first().scrollIntoViewIfNeeded();
      await atOnce(async () => {
        const { places, states, cut } = await page.evaluate(watch, ROUNDS);
        assert.ok(states.includes('receipt') && states.includes('waiting'), `${name}: blocks took payments along, seen ${states}`);
        assert.ok(places['wb-mempool'] && places['wb-wallets'] && places['wb-next'], `${name}: the cards of the desk`);
        assert.deepEqual(cut, [], `${name}: every line of the mempool fits its place`);
        for (const [card, seen] of Object.entries(places)) assert.equal(seen.length, 1, `${name}: ${card} keeps its place, seen at ${JSON.stringify(seen)}`);
      }, { page, after: 1500 }); // What just opened has come to rest.
    } finally { await page.close(); }
  }));
  return [`The desk stands still while blocks are found, in ${DESKS.length} windows`];
}
