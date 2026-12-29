import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBoard } from './check-site.mjs';
import { GENESIS } from '../../server/src/app.js';
import { proofPrefix } from '../../shared/pool-proof.mjs';
import { POOL_HOST } from '../../web/scripts/workbench.helpers.mjs';

const round = { height: 200, hash: 'a'.repeat(64) };
const genesisHash = GENESIS.hash;
const name = 'Hal-Finney-12';
const recent = { from: 58, to: 201, rows: [] };
const responses = {
  ['/api/challenge?name=' + name]: { name, genesisHash, round, prefix: proofPrefix(genesisHash, round, name), minZeros: 1 },
  '/api/leaderboard': { genesisHash, allTime: [], recent },
  '/api/rounds?limit=1': { genesisHash, rounds: [] },
  '/api/miner?name=Leader-1': { name: 'Leader-1', blocks: [{}] },
};

function fixture(changes = {}, origin = 'https://proofofwork.fyi') {
  return async (url, options) => {
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    const path = url.slice(POOL_HOST.length);
    assert.ok(url.startsWith(POOL_HOST) && Object.hasOwn(responses, path));
    return Response.json({ ...responses[path], ...changes[path] }, { headers: { 'Access-Control-Allow-Origin': origin } });
  };
}

test('allow a new round between reads, reject broken CORS, missing rounds and malformed history', async () => {
  await checkBoard(fixture());
  await assert.rejects(checkBoard(fixture({}, '*')), /CORS/);
  await assert.rejects(checkBoard(fixture({ '/api/leaderboard': { recent: null } })));
  await assert.rejects(checkBoard(fixture({ '/api/leaderboard': { recent: { ...recent, to: 199 } } })), /outside/);
  await assert.rejects(checkBoard(fixture({ '/api/rounds?limit=1': { rounds: [{}] } })));
});

test('a server that asks for more zeros than the website mines is a failure', async () => {
  await assert.rejects(checkBoard(fixture({ ['/api/challenge?name=' + name]: { minZeros: 2 } })), /zeros a block needs/);
});

test('the profile of the leader is read, and only that of a valid name', async () => {
  const leads = leader => ({ '/api/leaderboard': { allTime: [{ name: leader }] } });
  await checkBoard(fixture(leads('Leader-1')));
  await assert.rejects(checkBoard(fixture({ ...leads('Leader-1'), '/api/miner?name=Leader-1': { blocks: [] } })), /profile/);
  await assert.rejects(checkBoard(fixture(leads('a&b=/../'))), { code: 'ERR_ASSERTION', operator: 'match' });
  const failing = async (url, options) => url.includes('/api/miner') ? Response.json({ error: 'internal error' }, { status: 500 }) : fixture(leads('Leader-1'))(url, options);
  await assert.rejects(checkBoard(failing), /api\/miner/);
});

import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { checkPage } from './check-site.mjs';

test('startup probe blocks submissions and never activates the demo', async () => {
  const { chromium } = createRequire(new URL('../../web/package.json', import.meta.url))('playwright');
  const browser = await chromium.launch({ channel: 'chrome' });
  const requests = [];
  const server = createServer((req, res) => {
    requests.push(req.method + ' ' + req.url);
    if (req.url === '/app.js') {
      res.setHeader('content-type', 'text/javascript');
      res.end(`fetch('/api/shares', { method: 'POST' }).catch(() => {
        document.querySelector('button').disabled = false;
      });`);
    } else if (req.url === '/app.css') {
      res.setHeader('content-type', 'text/css');
      res.end('button { display: block }');
    } else {
      res.setHeader('content-type', 'text/html');
      res.end(`<link rel="stylesheet" href="/app.css">
        <button disabled onclick="fetch('/clicked')">Start demo</button>
        <button aria-pressed="${req.url === '/broken'}">Auto-mine</button>
        <script src="/app.js"></script>`);
    }
  });
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + server.address().port;
    await checkPage(browser, base);
    await assert.rejects(checkPage(browser, base + '/broken'), { code: 'ERR_ASSERTION' });
    assert.ok(!requests.some(r => r.startsWith('POST') || r.includes('/clicked')));
  } finally { server.close(); await browser.close(); }
});
