import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createLeaderboard, MAX_COUNTED } from '../src/leaderboard.js';
import { createHiddenNames } from '../src/names.js';
import { fillCounted } from './harness.js';
import { fakeTip, ROUND_A, ROUND_B, TEST_GENESIS, T0 } from './helpers.js';

// Synthetic results at the boundary after proof verification. No HTTP or mining.
const name = 'maple-rig';
function block(round, digit) {
  return {
    name, round, hash: '0' + digit.repeat(63), zeros: 1,
    proof: { header: digit.repeat(160), coinbase: '01' + digit.repeat(8), branch: [digit.repeat(64)] },
  };
}

test('the board counts every round while each profile block counts just its round', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const tip = fakeTip({ current: ROUND_A, window: 1 });
  const board = createLeaderboard({ db, tip, genesisHash: TEST_GENESIS, now: () => T0 });
  const best = block(ROUND_A, '1');
  assert.equal(board.recordVerifiedBlock(block(ROUND_A, '2')), true);
  assert.equal(board.recordVerifiedBlock(best), true);
  assert.equal(board.recordVerifiedBlock(best), false);
  assert.equal(board.standings().allTime[0].proofs, 2);
  assert.equal(board.recordVerifiedBlock(block(ROUND_A, '3')), true);
  assert.equal(board.standings().allTime[0].proofs, 3);

  tip.advance(ROUND_B);
  assert.deepEqual(board.standings().recent.rows, []);
  const next = block(ROUND_B, '4');
  board.recordVerifiedBlock(next);
  const { recent, allTime } = board.standings();
  assert.equal(allTime[0].bestHash, best.hash);
  assert.deepEqual(allTime[0].branch, best.proof.branch);
  assert.equal(allTime[0].proofs, 4);
  assert.equal(recent.rows[0].bestHash, next.hash);
  assert.equal(recent.rows[0].proofs, 1);
  const profile = board.minerProfile(name);
  assert.deepEqual(profile.blocks.map(b => [b.bestHash, b.proofs, b.inWindow]), [
    [next.hash, 1, true], [best.hash, 3, false],
  ]);
  assert.deepEqual(board.finishedRounds().rounds, [
    { round: ROUND_A, name, bestHash: best.hash, bestZeros: 1, proofs: 3, miners: 1 },
  ]);
});

test('a counted block is still known after a restart and after the best block is gone', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const options = { db, tip: fakeTip({ current: ROUND_A, window: 1 }), genesisHash: TEST_GENESIS, now: () => T0 };
  const [best, other] = [block(ROUND_A, '1'), block(ROUND_A, '2')];
  const board = createLeaderboard(options);
  assert.equal(board.recordVerifiedBlock(best), true);
  assert.equal(board.recordVerifiedBlock(other), true);
  const restarted = createLeaderboard(options);
  assert.equal(restarted.recordVerifiedBlock(other), false);
  assert.equal(restarted.standings().allTime[0].proofs, 2);
  db.exec('DELETE FROM blocks'); // As the limit does with the worst row.
  assert.equal(restarted.recordVerifiedBlock(best), false);
  assert.deepEqual(restarted.standings().allTime, []);
});

test('the oldest counted blocks are forgotten first, and the best one from before this list is known too', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const board = createLeaderboard({ db, tip: fakeTip({ current: ROUND_A, window: 1 }), genesisHash: TEST_GENESIS, now: () => T0 });
  const isRemembered = ({ hash }) => db.prepare('SELECT 1 FROM counted WHERE hash = ?').get(hash) !== undefined;
  const [best, other, last] = ['1', '2', '3'].map((digit) => block(ROUND_A, digit));
  board.recordVerifiedBlock(best);
  board.recordVerifiedBlock(other);
  fillCounted(db, null, MAX_COUNTED - 2);
  assert.deepEqual([best, other].map(isRemembered), [true, true]);
  board.recordVerifiedBlock(last);
  assert.deepEqual([best, other, last].map(isRemembered), [false, true, true]);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM counted').get().n, MAX_COUNTED);
  assert.equal(board.recordVerifiedBlock(best), false);
});

test('missing rounds and hidden names have distinct results from empty lists', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const tip = fakeTip({ current: null, window: 1 });
  const board = createLeaderboard({ db, tip, genesisHash: TEST_GENESIS });
  assert.equal(board.finishedRounds(), null);
  assert.equal(board.standings().recent, null);
  assert.equal(board.minerProfile(name), null);

  tip.advance(ROUND_A);
  board.recordVerifiedBlock(block(ROUND_A, '1'));
  tip.advance(ROUND_B);
  assert.equal(board.finishedRounds().rounds.length, 1);
  assert.equal(board.standings().allTime.length, 1);
  createHiddenNames(db).hide('MapleRig', T0);
  assert.equal(board.isHidden(name), true);
  assert.equal(board.minerProfile(name), null);
  assert.deepEqual(board.standings().allTime, []);
  assert.deepEqual(board.finishedRounds().rounds, []);
});
