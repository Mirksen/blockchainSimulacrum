import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { joinReleases } from './both-releases.mjs';

const release = (root, name, files) => {
  const folder = path.join(root, name);
  mkdirSync(path.join(folder, 'assets'), { recursive: true });
  for (const [file, text] of Object.entries(files)) writeFileSync(path.join(folder, file), text);
  return folder;
};
const place = (t) => { const root = mkdtempSync(path.join(tmpdir(), 'releases-')); t.after(() => rmSync(root, { recursive: true })); return root; };
const page = (entry) => `<script type="module" src="/assets/${entry}"></script>`;

test('both steps hold every file that a page of either release asks for', (t) => {
  const root = place(t);
  const previous = release(root, 'previous', { 'index.html': page('index-old.js'), _headers: 'old', 'gone.html': 'old', 'assets/index-old.js': 'old', 'assets/same-1.js': 'same' });
  const dist = release(root, 'dist', { 'index.html': page('index-new.js'), _headers: 'new', 'assets/index-new.js': 'new', 'assets/same-1.js': 'same' });
  const bridge = path.join(root, 'bridge');
  assert.deepEqual(joinReleases({ previous, dist, bridge }), { added: 1, kept: 1 });
  const both = ['index-new.js', 'index-old.js', 'same-1.js'];
  for (const step of [bridge, dist]) assert.deepEqual(readdirSync(path.join(step, 'assets')).sort(), both);
  // The pages and their headers change only with the second step.
  assert.equal(readFileSync(path.join(bridge, 'index.html'), 'utf8'), page('index-old.js'));
  assert.equal(readFileSync(path.join(bridge, '_headers'), 'utf8'), 'old');
  assert.ok(existsSync(path.join(bridge, 'gone.html')));
  assert.equal(readFileSync(path.join(dist, 'index.html'), 'utf8'), page('index-new.js'));
  assert.equal(readFileSync(path.join(dist, '_headers'), 'utf8'), 'new');
  assert.ok(!existsSync(path.join(dist, 'gone.html')));
});

test('without the previous release nothing changes and there is no first step', (t) => {
  const root = place(t);
  const dist = release(root, 'dist', { 'index.html': page('index-new.js'), 'assets/index-new.js': 'new' });
  const bridge = path.join(root, 'bridge');
  assert.equal(joinReleases({ previous: path.join(root, 'previous'), dist, bridge }), null);
  assert.ok(!existsSync(bridge));
  assert.deepEqual(readdirSync(path.join(dist, 'assets')), ['index-new.js']);
});
