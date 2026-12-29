import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { nodeOf, reasonsToUpdate } from '../check-node-security.mjs';

// The releases as nodejs.org listed them on 2026-12-29, when the server still ran 24.19.0.
const release = (version, date, security = false) => ({ version, date, security });
const releases = [
  release('v26.15.0', '2026-12-07', true),
  release('v24.24.0', '2026-12-07', true), release('v24.23.0', '2026-11-30'), release('v24.22.3', '2026-11-10', true),
  release('v24.22.2', '2026-10-27'), release('v24.22.1', '2026-10-20', true), release('v24.19.0', '2026-08-03'),
  release('v24.18.1', '2026-07-28', true),
];
const known = { releases, schedule: { v24: { end: '2028-04-30' } }, today: '2026-12-29' };

test('names each later security release of the same line and no other', () => {
  assert.deepEqual(reasonsToUpdate('24.19.0', known), [
    'Node 24.19.0 lacks the security release v24.24.0 of 2026-12-07',
    'Node 24.19.0 lacks the security release v24.22.3 of 2026-11-10',
    'Node 24.19.0 lacks the security release v24.22.1 of 2026-10-20',
  ]);
  assert.deepEqual(reasonsToUpdate('24.22.2', known).length, 2, 'the patch number counts too');
  assert.deepEqual(reasonsToUpdate('24.24.0', known), []);
});

test('an ordinary newer version is no alarm', () => {
  assert.deepEqual(reasonsToUpdate('24.24.0', { ...known, releases: [release('v24.25.0', '2027-01-10'), ...releases] }), []);
});

test('a line without support is an alarm, though no release is missing', () => {
  assert.deepEqual(reasonsToUpdate('24.24.0', { ...known, today: '2028-04-30' }), ['Node 24 gets no security releases since 2028-04-30']);
});

test('a version or line the lists do not know is an error, not a pass', () => {
  assert.throws(() => reasonsToUpdate('24.99.0', known), /not in the lists/);
  assert.throws(() => reasonsToUpdate('24.24.0', { ...known, releases: [] }), /not in the lists/);
  assert.throws(() => reasonsToUpdate('24.24.0', { ...known, schedule: {} }), /not in the lists/);
});

test('reads the version from the Dockerfile, and only a pinned one', () => {
  assert.match(nodeOf(readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8')), /^\d+\.\d+\.\d+$/);
  for (const from of ['FROM node:24-alpine', 'FROM node:24.24.0-alpine', 'FROM alpine:3.25']) assert.throws(() => nodeOf(`${from}\n`), /no full Node version/);
});
