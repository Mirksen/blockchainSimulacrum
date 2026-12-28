import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { commitIn, compareOnGitHub, decide, publishedCommit } from './release-order.mjs';

const OLD = 'a'.repeat(40);
const NEW = 'b'.repeat(40);
const HASH = '0'.repeat(64);
const PAGE = '<script type="module" src="/assets/index-abc.js"></script>';
const site = (files) => async (url) => {
  const body = files[new URL(url).pathname];
  return body === undefined ? { status: 404, body: Buffer.from('') } : { status: 200, body: Buffer.from(body) };
};
const published = (files, options) => publishedCommit('https://example.org', { fetchFile: site(files), pauseMs: 0, ...options });
const github = (...answers) => async () => {
  const next = answers.shift();
  if (next instanceof Error) throw next;
  return { status: next.status, ok: next.status === 200, json: async () => next.body };
};
const relation = (status) => ({ status: 200, body: { status } });

test('reads the commit from the start script, not from other hashes in it', async () => {
  assert.equal(await published({ '/': PAGE, '/assets/index-abc.js': `a="${HASH}",r=\`${NEW}\`` }), NEW);
  assert.equal(commitIn(`"${OLD}" '${OLD}'`), OLD);
  assert.equal(commitIn(`"${OLD}" "${NEW}"`), null);
});

test('a site without a commit is unknown, after several tries', async () => {
  assert.equal(await published({ '/': PAGE, '/assets/index-abc.js': HASH }), null);
  assert.equal(await published({}), null);
  let asked = 0;
  const late = async (url) => ((asked += 1) < 3 ? { status: 'ECONNRESET' } : site({ '/': PAGE, '/assets/index-abc.js': `"${NEW}"` })(url));
  assert.equal(await published({}, { fetchFile: late }), NEW);
});

test('an older commit is not published over a newer one', async () => {
  const { publish, message } = await decide({ commit: OLD, published: NEW, compare: async () => 'ahead' });
  assert.equal(publish, false);
  assert.match(message, /Not published: the site already serves b{40}.*revert the merge/);
});

test('the same, a newer and a foreign commit are published', async () => {
  for (const status of ['identical', 'behind', 'diverged', 'unknown']) {
    assert.equal((await decide({ commit: NEW, published: OLD, compare: async () => status })).publish, true, status);
  }
  assert.equal((await decide({ commit: NEW, published: null, compare: () => assert.fail('nothing to compare') })).publish, true);
  await assert.rejects(decide({ commit: NEW, published: OLD, compare: async () => undefined }), /unexpected comparison/);
});

test('asks GitHub again after a failure, and stops the release without an answer', async () => {
  const ask = (fetchImpl) => compareOnGitHub('owner/repo', OLD, NEW, { fetchImpl, pauseMs: 0 });
  assert.equal(await ask(github({ status: 502 }, new Error('reset'), relation('ahead'))), 'ahead');
  assert.equal(await ask(github({ status: 404 })), 'unknown');
  await assert.rejects(ask(github({ status: 403 }, { status: 403 }, { status: 403 })), /cannot tell .*GitHub answered 403.*Start this job again/);
});

test('without its three arguments the script fails and gives no go-ahead', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'order-'));
  const output = path.join(dir, 'output');
  const script = fileURLToPath(new URL('./release-order.mjs', import.meta.url));
  const code = await new Promise((resolve) => execFile(process.execPath, [script, 'https://example.org', 'HEAD'], { env: { ...process.env, GITHUB_OUTPUT: output } }, (error) => resolve(error?.code ?? 0)));
  assert.equal(code, 1);
  assert.throws(() => readFileSync(output), /ENOENT/);
  rmSync(dir, { recursive: true });
});
