import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { proofPrefix, proofScore } from '../../shared/pool-proof.mjs';
import {
  createApp,
  sha256hex,
  leadingHexZeros,
  GENESIS,
  PROOF_ZEROS,
  MIN_SHARE_ZEROS,
  MAX_SHARE_ZEROS,
  LEADERBOARD_SIZE,
  MAX_BLOCKS,
  MAX_DATABASE_BYTES,
} from '../src/app.js';
import { createHiddenNames, foldName } from '../src/names.js';
import {
  T0,
  TEST_GENESIS,
  ROUND_A,
  ROUND_B,
  ROUND_C,
  fakeTip,
  startServer,
  getChallenge,
  postShare,
  getLeaderboard,
  blockAt,
  coinbaseFor,
  mine,
  miss,
  prove,
  rawGet,
} from './helpers.js';

const countProofs = (srv) => srv.db.prepare('SELECT COUNT(*) AS n FROM blocks').get().n;

async function withApp(options, fn) {
  const server = http.createServer(createApp({ db: new DatabaseSync(':memory:'), now: () => T0, ...options }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    return await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

describe('proofPrefix and proofScore', () => {
  test('the prefix names the genesis hash, the round and the miner', () => {
    assert.equal(
      proofPrefix(TEST_GENESIS, ROUND_A, 'sample-miner'),
      `proofofwork.fyi|${TEST_GENESIS}|900001:${ROUND_A.hash}|sample-miner|`,
    );
  });

  test('the proof score is 2^252 / (hash + 1) with two decimals', () => {
    assert.equal(proofScore(`0${'f'.repeat(63)}`), 1, 'the easiest one-zero hash scores 1');
    assert.equal(proofScore(`00${'f'.repeat(62)}`), 16, 'the easiest two-zero hash scores 16');
    assert.equal(proofScore(`1${'0'.repeat(63)}`), 0.99);
    assert.equal(proofScore('f'.repeat(64)), 0.06);
    assert.equal(proofScore(`8${'0'.repeat(63)}`), 0.12, 'truncated, not rounded');
    assert.ok(Math.abs(proofScore('0'.repeat(64)) / 2 ** 252 - 1) < 1e-12, 'the zero hash scores 2^252');
    assert.ok(proofScore(`00${'1'.repeat(62)}`) > proofScore(`00${'2'.repeat(62)}`), 'smaller hash, higher difficulty');
  });
});

describe('createApp options', () => {
  test('shareZeros defaults to PROOF_ZEROS (1) and genesisHash to the shipped genesis block', async () => {
    assert.equal(PROOF_ZEROS, 1);
    assert.equal(MIN_SHARE_ZEROS, 1);
    assert.equal(MAX_SHARE_ZEROS, 8);
    await withApp({ tip: fakeTip() }, async (base) => {
      const res = await fetch(`${base}/api/challenge?name=default-miner`);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.minZeros, 1);
      assert.equal(body.genesisHash, GENESIS.hash);
      assert.equal(body.prefix, proofPrefix(GENESIS.hash, ROUND_A, 'default-miner'));
      const lb = await (await fetch(`${base}/api/leaderboard`)).json();
      assert.equal(lb.genesisHash, GENESIS.hash);
    });
  });

  test('shareZeros is limited to 1..8', () => {
    const db = new DatabaseSync(':memory:');
    for (const bad of [0, 9, 2.5, '4', -1]) {
      assert.throws(() => createApp({ db, tip: fakeTip(), shareZeros: bad }), /shareZeros/, String(bad));
    }
    for (const ok of [1, 8]) assert.doesNotThrow(() => createApp({ db: new DatabaseSync(':memory:'), tip: fakeTip(), shareZeros: ok }));
  });

  test('db and a tip are required; genesisHash must be 64 lowercase hex characters', () => {
    const db = new DatabaseSync(':memory:');
    assert.throws(() => createApp({ tip: fakeTip() }), /db is required/);
    assert.throws(() => createApp({ db }), /tip is required/);
    assert.throws(() => createApp({ db, tip: { round: () => ROUND_A } }), /tip is required/);
    for (const bad of ['abc', 'A1'.repeat(32), 42, '']) {
      assert.throws(() => createApp({ db, tip: fakeTip(), genesisHash: bad }), /genesisHash/, String(bad));
    }
  });
});

describe('challenge endpoint', () => {
  let srv;
  before(async () => {
    srv = await startServer();
  });
  after(() => srv.close());

  test('answers the round, the prefix and the target without storing anything', async () => {
    const { status, body } = await getChallenge(srv, 'sample-miner');
    assert.equal(status, 200);
    assert.deepEqual(body, {
      name: 'sample-miner',
      round: ROUND_A,
      windowStart: ROUND_A.height - 1,
      prefix: `proofofwork.fyi|${TEST_GENESIS}|${ROUND_A.height}:${ROUND_A.hash}|sample-miner|`,
      minZeros: 1,
      genesisHash: TEST_GENESIS,
    });
    assert.equal(countProofs(srv), 0, 'challenges must not be stored');
  });

  test('rejects bad names with 400 invalid name', async () => {
    for (const name of ['ab', 'bad name', 'x'.repeat(21), 'semi;colon', 'émile', '', undefined]) {
      const { status, body } = await getChallenge(srv, name);
      assert.equal(status, 400, `name ${JSON.stringify(name)}`);
      assert.deepEqual(body, { error: 'invalid name', code: 'invalid-name' });
    }
  });

  test('answers 503 round unavailable while the tip is unknown', async () => {
    srv.tip.state.current = null;
    try {
      const { status, body } = await getChallenge(srv, 'early-miner');
      assert.equal(status, 503);
      assert.deepEqual(body, { error: 'round unavailable' });
      const lb = await getLeaderboard(srv);
      assert.equal(lb.status, 200);
      assert.deepEqual(lb.body, { genesisHash: TEST_GENESIS, recent: null, allTime: [] });
    } finally {
      srv.tip.state.current = ROUND_A;
    }
  });

  test('follows the tip to the next round', async () => {
    srv.tip.advance(ROUND_B);
    const { body } = await getChallenge(srv, 'sample-miner');
    assert.deepEqual(body.round, ROUND_B);
    assert.equal(body.prefix, proofPrefix(TEST_GENESIS, ROUND_B, 'sample-miner'));
  });

  test('other methods get 405', async () => {
    const res = await fetch(`${srv.base}/api/challenge?name=sample-miner`, { method: 'POST' });
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('allow'), 'GET, OPTIONS');
  });
});

describe('share verification', () => {
  let srv;
  before(async () => {
    // Current round B, previous round A: both accepted.
    srv = await startServer({ tip: fakeTip({ current: ROUND_B, previous: ROUND_A }) });
  });
  after(() => srv.close());

  test('an accepted proof answers its hash, zeros, difficulty and round and is stored once', async () => {
    const proof = mine(srv.prefix('honest-miner'), { min: 1 });
    const res = await postShare(srv, { name: 'honest-miner', round: ROUND_B, ...proof.block });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      accepted: true,
      hash: proof.hash,
      zeros: proof.zeros,
      difficulty: proofScore(proof.hash),
      round: ROUND_B,
    });
    assert.ok(proof.block.coinbase.includes(sha256hex(`proofofwork.fyi|${TEST_GENESIS}|${ROUND_B.height}:${ROUND_B.hash}|honest-miner|`)));
    const rows = srv.db.prepare("SELECT * FROM blocks WHERE name = 'honest-miner'").all().map((row) => ({ ...row }));
    assert.deepEqual(rows, [{
      genesis_hash: TEST_GENESIS,
      name: 'honest-miner',
      round_height: ROUND_B.height,
      round_hash: ROUND_B.hash,
      header: proof.block.header,
      coinbase: proof.block.coinbase,
      branch: '[]',
      hash: proof.hash,
      zeros: proof.zeros,
      proofs: 1,
      created_at: T0,
    }]);
  });

  test('an older block inside the window is still accepted', async () => {
    const { res } = await prove(srv, 'slow-miner', ROUND_A);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.round, ROUND_A);
  });

  test('the same proof again is 409 duplicate proof and stored once', async () => {
    const { block, res } = await prove(srv, 'dup-miner');
    assert.equal(res.status, 200);
    const again = await postShare(srv, { name: 'dup-miner', round: ROUND_B, ...block });
    assert.equal(again.status, 409);
    assert.deepEqual(again.body, { error: 'duplicate proof' });
    assert.equal(srv.db.prepare("SELECT COUNT(*) AS n FROM blocks WHERE name = 'dup-miner'").get().n, 1);
  });

  // A visitor whose answer got lost sends the same block again, whichever block it was.
  test('no counted block counts a second time, neither the best of its round nor any other', async () => {
    const name = 'again-miner';
    const first = mine(srv.prefix(name));
    const second = mine(srv.prefix(name), { start: first.nonce + 1 });
    const third = mine(srv.prefix(name), { start: second.nonce + 1 });
    const statuses = async () => {
      const answers = [];
      for (const { block } of [first, second, third]) answers.push((await postShare(srv, { name, round: ROUND_B, ...block })).status);
      return answers;
    };
    assert.deepEqual(await statuses(), [200, 200, 200]);
    assert.deepEqual(await statuses(), [409, 409, 409]);
    assert.equal(srv.db.prepare('SELECT proofs FROM blocks WHERE name = ?').get(name).proofs, 3);
  });

  test('a block that misses the target is 422 hash misses target; client hash and zeros are ignored', async () => {
    const before = countProofs(srv);
    const bad = miss(srv.prefix('forger-01'), 1);
    const res = await postShare(srv, { name: 'forger-01', round: ROUND_B, ...bad.block, hash: '0'.repeat(64), zeros: 64 });
    assert.equal(res.status, 422);
    assert.deepEqual(res.body, { error: 'hash misses target' });
    assert.equal(countProofs(srv), before);
  });

  test('a block with transactions proves its coinbase through the merkle branch', async () => {
    const proof = mine(srv.prefix('branch-miner'), { min: 1, branch: ['ab'.repeat(32), 'cd'.repeat(32)] });
    assert.equal((await postShare(srv, { name: 'branch-miner', round: ROUND_B, ...proof.block })).status, 200);
    const { body } = await getLeaderboard(srv);
    assert.deepEqual(body.allTime.find((row) => row.name === 'branch-miner').branch, proof.block.branch);
  });

  test('a block is bound to its coinbase, and the coinbase to transaction 0', async () => {
    const before = countProofs(srv);
    const proof = mine(srv.prefix('tied-miner'), { min: 1 });
    const send = (block) => postShare(srv, { name: 'tied-miner', round: ROUND_B, ...block });
    const forged = 'block names another miner or round';
    // The same work with another coinbase, or a branch the header's root does not contain.
    const swapped = await send({ ...proof.block, coinbase: coinbaseFor(srv.prefix('tied-miner')).replace('0151', '0152') });
    assert.deepEqual([swapped.status, swapped.body.error], [422, forged]);
    const branched = await send({ ...proof.block, branch: ['ab'.repeat(32)] });
    assert.deepEqual([branched.status, branched.body.error], [422, forged]);
    // A valid commitment outside a coinbase: its input spends a real outpoint.
    const spending = proof.block.coinbase.replace(`01${'00'.repeat(32)}ffffffff`, `01${'11'.repeat(32)}00000000`);
    const found = blockAt(spending, 0);
    assert.deepEqual([(await send(found.block)).status], [422]);
    assert.equal(countProofs(srv), before);
  });

  test('a proof is bound to its name and its round', async () => {
    const before = countProofs(srv);
    const proof = mine(srv.prefix('bound-miner', ROUND_B), { min: 1 });
    const otherName = await postShare(srv, { name: 'other-miner', round: ROUND_B, ...proof.block });
    assert.equal(otherName.status, 422);
    const otherRound = await postShare(srv, { name: 'bound-miner', round: ROUND_A, ...proof.block });
    assert.equal(otherRound.status, 422);
    assert.equal(countProofs(srv), before);
    assert.equal((await postShare(srv, { name: 'bound-miner', round: ROUND_B, ...proof.block })).status, 200);
  });

  test('an unknown block or one outside the window is 410 round over', async () => {
    const before = countProofs(srv);
    const unknown = { height: ROUND_B.height, hash: `${'0'.repeat(20)}${'d'.repeat(44)}` };
    for (const round of [ROUND_C, unknown, { height: 1, hash: ROUND_A.hash }]) {
      const proof = mine(srv.prefix('late-miner', round), { min: 1 });
      const res = await postShare(srv, { name: 'late-miner', round, ...proof.block });
      assert.equal(res.status, 410, JSON.stringify(round));
      assert.deepEqual(res.body, { error: 'round over' });
    }
    assert.equal(countProofs(srv), before);
  });

  test('malformed share bodies are rejected with 400', async () => {
    const ok = { name: 'malformed', round: ROUND_B, ...mine(srv.prefix('malformed'), { min: 1 }).block };
    const cases = [
      ['not json', 'invalid JSON'],
      ['[]', 'invalid body'],
      ['null', 'invalid body'],
      ['"text"', 'invalid body'],
      [{}, 'invalid name'],
      [{ ...ok, name: 'no' }, 'invalid name'],
      [{ ...ok, name: 'bad name' }, 'invalid name'],
      [{ ...ok, name: 42 }, 'invalid name'],
      [{ name: 'malformed' }, 'invalid round'],
      [{ ...ok, round: [ROUND_B.height, ROUND_B.hash] }, 'invalid round'],
      [{ ...ok, round: 'round-b' }, 'invalid round'],
      [{ ...ok, round: { hash: ROUND_B.hash } }, 'invalid round'],
      [{ ...ok, round: { height: -1, hash: ROUND_B.hash } }, 'invalid round'],
      [{ ...ok, round: { height: 1.5, hash: ROUND_B.hash } }, 'invalid round'],
      [{ ...ok, round: { height: '900002', hash: ROUND_B.hash } }, 'invalid round'],
      [{ ...ok, round: { height: ROUND_B.height, hash: ROUND_B.hash.toUpperCase() } }, 'invalid round'],
      [{ ...ok, round: { height: ROUND_B.height, hash: ROUND_B.hash.slice(1) } }, 'invalid round'],
      [{ ...ok, header: undefined }, 'invalid header'],
      [{ ...ok, header: ok.header.slice(2) }, 'invalid header'],
      [{ ...ok, header: ok.header.toUpperCase() }, 'invalid header'],
      [{ ...ok, coinbase: undefined }, 'invalid coinbase'],
      [{ ...ok, coinbase: ok.coinbase.slice(1) }, 'invalid coinbase'],
      [{ ...ok, coinbase: `${ok.coinbase}zz` }, 'invalid coinbase'],
      [{ ...ok, coinbase: '00'.repeat(257) }, 'invalid coinbase'],
      [{ ...ok, branch: undefined }, 'invalid branch'],
      [{ ...ok, branch: ['ab'] }, 'invalid branch'],
      [{ ...ok, branch: Array(13).fill('ab'.repeat(32)) }, 'invalid branch'],
    ];
    const before = countProofs(srv);
    for (const [payload, error] of cases) {
      const res = await postShare(srv, payload);
      assert.equal(res.status, 400, JSON.stringify(payload));
      // A refused name also carries its code; other errors only their text.
      assert.deepEqual(res.body, error === 'invalid name' ? { error, code: 'invalid-name' } : { error }, JSON.stringify(payload));
    }
    assert.equal(countProofs(srv), before);
  });

  test('body larger than 2 KB is rejected with 413', async () => {
    const payload = JSON.stringify({ name: 'big-body', round: ROUND_B, pad: 'x'.repeat(3000) });
    const res = await postShare(srv, payload);
    assert.equal(res.status, 413);
    assert.deepEqual(res.body, { error: 'body too large' });
  });

  test('other methods get 405', async () => {
    const res = await fetch(`${srv.base}/api/shares`);
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('allow'), 'POST, OPTIONS');
  });
});

describe('target enforcement above one zero', () => {
  let srv;
  before(async () => {
    srv = await startServer({ shareZeros: 2 });
  });
  after(() => srv.close());

  test('a proof with fewer leading zeros than minZeros is 422; enough zeros is 200', async () => {
    const { body: ch } = await getChallenge(srv, 'near-miss');
    assert.equal(ch.minZeros, 2);
    const short = mine(ch.prefix, { exact: 1 });
    const res = await postShare(srv, { name: 'near-miss', round: ch.round, ...short.block });
    assert.equal(res.status, 422);
    assert.equal(countProofs(srv), 0);

    const enough = mine(ch.prefix, { min: 2 });
    const ok = await postShare(srv, { name: 'near-miss', round: ch.round, ...enough.block });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.zeros, enough.zeros);
    assert.ok(ok.body.difficulty >= 16);
  });
});

describe('leaderboard', () => {
  let srv;
  const at = async (t, fn) => {
    srv.clock.t = t;
    return fn();
  };
  const summary = (rows) => rows.map((r) => [r.name, r.round.height, r.bestZeros, r.proofs]);
  before(async () => {
    srv = await startServer();
  });
  after(() => srv.close());

  test('starts empty', async () => {
    const { status, body } = await getLeaderboard(srv);
    assert.equal(status, 200);
    assert.deepEqual(body, { genesisHash: TEST_GENESIS, recent: { from: ROUND_A.height - 1, to: ROUND_A.height, rows: [] }, allTime: [] });
  });

  let big;
  let small;
  let deep;
  test('ranks the best hash per name: more zeros first, among equal zeros the smaller hash', async () => {
    // equal-big comes first in time, equal-small later with a smaller hash at the same zeros.
    big = mine(srv.prefix('equal-big'), { exact: 1 });
    small = mine(srv.prefix('equal-small'), { exact: 1, accept: ({ hash }) => proofScore(hash) > proofScore(big.hash) });
    deep = mine(srv.prefix('deep-miner'), { exact: 2 });
    const worseDeep = mine(srv.prefix('deep-miner'), { exact: 1 });
    const worseBig = mine(srv.prefix('equal-big'), { exact: 1, accept: ({ hash }) => hash > big.hash });
    const post = (name, proof) => postShare(srv, { name, round: ROUND_A, ...proof.block });
    for (const [t, name, proof] of [
      [T0 + 1000, 'equal-big', big],
      [T0 + 2000, 'equal-small', small],
      [T0 + 3000, 'deep-miner', deep],
      [T0 + 4000, 'deep-miner', worseDeep],
      [T0 + 5000, 'equal-big', worseBig],
    ]) {
      assert.equal((await at(t, () => post(name, proof))).status, 200, name);
    }

    const { body } = await getLeaderboard(srv);
    assert.deepEqual(body.recent.rows, body.allTime, 'one round so far: both lists agree');
    assert.deepEqual(summary(body.recent.rows), [
      ['deep-miner', ROUND_A.height, 2, 2],
      ['equal-small', ROUND_A.height, 1, 1],
      ['equal-big', ROUND_A.height, 1, 2],
    ]);
    assert.deepEqual(body.recent.rows[0], {
      name: 'deep-miner',
      round: ROUND_A,
      ...deep.block,
      bestHash: deep.hash,
      bestZeros: 2,
      difficulty: proofScore(deep.hash),
      proofs: 2,
      foundAt: T0 + 3000,
    });
    assert.equal(body.recent.rows[2].bestHash, big.hash, 'the best of two proofs, not the latest');
    assert.equal(body.recent.rows[2].foundAt, T0 + 1000);
    const [d0, d1, d2] = body.recent.rows.map((r) => r.difficulty);
    assert.ok(d0 > d1 && d1 > d2, 'difficulty descends with the ranking');
  });

  test('the recent list holds the window; all-time spans every round', async () => {
    // Window of two blocks: A and B both count as recent.
    srv.tip.advance(ROUND_B);
    let { body } = await getLeaderboard(srv);
    assert.deepEqual([body.recent.from, body.recent.to], [ROUND_A.height, ROUND_B.height]);
    assert.deepEqual(body.recent.rows, body.allTime);

    const fresh = await at(T0 + 7000, () => prove(srv, 'round-b-miner', ROUND_B, { exact: 2 }));
    assert.equal(fresh.res.status, 200);
    const lateA = await at(T0 + 8000, () => prove(srv, 'late-a-miner', ROUND_A, { exact: 3 }));
    assert.equal(lateA.res.status, 200);
    ({ body } = await getLeaderboard(srv));
    assert.equal(body.recent.rows[0].name, 'late-a-miner');
    assert.deepEqual(body.recent.rows.find((r) => r.name === 'round-b-miner').round, ROUND_B);

    // One block on, A leaves the window: its proofs leave the recent list and earn nothing new.
    srv.tip.advance(ROUND_C);
    const tooLate = await prove(srv, 'equal-big', ROUND_A, { start: 1000 });
    assert.equal(tooLate.res.status, 410);
    const stillB = await prove(srv, 'equal-big', ROUND_B);
    assert.equal(stillB.res.status, 200);
    ({ body } = await getLeaderboard(srv));
    assert.deepEqual([body.recent.from, body.recent.to], [ROUND_B.height, ROUND_C.height]);
    assert.deepEqual(body.recent.rows.map((r) => r.name).sort(), ['equal-big', 'round-b-miner']);
    for (const row of body.recent.rows) assert.ok(row.round.height >= ROUND_B.height);

    const allTime = body.allTime.map((r) => r.bestHash);
    assert.deepEqual(allTime, [...allTime].sort(), 'all-time is ordered by hash');
    assert.deepEqual(
      body.allTime.map((r) => r.name).sort(),
      ['deep-miner', 'equal-big', 'equal-small', 'late-a-miner', 'round-b-miner'],
    );
    const bigRow = body.allTime.find((r) => r.name === 'equal-big');
    assert.deepEqual([bigRow.bestHash, bigRow.round, bigRow.proofs], [big.hash, ROUND_A, 3]);
  });

  test('proofs for another genesis never count', async () => {
    const other = await startServer({ db: srv.db, genesisHash: 'b2'.repeat(32), tip: srv.tip });
    try {
      const { body } = await getLeaderboard(other);
      assert.deepEqual([body.recent.rows, body.allTime], [[], []]);
      assert.equal((await prove(other, 'next-genesis', ROUND_C)).res.status, 200);
      assert.deepEqual((await getLeaderboard(other)).body.allTime.map((r) => r.name), ['next-genesis']);
      assert.ok(!(await getLeaderboard(srv)).body.allTime.some((r) => r.name === 'next-genesis'));
    } finally {
      await other.close();
    }
  });

  test('a hidden name leaves the round list and the all-time list', async () => {
    const hidden = createHiddenNames(srv.db);
    let { body } = await getLeaderboard(srv);
    const before = body.allTime.map((r) => r.name);
    hidden.hide('Equal-Smal', T0); // folds to the same name as equal-small
    srv.tip.state.window = 3;
    try {
      ({ body } = await getLeaderboard(srv));
      assert.ok(!body.recent.rows.some((r) => r.name === 'equal-small'));
      assert.deepEqual(body.allTime.map((r) => r.name), before.filter((name) => name !== 'equal-small'));
    } finally {
      hidden.unhide('equal-small');
      srv.tip.state.window = 2;
    }
  });
});

describe('the limit on stored blocks', () => {
  const stored = (srv) => srv.db.prepare('SELECT name FROM blocks ORDER BY name').all().map((row) => row.name);
  const tip = () => fakeTip({ current: ROUND_A });
  const prove2 = async (srv, name, round, exact) => assert.equal((await prove(srv, name, round, { exact })).res.status, 200, name);

  test('the limits stay well inside the 64 MiB data filesystem', () => {
    assert.equal(MAX_BLOCKS, 20_000);
    // Measured on the host on 2026-12-29: 50 MiB for the database and its write-ahead log (4 MiB).
    // Blocks that only add to a count can still add 2 MiB to `counted`; under 8 MiB an alert fires.
    assert.ok(MAX_DATABASE_BYTES <= (50 - 4 - 2 - 8) * 2 ** 20);
  });

  test('drops the worst block of the window while finished rounds hold their half', async () => {
    const srv = await startServer({ tip: tip(), maxBlocks: 4 });
    try {
      await prove2(srv, 'old-leader', ROUND_A, 3);
      await prove2(srv, 'old-weak', ROUND_A, 1);
      srv.tip.advance(ROUND_B);
      srv.tip.advance(ROUND_C); // A has left the two-block window.
      await prove2(srv, 'new-good', ROUND_C, 2);
      await prove2(srv, 'new-mid', ROUND_C, 2);
      assert.equal(stored(srv).length, 4, 'exactly at the limit nothing goes');
      await prove2(srv, 'new-weak', ROUND_C, 1);
      assert.deepEqual(stored(srv), ['new-good', 'new-mid', 'old-leader', 'old-weak']);
    } finally {
      await srv.close();
    }
  });

  test('drops the worst finished block once finished rounds exceed their half', async () => {
    const srv = await startServer({ tip: tip(), maxBlocks: 4 });
    try {
      await prove2(srv, 'old-leader', ROUND_A, 3);
      await prove2(srv, 'old-mid', ROUND_A, 2);
      await prove2(srv, 'old-weak', ROUND_A, 1);
      srv.tip.advance(ROUND_B);
      srv.tip.advance(ROUND_C);
      await prove2(srv, 'new-one', ROUND_C, 1);
      await prove2(srv, 'new-two', ROUND_C, 1);
      assert.deepEqual(stored(srv), ['new-one', 'new-two', 'old-leader', 'old-mid']);
    } finally {
      await srv.close();
    }
  });

  test('a flood under rotating names reaches neither the all-time leader nor the best of the window', async () => {
    const srv = await startServer({ tip: tip(), maxBlocks: 6 });
    try {
      await prove2(srv, 'old-leader', ROUND_A, 3);
      srv.tip.advance(ROUND_B);
      srv.tip.advance(ROUND_C);
      await prove2(srv, 'new-leader', ROUND_C, 2);
      for (let i = 0; i < 30; i += 1) await prove2(srv, `flood-${i}`, ROUND_C, 1);
      assert.equal(stored(srv).length, 6);
      const { body } = await getLeaderboard(srv);
      assert.equal(body.allTime[0].name, 'old-leader');
      assert.equal(body.recent.rows[0].name, 'new-leader');
    } finally {
      await srv.close();
    }
  });

  test('a failed eviction leaves no extra row and the same submission can be retried', async () => {
    const srv = await startServer({ maxBlocks: 1 });
    try {
      await prove2(srv, 'first-miner', ROUND_A, 1);
      const before = await getLeaderboard(srv);
      srv.db.exec(`CREATE TEMP TRIGGER fail_trim BEFORE DELETE ON blocks
        BEGIN SELECT RAISE(ABORT, 'eviction failed'); END`);
      const { res, block } = await prove(srv, 'next-miner', ROUND_A, { exact: 2 });
      assert.equal(res.status, 500);
      assert.deepEqual(stored(srv), ['first-miner']);
      assert.deepEqual(await getLeaderboard(srv), before);
      srv.db.exec('DROP TRIGGER fail_trim');
      assert.equal((await postShare(srv, { name: 'next-miner', round: ROUND_A, ...block })).status, 200);
      assert.deepEqual(stored(srv), ['next-miner']);
    } finally {
      await srv.close();
      srv.db.close();
    }
  });

  test('a dropped block is answered like any other', async () => {
    const srv = await startServer({ tip: tip(), maxBlocks: 1 });
    try {
      await prove2(srv, 'only-one', ROUND_A, 2);
      await prove2(srv, 'too-weak', ROUND_A, 1);
      assert.deepEqual(stored(srv), ['only-one']);
    } finally {
      await srv.close();
    }
  });
});

describe('leaderboard limits and ties', () => {
  let srv;
  const insert = (name, round, nonce, hash, createdAt) => srv.db
    .prepare('INSERT INTO blocks (genesis_hash, name, round_height, round_hash, header, coinbase, branch, hash, zeros, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(TEST_GENESIS, name, round.height, round.hash, '00'.repeat(80), String(nonce), '[]', hash, leadingHexZeros(hash), createdAt);
  before(async () => {
    srv = await startServer();
  });
  after(() => srv.close());

  test('an equal hash is ranked by the earlier proof', async () => {
    const hash = `000${'7'.repeat(61)}`;
    insert('tie-late', ROUND_A, 1, hash, T0 + 2000);
    insert('tie-early', ROUND_A, 2, hash, T0 + 1000);
    const { body } = await getLeaderboard(srv);
    assert.deepEqual(body.recent.rows.map((r) => r.name), ['tie-early', 'tie-late']);
    assert.deepEqual(body.allTime.map((r) => r.name), ['tie-early', 'tie-late']);
  });

  test(`returns at most ${LEADERBOARD_SIZE} rows`, async () => {
    for (let i = 0; i < 22; i += 1) {
      insert(`filler-${String(i).padStart(2, '0')}`, ROUND_A, i, `0${(0x100 + i).toString(16)}${'e'.repeat(60)}`, T0 + 10_000 + i);
    }
    const { body } = await getLeaderboard(srv);
    assert.equal(LEADERBOARD_SIZE, 20);
    assert.equal(body.recent.rows.length, 20);
    assert.equal(body.allTime.length, 20);
    assert.deepEqual(body.allTime.slice(0, 3).map((r) => r.name), ['tie-early', 'tie-late', 'filler-00']);
  });
});

describe('rate limiting', () => {
  let srv;
  before(async () => {
    srv = await startServer();
  });
  after(() => srv.close());

  test('120 challenge requests per minute per client, then 429', async () => {
    const client = { 'cf-connecting-ip': '198.51.100.10' };
    for (let i = 0; i < 120; i += 1) {
      assert.equal((await getChallenge(srv, 'rate-miner', client)).status, 200, `request ${i + 1}`);
    }
    const limited = await getChallenge(srv, 'rate-miner', client);
    assert.equal(limited.status, 429);
    assert.deepEqual(limited.body, { error: 'rate limited' });
    assert.equal((await getChallenge(srv, 'rate-miner', { 'cf-connecting-ip': '198.51.100.11' })).status, 200);
    srv.clock.t += 60_000;
    assert.equal((await getChallenge(srv, 'rate-miner', client)).status, 200);
  });

  test('300 share requests per minute per client, then 429', async () => {
    const client = { 'cf-connecting-ip': '198.51.100.20' };
    for (let i = 0; i < 300; i += 1) {
      assert.equal((await postShare(srv, '{}', client)).status, 400, `request ${i + 1}`);
    }
    const limited = await postShare(srv, '{}', client);
    assert.equal(limited.status, 429);
    assert.deepEqual(limited.body, { error: 'rate limited' });
  });

  // Every block counts (ADR 0003), also from a school whose browsers share one address: each
  // opens the page and chooses a name in the first minute, then mines on Auto-mine at the
  // usual pace, one block about every 11.5 s (10 s target, 1.5 s pause).
  test('a class of 30 behind one address is never refused', async () => {
    const client = { 'cf-connecting-ip': '198.51.100.40' };
    const requests = [];
    for (let pupil = 0; pupil < 30; pupil += 1) {
      requests.push({ at: pupil * 1000, ask: true }, { at: 30_000 + pupil * 1000, ask: true });
      for (let at = 5000 + pupil * 383; at < 5 * 60_000; at += 11_500) requests.push({ at, ask: false });
    }
    const start = srv.clock.t;
    const refused = [];
    for (const { at, ask } of requests.sort((a, b) => a.at - b.at)) {
      srv.clock.t = start + at;
      const { status } = ask ? await getChallenge(srv, 'class-miner', client) : await postShare(srv, '{}', client);
      if (status === 429) refused.push(at);
    }
    assert.deepEqual(refused, []);
  });

  test('60 miner profiles per minute per client, then 429; the leaderboard has no limit', async () => {
    const headers = { 'cf-connecting-ip': '198.51.100.30' };
    const profile = () => fetch(`${srv.base}/api/miner?name=nobody`, { headers });
    for (let i = 0; i < 60; i += 1) assert.equal((await profile()).status, 404, `request ${i + 1}`);
    assert.equal((await profile()).status, 429);
    for (let i = 0; i < 130; i += 1) {
      assert.equal((await fetch(`${srv.base}/api/leaderboard`, { headers })).status, 200, `request ${i + 1}`);
    }
  });
});

describe('unusual request paths', () => {
  test('a path starting with two slashes is an unknown path, not an internal error', async () => {
    const srv = await startServer();
    try {
      for (const target of ['//', '///', '//api/leaderboard']) assert.equal((await rawGet(srv.port, target)).status, 404, target);
      assert.ok(!srv.lines.some((line) => line.includes('internal error')));
    } finally {
      await srv.close();
    }
  });
});

test('the ticker follows the same standings without the proofs, even when the window or hidden names change', async () => {
  const srv = await startServer({ tip: fakeTip({ current: null }) });
  const brief = ({ name, bestHash, bestZeros, difficulty, proofs, foundAt }) => ({ name, bestHash, bestZeros, difficulty, proofs, foundAt });
  const compare = async () => {
    const { body: full } = await getLeaderboard(srv);
    const response = await fetch(`${srv.base}/api/leaderboard?view=ticker`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const ticker = await response.json();
    assert.deepEqual(ticker, {
      recent: full.recent && { from: full.recent.from, to: full.recent.to, rows: full.recent.rows.slice(0, 1).map(brief) },
      allTime: full.allTime.map(brief),
    });
    assert.deepEqual((await getLeaderboard(srv)).body, full);
    for (const row of full.allTime) assert.ok(row.header && row.coinbase && row.branch);
    return ticker;
  };
  try {
    assert.equal((await compare()).recent, null);
    srv.tip.advance(ROUND_A);
    assert.deepEqual((await compare()).recent.rows, []);
    await prove(srv, 'first-rig');
    await prove(srv, 'second-rig');
    const board = await compare();
    assert.equal(board.allTime.length, 2);
    assert.equal(board.recent.rows.length, 1);
    createHiddenNames(srv.db).hide('first-rig', T0);
    assert.deepEqual((await compare()).allTime.map(row => row.name), ['second-rig']);
    srv.tip.advance(ROUND_B);
    srv.tip.advance(ROUND_C);
    assert.deepEqual((await compare()).recent.rows, []);
    assert.deepEqual(await (await fetch(`${srv.base}/api/leaderboard?view=other`)).json(), (await getLeaderboard(srv)).body);
  } finally {
    await srv.close();
  }
});

describe('leaderboard answer kept in memory', () => {
  test('the board and profile follow a replacement round and a lower tip without losing all-time proofs', async () => {
    const srv = await startServer();
    try {
      const name = 'window-miner';
      const first = await prove(srv, name, ROUND_A, { exact: 1 });
      srv.tip.advance(ROUND_B);
      const best = await prove(srv, name, ROUND_B, { exact: 2 });
      const second = await prove(srv, 'only-b', ROUND_B, { exact: 1 });
      const check = async (round, both) => {
        const { body: { recent, allTime } } = await getLeaderboard(srv);
        assert.equal(recent.to, round.height);
        const totals = rows => rows.map(row => [row.bestHash, row.proofs]);
        assert.deepEqual(totals(allTime), [[best.hash, 2], [second.hash, 1]]);
        assert.deepEqual(totals(recent.rows), both ? totals(allTime) : [[first.hash, 1]]);
        const other = await (await fetch(`${srv.base}/api/miner?name=only-b`)).json();
        assert.deepEqual(other.rank, { window: both ? 2 : null, allTime: 2 });
        const profile = await (await fetch(`${srv.base}/api/miner?name=${name}`)).json();
        assert.equal(profile.summary.window.bestHash, recent.rows[0].bestHash);
        assert.equal(profile.summary.window.proofs, recent.rows[0].proofs);
        assert.equal(profile.summary.window.rounds, both ? 2 : 1);
        assert.deepEqual(profile.blocks.map(b => b.inWindow), [both, true]);
      };
      await check(ROUND_B, true);
      const replacement = { ...ROUND_B, hash: 'd'.repeat(64) };
      srv.tip.advance(replacement);
      await check(replacement, false);
      srv.tip.advance(ROUND_B);
      await check(ROUND_B, true);
      srv.tip.advance(ROUND_A);
      await check(ROUND_A, false);
      srv.tip.advance(ROUND_B);
      await check(ROUND_B, true);
    } finally {
      await srv.close();
      srv.db.close();
    }
  });

  for (const endpoint of ['leaderboard', 'miner?name=sample-miner']) {
    test(`a concurrent hide cannot split one ${endpoint} response across two database states`, async () => {
      const dir = await mkdtemp(path.join(tmpdir(), 'moderation-'));
      const file = path.join(dir, 'board.sqlite');
      const db = new DatabaseSync(file);
      db.exec('PRAGMA journal_mode = WAL');
      const srv = await startServer({ db });
      const other = new DatabaseSync(file);
      try {
        const hidden = createHiddenNames(other);
        await prove(srv, 'sample-miner');
        const read = async () => (await fetch(`${srv.base}/api/${endpoint}`)).json();
        // Hide on the admin connection while the first ranking still reads the old snapshot.
        let changed = false;
        db.function('fold_name', { deterministic: true }, name => {
          if (!changed) {
            hidden.hide(name, T0);
            changed = true;
          }
          return foldName(name);
        });
        const during = await read();
        assert.ok(changed);
        const after = await read();
        if (endpoint === 'leaderboard') {
          assert.equal(during.recent.rows.length, 1);
          assert.deepEqual(during.allTime, during.recent.rows);
          assert.deepEqual([after.recent.rows, after.allTime], [[], []]);
        } else {
          assert.equal(during.blocks.length, 1);
          assert.deepEqual(during.rank, { window: 1, allTime: 1 });
          assert.equal(after.code, 'unknown-name');
        }
      } finally {
        other.close();
        await srv.close();
        db.close();
        await rm(dir, { recursive: true });
      }
    });
  }

  test('ranks once, then again after a block, a new round or a name hidden elsewhere', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'board-'));
    const file = path.join(dir, 'board.sqlite');
    const srv = await startServer({ db: new DatabaseSync(file) });
    const other = new DatabaseSync(file);
    const names = async () => (await getLeaderboard(srv)).body.allTime.map((row) => row.name).sort();
    // Every ranking folds each name, so a request that folds none was answered from memory.
    let folds = 0;
    srv.db.function('fold_name', { deterministic: true }, (name) => { folds += 1; return foldName(name); });
    try {
      assert.deepEqual(await names(), []);
      await prove(srv, 'miner-one');
      assert.deepEqual(await names(), ['miner-one']);
      await prove(srv, 'miner-two');
      assert.deepEqual(await names(), ['miner-one', 'miner-two']);
      assert.ok(folds > 0);
      folds = 0;
      assert.deepEqual(await names(), ['miner-one', 'miner-two']);
      assert.equal(folds, 0);
      assert.equal((await fetch(`${srv.base}/api/leaderboard?view=ticker`)).status, 200);
      assert.equal(folds, 0);
      createHiddenNames(other).hide('miner-one', T0);
      assert.deepEqual(await names(), ['miner-two']);
      srv.tip.advance(ROUND_B);
      assert.equal((await getLeaderboard(srv)).body.recent.to, ROUND_B.height);
    } finally {
      other.close();
      await srv.close();
      await rm(dir, { recursive: true });
    }
  });
});

describe('CORS', () => {
  let srv;
  before(async () => {
    srv = await startServer({ allowedOrigins: ['https://proofofwork.fyi', 'http://localhost:5173'] });
  });
  after(() => srv.close());

  test('allowed origin gets Access-Control-Allow-Origin', async () => {
    const res = await fetch(`${srv.base}/api/health`, { headers: { origin: 'https://proofofwork.fyi' } });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    assert.equal(res.headers.get('access-control-allow-origin'), 'https://proofofwork.fyi');
  });

  test('health reports the source and shared trees when the server knows them', async () => {
    const source = 'ab'.repeat(20);
    const shared = 'cd'.repeat(20);
    await withApp({ tip: fakeTip(), source, shared }, async (base) => {
      assert.deepEqual(await (await fetch(`${base}/api/health`)).json(), { ok: true, source, shared });
    });
  });

  test('foreign origin gets no Access-Control-Allow-Origin', async () => {
    const res = await fetch(`${srv.base}/api/health`, { headers: { origin: 'https://attacker.example' } });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  });

  test('preflight for POST with content-type', async () => {
    const ok = await fetch(`${srv.base}/api/shares`, {
      method: 'OPTIONS',
      headers: {
        origin: 'http://localhost:5173',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
    });
    assert.equal(ok.status, 204);
    assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    assert.match(ok.headers.get('access-control-allow-methods'), /POST/);
    assert.match(ok.headers.get('access-control-allow-headers'), /content-type/i);

    const foreign = await fetch(`${srv.base}/api/shares`, {
      method: 'OPTIONS',
      headers: { origin: 'https://attacker.example', 'access-control-request-method': 'POST' },
    });
    assert.equal(foreign.status, 403);
    assert.equal(foreign.headers.get('access-control-allow-origin'), null);
  });
});

describe('static serving', () => {
  let srv;
  let dir;
  const MARKER = 'SYNTHETIC-OUTSIDE-MARKER-7f3a';
  before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'pow4-static-'));
    const pub = path.join(dir, 'public');
    await mkdir(path.join(pub, 'assets'), { recursive: true });
    await writeFile(path.join(dir, 'package.json'), JSON.stringify({ marker: MARKER }));
    await writeFile(path.join(pub, 'index.html'), '<!doctype html><title>spa-index</title>');
    await writeFile(path.join(pub, 'assets', 'app.js'), 'console.log("asset");');
    srv = await startServer({ staticDir: pub });
  });
  after(async () => {
    await srv.close();
    await rm(dir, { recursive: true, force: true });
  });

  test('serves files and falls back to index.html', async () => {
    const asset = await rawGet(srv.port, '/assets/app.js');
    assert.equal(asset.status, 200);
    assert.match(asset.headers['content-type'], /javascript/);
    assert.equal(asset.body, 'console.log("asset");');

    for (const p of ['/', '/leaderboard', '/deep/spa/route']) {
      const res = await rawGet(srv.port, p);
      assert.equal(res.status, 200, p);
      assert.match(res.headers['content-type'], /text\/html/);
      assert.match(res.body, /spa-index/);
    }
  });

  test('does not serve files outside staticDir', async () => {
    for (const p of ['/../package.json', '/%2e%2e/package.json', '/..%2fpackage.json', '/assets/../../package.json', '/%2e%2e%2f%2e%2e%2fpackage.json']) {
      const res = await rawGet(srv.port, p);
      assert.ok(!res.body.includes(MARKER), `${p} leaked outside file (status ${res.status})`);
    }
  });

  test('unknown /api paths are not answered by the SPA fallback', async () => {
    const res = await rawGet(srv.port, '/api/nope');
    assert.equal(res.status, 404);
    assert.doesNotMatch(res.body, /spa-index/);
  });
});

describe('privacy: no client address in logs or database', () => {
  let srv;
  before(async () => {
    srv = await startServer();
  });
  after(() => srv.close());

  test('log lines and stored rows never contain the client key', async () => {
    const ip = '203.0.113.77';
    const headers = { 'cf-connecting-ip': ip };
    await fetch(`${srv.base}/api/health`, { headers });
    const { body: ch } = await getChallenge(srv, 'privacy-miner', headers);
    const good = mine(ch.prefix, { min: ch.minZeros });
    const res = await postShare(srv, { name: 'privacy-miner', round: ch.round, ...good.block }, headers);
    assert.equal(res.status, 200);
    await fetch(`${srv.base}/api/leaderboard`); // no cf-connecting-ip: socket address path

    assert.equal(srv.lines.length, 4, 'one log line per request');
    const lineRe = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z (GET|POST) \/[A-Za-z0-9/_.-]* \d{3} \d+ms$/;
    assert.equal(srv.lines[0], `${new Date(T0).toISOString()} GET /api/health 200 0ms`);
    for (const line of srv.lines) {
      assert.match(line, lineRe);
      for (const needle of [ip, '127.0.0.1', '::1', 'privacy-miner']) {
        assert.ok(!line.includes(needle), `log line leaks ${needle}: ${line}`);
      }
    }

    const columns = srv.db.prepare('PRAGMA table_info(blocks)').all().map((c) => c.name);
    assert.deepEqual(columns, ['genesis_hash', 'name', 'round_height', 'round_hash', 'header', 'coinbase', 'branch', 'hash', 'zeros', 'proofs', 'created_at']);
    const dump = JSON.stringify(srv.db.prepare('SELECT * FROM blocks').all());
    assert.ok(dump.includes('privacy-miner'));
    assert.ok(!dump.includes(ip));
    assert.ok(!dump.includes('127.0.0.1'));
  });
});
