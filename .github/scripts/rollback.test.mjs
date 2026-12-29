import assert from 'node:assert/strict';
import { test } from 'node:test';
import { choose, MESSAGE, waitForCommit } from './rollback.mjs';

const [A, B, C, D] = ['a', 'b', 'c', 'd'].map((letter) => letter.repeat(40));
// The shape of `wrangler versions list --json`; the first step of each release has no tag.
const version = (number, tag) => ({ id: `version-${number}`, number, annotations: { 'workers/triggered_by': 'version_upload', ...(tag ? { 'workers/tag': tag } : {}) } });
let day = 0;
const deployment = (message, number = 0) => ({ created_on: `2026-12-${String(day += 1).padStart(2, '0')}T10:00:00Z`, versions: [{ version_id: `version-${number}`, percentage: 100 }], annotations: { 'workers/triggered_by': 'deployment', ...(message ? { 'workers/message': message } : {}) } });
const VERSIONS = [version(1, A), version(2), version(3, B), version(4), version(5, C)];

test('goes to the release before the live one, never to the first step of a release', () => {
  assert.equal(choose({ versions: VERSIONS, deployments: [deployment()], live: C }).commit, B);
  // The release of D stopped after its first step: the pages are still those of C.
  assert.equal(choose({ versions: [...VERSIONS, version(6)], deployments: [], live: C }).commit, B);
});

test('called again it goes further back, not to the broken release', () => {
  const deployments = [deployment(), deployment(`${MESSAGE} ${C}`)];
  assert.equal(choose({ versions: VERSIONS, deployments, live: B }).commit, A);
  // The next merge brought the fault of C along: D goes back past C.
  assert.equal(choose({ versions: [...VERSIONS, version(7, D)], deployments: [...deployments, deployment()], live: D }).commit, B);
});

test('a release that was published twice does not go back to itself', () => {
  assert.equal(choose({ versions: [...VERSIONS, version(6, C)], deployments: [], live: C }).commit, B);
});

test('goes to a named release, also forward', () => {
  assert.equal(choose({ versions: VERSIONS, deployments: [], live: C, wanted: A }).id, 'version-1');
  assert.equal(choose({ versions: VERSIONS, deployments: [], live: A, wanted: C }).id, 'version-5');
});

test('a site too broken to name its commit is what it is for', () => {
  const ask = (deployments) => choose({ versions: VERSIONS, deployments, live: null });
  assert.deepEqual(ask([deployment('', 3), deployment('', 5)]), { id: 'version-3', number: 3, commit: B, from: C });
  // B was put back by hand and is broken as well; the list may come in any order.
  assert.equal(ask([deployment('', 3), deployment('', 5)].reverse()).commit, B);
  assert.equal(ask([deployment('', 5), deployment(`${MESSAGE} ${C}`, 3)]).commit, A);
  // It stopped after the first step of a release, which has no tag: its pages are those of C.
  assert.equal(choose({ versions: [...VERSIONS, version(6)], deployments: [deployment('', 6)], live: null }).commit, B);
});

test('stops instead of guessing', () => {
  const ask = (options) => () => choose({ versions: VERSIONS, deployments: [], live: C, ...options });
  assert.throws(ask({ wanted: 'HEAD' }), /not a full commit hash/);
  assert.throws(ask({ wanted: C }), /already serves/);
  assert.throws(ask({ wanted: D }), new RegExp(`no release of ${D}.*${C}, ${B}, ${A}`));
  assert.throws(ask({ versions: [version(1)], live: null }), /unknown.*name the commit.*Known: none/);
  assert.throws(ask({ live: D }), /not among the last releases/);
  assert.throws(ask({ live: A }), /no earlier release/);
});

test('waits until every answer is the release, several rounds in a row', async () => {
  const wait = (answers, options) => { let at = 0; return waitForCommit({ commit: A, read: async () => answers[Math.min(at++, answers.length - 1)], pauseMs: 0, log: () => {}, ...options }).then(() => at); };
  // One old answer in the third round starts the count again.
  assert.equal(await wait([...Array(8).fill(A), B, A, A, A, A]), 12 + 5 * 4);
  await assert.rejects(wait([A, A, A, B, B], { tries: 3 }), /does not serve a{40} everywhere/);
});
