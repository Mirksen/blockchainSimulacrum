import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isGeneratedName } from '../../shared/miner-names.mjs';
import { atOnce, eventually, expect, gone, headerHash, openPage, openTab, workbench } from './workbench.helpers.mjs';

const GENESIS = JSON.parse(readFileSync(new URL('../../shared/genesis.json', import.meta.url), 'utf8'));
const ROUND = { height: 900001, hash: `0000${'ab'.repeat(30)}` };
const NAME = 'test-signer';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type' };
const prefix = name => `proofofwork.fyi|${GENESIS.hash}|${ROUND.height}:${ROUND.hash}|${name}|`;
const sha256 = text => createHash('sha256').update(text).digest('hex');

// A synthetic pool in the page's network: no leaderboard server is ever contacted. It keeps
// what the real one keeps, so the board in the browser shows what the browser sent.
function syntheticPool() {
  const blocks = [];
  const row = () => {
    const best = [...blocks].sort((a, b) => (headerHash(a.header) < headerHash(b.header) ? -1 : 1))[0];
    const bestHash = headerHash(best.header);
    return { name: NAME, round: ROUND, header: best.header, coinbase: best.coinbase, branch: best.branch, bestHash,
      bestZeros: /^0*/.exec(bestHash)[0].length, difficulty: 16, proofs: blocks.length, foundAt: 0 };
  };
  const route = async request => {
    if (request.request().method() === 'OPTIONS') return request.fulfill({ status: 204, headers: CORS });
    const url = new URL(request.request().url());
    const json = body => request.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/api/challenge') {
      const name = url.searchParams.get('name');
      return json({ name, round: ROUND, windowStart: ROUND.height - 143, prefix: prefix(name), minZeros: 1, genesisHash: GENESIS.hash });
    }
    if (url.pathname === '/api/shares') {
      blocks.push(JSON.parse(request.request().postData()));
      return json({ accepted: true });
    }
    const rows = blocks.length ? [row()] : [];
    return json({ genesisHash: GENESIS.hash, recent: { from: ROUND.height - 143, to: ROUND.height, rows }, allTime: rows });
  };
  return { blocks, route };
}

// The name signs every block this browser mines, whichever miner wins the race.
export async function verifyMinerName(browser, baseURL, output) {
  const pool = syntheticPool();
  const page = await openPage(browser, 'returning', { viewport: { width: 1280, height: 830 }, pool: pool.route, telemetry: route => route.abort('blockedbyclient') });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(baseURL);
    const input = page.locator('#miner-name-input');
    const label = page.locator('label.miner-name-label');
    const status = page.locator('#miner-name-status');
    await input.waitFor();
    await eventually(async () => {
      const generated = await input.inputValue();
      assert.ok(isGeneratedName(generated), generated);
      assert.equal(await page.getByLabel('Enter your name', { exact: true }).inputValue(), generated, 'The strip invites a name while the generated one is shown');
    });
    await status.filter({ hasText: 'Your miner name and verified work appear on the public leaderboard.' }).waitFor();
    await expect(page.locator('.miner-name.is-generated'), 'The field glows until the name is chosen').toHaveCount(1);
    await page.getByTestId('leaderboard-ticker').filter({ hasText: 'No blocks yet.' }).waitFor();
    await page.screenshot({ path: join(output, 'miner-name-generated.png') });
    await input.fill(NAME);
    await status.filter({ hasText: 'Every block you mine now carries this name' }).waitFor();
    await atOnce(async () => assert.equal(await label.innerText(), 'Enter your name', 'The invitation holds while the field is being edited'));
    await input.blur();
    await page.locator('.miner-name.is-chosen').waitFor();
    await eventually(async () => assert.equal(await label.innerText(), 'Your name', 'A chosen name steps back to "Your name"'));
    await expect(page.getByLabel('Your name', { exact: true })).toHaveValue(NAME);
    await eventually(async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false));
    await page.screenshot({ path: join(output, 'miner-name-signed.png') });

    // Start demo mines #1 only; each Mining click sends one more block.
    await page.getByRole('button', { name: 'Start demo', exact: true }).click();
    await status.filter({ hasText: 'Block #1 is on the leaderboard' }).waitFor({ timeout: 30000 });
    // The first block puts the name on an empty board at rank 1: a record to celebrate.
    const celebration = page.locator('.record-celebration');
    await celebration.filter({ hasText: 'Rank #1 of all time!' }).waitFor();
    await expect(celebration).toHaveText(new RegExp(NAME), { useInnerText: true });
    await expect(page.getByRole('status').filter({ hasText: 'mined your block #1' }), 'The miner works for the visitor').toHaveCount(1);
    await page.getByTestId('leaderboard-ticker').locator('.leaderboard-ticker-row.is-own').first().waitFor();
    await page.screenshot({ path: join(output, 'record-celebration.png') });
    // On a phone the card is one row under the ticker and leaves the new block in view.
    // The focus keeps the card open while the window changes.
    await celebration.getByRole('button', { name: 'Close' }).focus();
    await page.setViewportSize({ width: 390, height: 664 });
    await page.evaluate(() => scrollTo(0, 0));
    await eventually(async () => {
      const { card, ticker, blocks } = await page.evaluate(() => {
        const box = selector => [...document.querySelectorAll(selector)].map(element => element.getBoundingClientRect().toJSON());
        return { card: box('.record-celebration-card')[0], ticker: box('.leaderboard-ticker')[0], blocks: box('.chain-band-item .block-assembly') };
      });
      assert.ok(Math.abs(card.top - ticker.bottom) < 1, `The record row hangs under the ticker: ${card.top}, ${ticker.bottom}`);
      assert.ok(blocks.length > 0 && blocks.every(block => block.top >= card.bottom), `No block lies under the record row: ${card.bottom}`);
    });
    await page.screenshot({ path: join(output, 'record-celebration-phone.png') });
    await page.setViewportSize({ width: 1280, height: 830 });
    await celebration.getByRole('button', { name: 'Close' }).click();
    await gone(celebration);
    await workbench(page).mine(2).click();
    await status.filter({ hasText: 'Block #2 is on the leaderboard' }).waitFor({ timeout: 30000 });
    await workbench(page).mine(3).click();
    await status.filter({ hasText: 'Block #3 is on the leaderboard' }).waitFor({ timeout: 30000 });
    assert.equal(pool.blocks.length, 3, 'Every mined block reached the leaderboard');
    const commitment = sha256(prefix(NAME));
    for (const block of pool.blocks) {
      assert.deepEqual([block.name, block.round], [NAME, ROUND]);
      assert.ok(block.coinbase.endsWith(`${'00'.repeat(8)}226a20${commitment}${'00'.repeat(4)}`), 'The coinbase commits to name and round');
      assert.ok(block.coinbase.includes(Buffer.from(NAME).toString('hex')), 'The coinbase carries the name');
    }
    await page.getByTestId('leaderboard-ticker').filter({ hasText: NAME }).waitFor();
    await status.filter({ hasText: 'rank #1' }).waitFor();
    await page.screenshot({ path: join(output, 'miner-name-on-board.png') });

    await page.reload();
    await expect(input, 'The name survives a reload').toHaveValue(NAME);
    await eventually(async () => assert.equal(await label.innerText(), 'Your name', 'A chosen name stays chosen after a reload'));
    await openTab(page, 'Leaderboard');
    const board = page.locator('section.pool-panel');
    await board.getByRole('button', { name: `Verify the proof of ${NAME}` }).first().click();
    await expect(board.getByText(`recorded for ${NAME} in round ${ROUND.height}.`, { exact: false }).filter({ visible: true })).not.toHaveCount(0);
    await page.screenshot({ path: join(output, 'miner-name-verified.png') });
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
  return ['Miner name: "Enter your name" invites until a name is chosen, then "Your name"; every mined block is signed, sent and listed; the first one is celebrated as rank #1; the board verifies it in the browser'];
}
