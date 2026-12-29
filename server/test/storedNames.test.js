import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { createLeaderboard } from '../src/leaderboard.js';
import { deleteName, storedUnder, tablesWithNames } from '../src/storedNames.js';
import { contentOf } from './harness.js';
import { fakeTip, getLeaderboard, postShare, prove, ROUND_A, ROUND_B, ROUND_C, startServer, T0, TEST_GENESIS } from './helpers.js';
import { seeded } from './random.js';

// The privacy page grants access and erasure. It stands for these breakages: the operator could
// only hide a name, so its rows stayed; deleted rows stayed readable in the database file; two old
// tables that nothing reads any more were forgotten; a wrong path answered "nothing stored".

const ADMIN = fileURLToPath(new URL('../src/admin.js', import.meta.url));
const run = promisify(execFile);

/** The tables of earlier versions, as they still stand in the live database. */
const EARLIER_TABLES = `
  CREATE TABLE shares (challenge_id TEXT NOT NULL, nonce INTEGER NOT NULL, name TEXT NOT NULL, hash TEXT NOT NULL,
    zeros INTEGER NOT NULL, points INTEGER NOT NULL, created_at INTEGER NOT NULL, UNIQUE (challenge_id, nonce));
  CREATE INDEX shares_name ON shares (name);
  CREATE TABLE proofs (genesis_hash TEXT NOT NULL, name TEXT NOT NULL, round_height INTEGER NOT NULL, round_hash TEXT NOT NULL,
    nonce INTEGER NOT NULL, hash TEXT NOT NULL, zeros INTEGER NOT NULL, created_at INTEGER NOT NULL,
    UNIQUE (genesis_hash, name, round_height, round_hash, nonce));
`;

/** A database file as the server keeps it, and what its files hold byte by byte. */
function databaseFile() {
  const dir = mkdtempSync(path.join(tmpdir(), 'pow-names-'));
  const file = path.join(dir, 'leaderboard.sqlite');
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = OFF; ${EARLIER_TABLES}`);
  return {
    file, db,
    holds: (text) => readdirSync(dir).some((entry) => readFileSync(path.join(dir, entry)).includes(text)),
    remove() { db.close(); rmSync(dir, { recursive: true }); },
  };
}

describe('operator answers a request about a name with src/admin.js', () => {
  let disk;
  let srv;
  const admin = (...args) => run(process.execPath, [ADMIN, ...args], { env: { ...process.env, DB_PATH: disk.file } });
  const get = async (target) => { const res = await fetch(`${srv.base}${target}`); return { status: res.status, body: await res.json() }; };

  before(async () => {
    disk = databaseFile();
    srv = await startServer({ db: disk.db, tip: fakeTip({ current: ROUND_A, window: 2 }) });
    disk.db.prepare("INSERT INTO shares VALUES ('old', 1, 'maple-rig', '0a', 1, 1, ?)").run(T0);
  });
  after(async () => { await srv.close(); disk.remove(); });

  test('show lists every row under exactly this name, also for a hidden one, and names other spellings', async () => {
    const mined = await prove(srv, 'maple-rig');
    assert.equal(mined.res.status, 200);
    assert.equal((await prove(srv, 'Maple-Rig')).res.status, 200);
    await admin('hide', 'maple-rig');
    assert.equal((await get('/api/miner?name=maple-rig')).status, 404, 'the public profile of a hidden name stays closed');

    const shown = JSON.parse((await admin('show', 'maple-rig')).stdout);
    await admin('unhide', 'maple-rig');
    assert.deepEqual({ ...shown, stored: null }, { name: 'maple-rig', hidden: true, similar: ['Maple-Rig'], stored: null });
    assert.deepEqual(Object.entries(shown.stored).map(([table, rows]) => [table, rows.length]), [['blocks', 1], ['proofs', 0], ['shares', 1]]);
    assert.equal(shown.stored.blocks[0].hash, mined.hash);
    assert.equal(shown.stored.blocks[0].created_at, new Date(T0).toISOString());
    assert.deepEqual(JSON.parse((await admin('show', 'nobody-here')).stdout), { name: 'nobody-here', hidden: false, similar: [], stored: { blocks: [], proofs: [], shares: [] } });
  });

  test('delete takes the name from every answer of the running server, and an old block does not bring it back', async () => {
    const mined = await prove(srv, 'maple-rig', ROUND_A, { start: 5000 });
    srv.tip.advance(ROUND_B);
    srv.tip.advance(ROUND_C);
    assert.deepEqual((await getLeaderboard(srv)).body.allTime.map(({ name }) => name).sort(), ['Maple-Rig', 'maple-rig']);
    assert.equal((await get('/api/rounds')).body.rounds[0].miners, 2);

    assert.equal((await admin('delete', 'maple-rig')).stdout, 'deleted: maple-rig (blocks 1, proofs 0, shares 1)\nother spellings are still stored: Maple-Rig\n');
    assert.deepEqual((await getLeaderboard(srv)).body.allTime.map(({ name }) => name), ['Maple-Rig'], 'another spelling is another miner');
    assert.equal((await get('/api/rounds')).body.rounds[0].miners, 1);
    assert.equal((await get('/api/miner?name=maple-rig')).status, 404);
    assert.equal(disk.holds('maple-rig'), false);

    srv.tip.state.current = ROUND_A; // Its round is open again, as for a block that was found just before.
    assert.equal((await postShare(srv, { name: 'maple-rig', round: ROUND_A, ...mined.block })).status, 409);
    assert.equal((await admin('delete', 'maple-rig')).stdout, 'nothing stored: maple-rig\nother spellings are still stored: Maple-Rig\n');
    assert.equal((await prove(srv, 'maple-rig', ROUND_A, { start: 10 ** 6 })).res.status, 200, 'the name itself is not refused: whoever goes on mining is back');
  });

  test('delete says when the hidden list still holds the name', async () => {
    await admin('hide', 'maple-rig');
    assert.match((await admin('delete', 'maple-rig')).stdout, /\nstill on the list of hidden names: maplerig\n$/);
  });

  test('a file without a leaderboard is an error, not an empty answer', async () => {
    const empty = path.join(path.dirname(disk.file), 'mistyped.sqlite');
    for (const args of [['show', 'maple-rig'], ['delete', 'maple-rig'], ['hide', 'maple-rig'], ['list-hidden']]) {
      const failure = await run(process.execPath, [ADMIN, ...args], { env: { ...process.env, DB_PATH: empty } }).then(() => null, (error) => error);
      assert.equal(failure?.code, 1, args.join(' '));
      assert.equal(failure.stdout, '');
      assert.equal(failure.stderr, `no leaderboard in ${empty}\n`);
    }
  });
});

test('after any blocks, a deleted name is in no table and no byte of the files, and nobody else lost a row', () => {
  for (const seed of [1, 2, 3]) {
    const { between, chance, hex, pick } = seeded(seed);
    const disk = databaseFile();
    const operator = new DatabaseSync(disk.file);
    try {
      const { db } = disk;
      // A table that a later version might add.
      db.exec('CREATE TABLE later (note TEXT, name TEXT)');
      const tip = fakeTip({ current: ROUND_A, window: 2 });
      const board = createLeaderboard({ db, tip, genesisHash: TEST_GENESIS, maxBlocks: 60, now: () => T0 });
      const names = Array.from({ length: 90 }, (_, i) => `person-${100 + i}`);
      for (const round of [ROUND_A, ROUND_B, ROUND_C]) {
        if (round !== ROUND_A) tip.advance(round);
        for (let i = 0; i < 300; i += 1) {
          // Better and weaker blocks, of any size, so that rows and index entries move between pages.
          const proof = { header: hex(160), coinbase: hex(2 * between(60, 500)), branch: Array.from({ length: between(0, 6) }, () => hex(64)) };
          assert.equal(board.recordVerifiedBlock({ name: pick(names), round, proof, hash: `0${hex(63)}`, zeros: 1 }), true);
        }
      }
      for (const name of names) {
        if (chance(0.3)) db.prepare('INSERT INTO shares VALUES (?, 1, ?, ?, 1, 1, ?)').run(`old-${name}`, name, hex(64), T0);
        if (chance(0.3)) db.prepare('INSERT INTO proofs VALUES (?, ?, 1, ?, 1, ?, 1, ?)').run(TEST_GENESIS, name, hex(64), hex(64), T0);
        if (chance(0.3)) db.prepare('INSERT INTO later VALUES (?, ?)').run(hex(8), name);
      }
      const gone = new Set(names.filter(() => chance(0.4)));
      const isStored = (name) => Object.values(storedUnder(db, name)).some((rows) => rows.length > 0);
      assert.ok([...gone].filter(isStored).every(disk.holds), 'the search finds a name that is there');
      assert.ok([...gone].some((name) => !isStored(name)), 'some of them lost their rows to better blocks before');

      const kept = (content) => Object.fromEntries(Object.entries(content).map(([table, rows]) => [table, rows.filter((row) => ![...gone].some((name) => row.includes(`"${name}"`)))]));
      const wanted = kept(contentOf(db));
      for (const name of gone) assert.equal(deleteName(operator, name).isLogEmpty, true, name);
      assert.deepEqual(contentOf(db), wanted, `seed ${seed}: only rows of the deleted names go`);
      assert.deepEqual([...gone].filter((name) => disk.holds(name)), [], `seed ${seed}: still readable in the files`);
      assert.deepEqual(tablesWithNames(db), ['blocks', 'later', 'proofs', 'shares']);
      assert.ok(gone.size > 20 && names.length - gone.size > 20, `seed ${seed}: ${gone.size} names deleted`);
    } finally {
      operator.close();
      disk.remove();
    }
  }
});

test('a name counts as deleted only when the write-ahead log is empty', () => {
  const disk = databaseFile();
  const operator = new DatabaseSync(disk.file);
  const reader = new DatabaseSync(disk.file);
  try {
    disk.db.prepare("INSERT INTO shares VALUES ('old', 1, 'maple-rig', '0a', 1, 1, ?)").run(T0);
    reader.exec('BEGIN; SELECT COUNT(*) FROM shares');
    reader.prepare('SELECT COUNT(*) FROM shares').get();
    assert.deepEqual(deleteName(operator, 'maple-rig'), { deleted: { proofs: 0, shares: 1 }, isLogEmpty: false });
    assert.equal(disk.holds('maple-rig'), true);
    reader.exec('COMMIT');
    assert.deepEqual(deleteName(operator, 'maple-rig'), { deleted: { proofs: 0, shares: 0 }, isLogEmpty: true });
    assert.equal(disk.holds('maple-rig'), false);
  } finally {
    reader.close();
    operator.close();
    disk.remove();
  }
});
