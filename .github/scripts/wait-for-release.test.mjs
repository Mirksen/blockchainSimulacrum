import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { waitForRelease } from './wait-for-release.mjs';

const NEW = { '/': '<script src="/assets/index-new.js">', '/assets/index-new.js': 'import("./Workbench-new.js")', '/assets/Workbench-new.js': 'new' };
let dist;
before(() => {
  dist = mkdtempSync(path.join(tmpdir(), 'release-'));
  mkdirSync(path.join(dist, 'assets'));
  writeFileSync(path.join(dist, 'index.html'), NEW['/']);
  for (const url of ['/assets/index-new.js', '/assets/Workbench-new.js']) writeFileSync(path.join(dist, url), NEW[url]);
  writeFileSync(path.join(dist, 'assets/index-new.js.map'), 'never requested');
});
after(() => rmSync(dist, { recursive: true }));

// `answer(url, n)` gets the number of earlier requests for that url.
async function against(answer, options) {
  const seen = {};
  const server = http.createServer((req, res) => {
    const n = seen[req.url] ?? 0;
    seen[req.url] = n + 1;
    const body = answer(req.url, n);
    res.writeHead(body === undefined ? 404 : 200);
    res.end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const lines = [];
  try {
    await waitForRelease({ baseURL: `http://127.0.0.1:${server.address().port}`, dist, rounds: 3, pauseMs: 5, timeoutMs: 400, log: (line) => lines.push(line), ...options });
  } finally {
    server.close();
  }
  return { seen, lines };
}

test('accepts a complete release after the required rounds', async () => {
  const { seen, lines } = await against((url) => NEW[url]);
  assert.equal(lines.length, 3);
  assert.equal(seen['/assets/Workbench-new.js'], 3);
  assert.equal(seen['/assets/index-new.js.map'], undefined);
});

test('keeps waiting while the new page is up but one of its chunks is not', async () => {
  const { lines } = await against((url, n) => (url === '/assets/Workbench-new.js' && n < 4 ? undefined : NEW[url]));
  assert.equal(lines.length, 7);
  assert.match(lines[0], /Workbench-new\.js answered 404/);
});

test('starts counting again when one server still answers with the old page', async () => {
  const { lines } = await against((url, n) => (url === '/' && n === 9 ? '<script src="/assets/index-old.js">' : NEW[url]));
  assert.equal(lines.length, 6);
  assert.match(lines[2], /\/ differs/);
});

test('accepts the start page with a script the edge added, but no changed asset', async () => {
  const beacon = '<script defer src="https://static.cloudflareinsights.com/beacon.min.js"></script>';
  const { lines } = await against((url) => (url === '/' ? NEW[url] + beacon : NEW[url]));
  assert.equal(lines.length, 3);
  await assert.rejects(against((url) => (url === '/assets/index-new.js' ? `${NEW[url]}//` : NEW[url])), /index-new\.js differs/);
});

test('fails with the missing file when the release never completes', async () => {
  await assert.rejects(against((url) => (url === '/assets/Workbench-new.js' ? undefined : NEW[url])), /completely: \/assets\/Workbench-new\.js answered 404/);
});

test('counts an unreachable site as a miss and gives up at the limit', async () => {
  await assert.rejects(waitForRelease({ baseURL: 'http://127.0.0.1:1', dist, pauseMs: 5, timeoutMs: 60, log: () => {} }), /ECONNREFUSED/);
});
