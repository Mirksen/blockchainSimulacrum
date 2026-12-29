import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { asReturningVisitor, isolateNetwork, POOL_HOST } from '../../web/scripts/workbench.helpers.mjs';
import { isRound } from '../../server/src/bitcoinTip.js';
import { GENESIS, PROOF_ZEROS } from '../../server/src/app.js';
import { NAME_RE, proofPrefix } from '../../shared/pool-proof.mjs';

const site = 'https://proofofwork.fyi';
const name = 'Hal-Finney-12';

// A fixed read-only allowlist, separate from the page. A redirect cannot turn
// the request into a probe of a different resource.
export async function checkBoard(get = fetch) {
  async function read(path) {
    const response = await get(POOL_HOST + path, {
      method: 'GET', redirect: 'error', headers: { Origin: site }, signal: AbortSignal.timeout(12_000),
    });
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('access-control-allow-origin'), site, 'CORS');
    return response.json();
  }
  const challenge = await read('/api/challenge?name=' + name);
  assert.ok(isRound(challenge.round) && challenge.name === name && challenge.genesisHash === GENESIS.hash);
  assert.equal(challenge.prefix, proofPrefix(GENESIS.hash, challenge.round, name));
  // The host can ask for more zeros than the website mines. Then every weaker block is refused.
  assert.equal(challenge.minZeros, PROOF_ZEROS, 'zeros a block needs to count');
  const board = await read('/api/leaderboard');
  assert.ok(board.genesisHash === GENESIS.hash && Array.isArray(board.allTime) && Array.isArray(board.recent?.rows));
  // A new block may arrive between these reads.
  const { from, to } = board.recent;
  assert.ok(Number.isSafeInteger(from) && Number.isSafeInteger(to) &&
    from <= challenge.round.height && challenge.round.height <= to, 'challenge outside leaderboard window');
  const history = await read('/api/rounds?limit=1');
  assert.ok(history.genesisHash === GENESIS.hash && Array.isArray(history.rounds) &&
    history.rounds.length <= 1 && history.rounds.every(row => isRound(row.round)));
  // A profile has queries of its own. The leader's exists as long as anyone is on the board.
  const leader = board.allTime[0]?.name;
  if (leader === undefined) return;
  assert.match(leader, NAME_RE);
  const profile = await read('/api/miner?name=' + leader);
  assert.ok(profile.name === leader && Array.isArray(profile.blocks) && profile.blocks.length > 0, 'profile of the leader');
}

export async function checkPage(browser, url = site) {
  const context = await browser.newContext({ locale: 'en-US', serviceWorkers: 'block' });
  try {
    await context.route('**/*', route => {
      const req = route.request();
      return req.method() === 'GET' && new URL(req.url()).origin === new URL(url).origin
        ? route.continue() : route.abort();
    });
    await isolateNetwork(context);
    await asReturningVisitor(context);
    await context.addInitScript(() => localStorage.setItem('pow.analytics.enabled', 'false'));
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const assets = new Set();
    let failed = false;
    page.on('pageerror', () => { failed = true; });
    page.on('response', r => {
      if (new URL(r.url()).origin !== new URL(url).origin) return;
      const type = r.request().resourceType();
      if (type !== 'stylesheet' && type !== 'script') return;
      if (!r.ok()) failed = true;
      if (r.headers()['content-type']?.includes(type === 'stylesheet' ? 'text/css' : 'javascript')) assets.add(type);
    });
    assert.equal((await page.goto(url)).status(), 200);
    // Actionability only. Never activate the demo or start mining.
    await page.getByRole('button', { name: 'Start demo', exact: true }).click({ trial: true });
    assert.ok(!failed && assets.has('stylesheet') && assets.has('script'), 'startup assets or script error');
    assert.equal(await page.getByRole('button', { name: 'Auto-mine', exact: true }).getAttribute('aria-pressed'), 'false');
  } finally { await context.close(); }
}

async function run() {
  const { chromium } = createRequire(new URL('../../web/package.json', import.meta.url))('playwright');
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await checkPage(browser);
        console.log('Page ready, automatic mining off');
        await checkBoard();
        console.log('Public round, leaderboard, history, profile and CORS OK');
        return;
      } catch (error) {
        if (attempt === 2) throw error;
        console.warn('Read-only probe failed; checking once more after 30 seconds.');
        await delay(30_000);
      }
    }
  } finally { await browser.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await run();
