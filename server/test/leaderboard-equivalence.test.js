import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { proofScore } from '../../shared/pool-proof.mjs';
import { leadingHexZeros, LEADERBOARD_SIZE } from '../src/app.js';
import { createHiddenNames, foldName } from '../src/names.js';
import { T0, TEST_GENESIS, fakeTip, startServer, getLeaderboard } from './helpers.js';

// The leaderboard and the miner ranks, read over HTTP, checked against a plain JavaScript
// model of the board built from the same synthetic rows: group by name, best = smallest
// hash and on a tie the oldest block, proofs = the sum over the name's rounds in scope.

const OTHER_GENESIS = 'b2'.repeat(32);
const ROUNDS = Array.from({ length: 10 }, (_, i) => Object.freeze({
  height: 900101 + i,
  hash: `${'0'.repeat(20)}${(i + 1).toString(16).repeat(44)}`,
}));
const CURRENT = ROUNDS.at(-1);
const WINDOW = 4;
const WINDOW_FROM = CURRENT.height - WINDOW + 1;

// Synthetic names only. 'Alder-Rig' differs from 'alder-rig' by case: a separate board name.
const VISIBLE = ['alder-rig', 'Alder-Rig', 'birch-rig', 'cedar-rig', 'dogwood-rig', 'elm-rig', 'fir-rig', 'ginkgo-rig',
  'hazel-rig', 'ivy-rig', 'juniper-rig', 'kapok-rig', 'larch-rig', 'maple-rig', 'nutmeg-rig', 'oak-rig', 'pine-rig',
  'quince-rig', 'rowan-rig', 'spruce-rig', 'tamarack-rig', 'umbrella-rig', 'willow-rig', 'yew-rig', 'zelkova-rig'];
// Hidden by one spelling; the lookalike folds to the same form and is hidden too.
const HIDDEN = 'Hidden-Fern';
const HIDDEN_ROWS = ['hidden-fern', 'HiddenFern'];
// Rows only for another genesis.
const FOREIGN_ONLY = 'remote-moss';

// Deterministic generator (fixed seed), so a failure always replays the same rows.
let seed = 20261215;
const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const pick = (n) => Math.floor(random() * n);
const hex = (length) => Array.from({ length }, () => pick(16).toString(16)).join('');
const hashWith = (zeros) => `${'0'.repeat(zeros)}${(1 + pick(15)).toString(16)}${hex(63 - zeros)}`;

function buildRows() {
  // A small pool of hashes, so equal hashes occur across names and within one name.
  const pool = Array.from({ length: 7 }, () => hashWith(1 + pick(3)));
  const strongest = hashWith(7);
  const rows = [];
  const add = (row) => rows.push({ header: hex(160), coinbase: `01${hex(8)}`, branch: pick(2) ? [] : [hex(64)], ...row });
  const roundsFor = (count) => {
    const order = ROUNDS.map((round) => ({ round, key: random() })).sort((a, b) => a.key - b.key);
    return order.slice(0, count).map(({ round }) => round);
  };
  for (const name of VISIBLE) {
    for (const round of roundsFor(2 + pick(5))) {
      add({ genesis: TEST_GENESIS, name, round, hash: pool[pick(pool.length)], proofs: 2 + pick(8) });
    }
    // Another genesis: a better block that must never show and blocks that must never count.
    if (pick(3) === 0) add({ genesis: OTHER_GENESIS, name, round: ROUNDS[pick(ROUNDS.length)], hash: strongest, proofs: 50 });
  }
  for (const name of HIDDEN_ROWS) {
    for (const round of roundsFor(3)) add({ genesis: TEST_GENESIS, name, round, hash: strongest, proofs: 40 });
  }
  add({ genesis: OTHER_GENESIS, name: FOREIGN_ONLY, round: CURRENT, hash: strongest, proofs: 30 });
  // Distinct found-at times in an order unrelated to insertion.
  const slots = rows.map((_, i) => ({ i, key: random() })).sort((a, b) => a.key - b.key);
  slots.forEach(({ i }, slot) => { rows[i].createdAt = T0 + slot * 1000; });
  return rows;
}

const compareBlocks = (a, b) => (a.hash !== b.hash ? (a.hash < b.hash ? -1 : 1) : a.createdAt - b.createdAt);

/** The board in plain JavaScript: every name in scope, best first, no limit. */
function modelBoard(rows, from) {
  const hidden = foldName(HIDDEN);
  const byName = new Map();
  for (const row of rows) {
    if (row.genesis !== TEST_GENESIS || foldName(row.name) === hidden) continue;
    if (from !== null && row.round.height < from) continue;
    const entry = byName.get(row.name) ?? { best: row, proofs: 0 };
    if (compareBlocks(row, entry.best) < 0) entry.best = row;
    entry.proofs += row.proofs;
    byName.set(row.name, entry);
  }
  return [...byName.values()].sort((a, b) => compareBlocks(a.best, b.best)).map(({ best, proofs }) => ({
    name: best.name,
    round: { height: best.round.height, hash: best.round.hash },
    header: best.header,
    coinbase: best.coinbase,
    branch: best.branch,
    bestHash: best.hash,
    bestZeros: leadingHexZeros(best.hash),
    difficulty: proofScore(best.hash),
    proofs,
    foundAt: best.createdAt,
  }));
}

function seedRows(srv, rows) {
  const insert = srv.db.prepare(`INSERT INTO blocks (genesis_hash, name, round_height, round_hash, header, coinbase, branch, hash, zeros, proofs, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const row of rows) {
    insert.run(row.genesis, row.name, row.round.height, row.round.hash, row.header, row.coinbase, JSON.stringify(row.branch),
      row.hash, leadingHexZeros(row.hash), row.proofs, row.createdAt);
  }
  createHiddenNames(srv.db).hide(HIDDEN, T0);
}

async function getMiner(srv, name) {
  const res = await fetch(`${srv.base}/api/miner?name=${encodeURIComponent(name)}`);
  return { status: res.status, body: await res.json() };
}

const placeOf = (board, name) => {
  const index = board.findIndex((row) => row.name === name);
  return index === -1 ? null : index + 1;
};

describe('leaderboard query matches a plain JavaScript board', () => {
  const rows = buildRows();
  const allTime = modelBoard(rows, null);
  const recent = modelBoard(rows, WINDOW_FROM);
  const everyName = [...new Set([...rows.map((row) => row.name), HIDDEN])];
  let srv;
  let idle;
  before(async () => {
    const tip = fakeTip({ current: ROUNDS.at(-WINDOW), window: WINDOW });
    for (const round of ROUNDS.slice(1 - WINDOW)) tip.advance(round);
    srv = await startServer({ tip });
    seedRows(srv, rows);
    // The same rows behind a server that knows no Bitcoin round: no window.
    idle = await startServer({ db: srv.db, tip: fakeTip({ current: null }) });
  });
  after(async () => {
    await idle.close();
    await srv.close();
  });

  test('the synthetic rows cover the cases the query must get right', () => {
    const visible = rows.filter((row) => row.genesis === TEST_GENESIS && !HIDDEN_ROWS.includes(row.name));
    assert.ok(visible.every((row) => row.proofs > 1));
    assert.ok(allTime.length > LEADERBOARD_SIZE, 'more names than the board shows');
    assert.ok(recent.length > 1 && recent.length < allTime.length, 'the window drops some names');
    // Names whose best blocks have the same hash, ordered by found-at time.
    const bests = allTime.map((row) => row.bestHash);
    assert.ok(bests.some((hash, i) => bests.indexOf(hash) !== i), 'equal best hashes across names');
    // A name with its best hash in more than one round: the oldest block is its best.
    assert.ok(allTime.some((best) => visible.filter((row) => row.name === best.name && row.hash === best.bestHash).length > 1),
      'a tie within one name');
    // Several rounds per name, with rounds inside and outside the window.
    assert.ok(allTime.every((best) => visible.filter((row) => row.name === best.name).length >= 2));
    assert.ok(allTime.some((best) => best.round.height < WINDOW_FROM));
    // Hidden and foreign rows hold better hashes than any shown block.
    const strongest = rows.find((row) => row.name === FOREIGN_ONLY).hash;
    assert.ok(strongest < allTime[0].bestHash);
    assert.ok(rows.some((row) => row.genesis === OTHER_GENESIS && VISIBLE.includes(row.name)));
    assert.ok(HIDDEN_ROWS.every((name) => foldName(name) === foldName(HIDDEN)));
  });

  test('/api/leaderboard answers the model board for the window and for all time', async () => {
    const { status, body } = await getLeaderboard(srv);
    assert.equal(status, 200);
    assert.deepStrictEqual(body, {
      genesisHash: TEST_GENESIS,
      recent: { from: WINDOW_FROM, to: CURRENT.height, rows: recent.slice(0, LEADERBOARD_SIZE) },
      allTime: allTime.slice(0, LEADERBOARD_SIZE),
    });
  });

  test('a refresh checks visibility per name, even across many rounds', async () => {
    const board = await startServer({ tip: fakeTip({ current: ROUNDS[0], window: ROUNDS.length }) });
    try {
      for (const round of ROUNDS.slice(1)) board.tip.advance(round);
      const samples = ROUNDS.map(round => ({ ...rows[0], round, proofs: 2 }));
      seedRows(board, samples);
      let folds = 0;
      board.db.function('fold_name', { deterministic: true }, name => { folds++; return foldName(name); });
      const { body } = await getLeaderboard(board);
      assert.equal(body.allTime[0].proofs, 20);
      assert.deepEqual(body.recent.rows, body.allTime);
      assert.ok(folds <= 2, 'one visibility check per list for a single name');
    } finally {
      await board.close();
      board.db.close();
    }
  });

  test('/api/leaderboard without a known round answers the all-time model board only', async () => {
    const { status, body } = await getLeaderboard(idle);
    assert.equal(status, 200);
    assert.deepStrictEqual(body, { genesisHash: TEST_GENESIS, recent: null, allTime: allTime.slice(0, LEADERBOARD_SIZE) });
  });

  test('/api/miner ranks are the places on the model board, beyond the shown rows too', async () => {
    for (const name of everyName) {
      const shown = placeOf(allTime, name) !== null;
      const { status, body } = await getMiner(srv, name);
      assert.equal(status, shown ? 200 : 404, name);
      if (shown) assert.deepStrictEqual(body.rank, { window: placeOf(recent, name), allTime: placeOf(allTime, name) }, name);
      const quiet = await getMiner(idle, name);
      assert.equal(quiet.status, shown ? 200 : 404, name);
      if (shown) assert.deepStrictEqual(quiet.body.rank, { window: null, allTime: placeOf(allTime, name) }, name);
    }
    assert.ok(everyName.some((name) => placeOf(allTime, name) > LEADERBOARD_SIZE));
  });
});
