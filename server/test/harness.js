import { readdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import { ROUND_WINDOW } from '../../shared/pool-proof.mjs';
import { createHiddenNames, foldName } from '../src/names.js';
import { fakeTip, mine, T0, TEST_GENESIS } from './helpers.js';
import { seeded } from './random.js';

// What invariants.test.js needs to know about the server: every route with requests that
// show its cost, its writes and its totals, and every table with a way to fill it. The
// tests find the routes and tables of the server themselves and fail when one is missing here.

const SRC = new URL('../src/', import.meta.url);
/** These run a program when they are imported. */
const PROGRAMS = ['main.js', 'admin.js'];
const files = readdirSync(SRC).filter((file) => file.endsWith('.js'));

/** Everything the server's modules export, by name: MAX_BLOCKS, RATE_LIMITS, … */
export const EXPORTS = Object.assign({}, ...await Promise.all(files.filter((file) => !PROGRAMS.includes(file)).map((file) => import(new URL(file, SRC)))));

/** Every path the server's code names, whether as a string, a template or a pattern. */
export function pathsInCode() {
  const found = files.flatMap((file) => [...readFileSync(new URL(file, SRC), 'utf8').matchAll(/['"`](\/api\/[\w/-]+)/g)].map(([, path]) => path));
  return [...new Set(found)].sort();
}

let clients = 0;
/** Headers of a client that has not asked anything yet, so that no rate limit is in the way. */
export const newClient = () => ({ 'cf-connecting-ip': `client-${clients += 1}` });

/** Sends { path, method, body } of the tables below to a server of startServer(). */
export async function send(srv, { path, method = 'GET', body = undefined }, headers = newClient()) {
  const res = await fetch(`${srv.base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}

/** Writes bytes to the server and reads what comes back until it hangs up. `cut` hangs up first. */
export function sendRaw(port, bytes, { cut = false } = {}) {
  return new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1');
    let text = '';
    const done = () => resolve({ status: Number(/^HTTP\/1\.1 (\d{3})/.exec(text)?.[1] ?? 0), text });
    socket.setEncoding('latin1');
    socket.on('data', (chunk) => { text += chunk; });
    socket.on('error', done);
    socket.on('close', done);
    socket.write(bytes, 'latin1', () => { if (cut) socket.destroy(); });
  });
}

/** A block of `name` that this server accepts, ready to send. */
export function share(srv, name, options = {}, round = srv.tip.round()) {
  return { path: '/api/shares', method: 'POST', body: { name, round, ...mine(srv.prefix(name, round), options).block } };
}

const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);
const bestOf = (rows) => rows.reduce((best, row) => (!best || row.hash < best.hash || (row.hash === best.hash && row.created_at < best.created_at) ? row : best), null);
const perName = (rows) => Map.groupBy(rows, ({ name }) => name);
const isAhead = (a, b) => a.hash < b.hash || (a.hash === b.hash && (a.created_at < b.created_at || (a.created_at === b.created_at && a.name < b.name)));

/** The name with the most rounds: more than one profile lists. */
export const STEADY = 'steady-rig';
/** It holds the best hash, so it would lead every list; the operator hid it. */
export const HIDDEN = 'hidden-rig';

/**
 * The routes.
 *   gets    requests that must cost little. One that has to go over the whole table says how
 *           often (`passes`) and why; even that one may do it only until the answer is known.
 *   writes  for a route that stores something: each case is a request that is accepted after
 *           the requests in `after`, on a server that keeps two rows of each table.
 *   flood   the i-th of any number of accepted requests that each store a new row.
 *   totals  for a route that lists rows: [what, shown, counted over all visible rows], and
 *           `lists`: [rows shown, rows there are].
 */
export const ROUTES = {
  '/api/health': { gets: [{ path: '/api/health' }] },
  '/api/challenge': { gets: [{ path: '/api/challenge?name=new-rig' }] },
  '/api/leaderboard': {
    gets: ['/api/leaderboard', '/api/leaderboard?view=ticker'].map(path =>
      ({ path, passes: 2, why: 'one ranking for the window, one for all time' })),
    totals(body, rows) {
      const scopes = [['recent', body.recent.rows, rows.filter(({ isRecent }) => isRecent)], ['allTime', body.allTime, rows]];
      return {
        lists: scopes.map(([, shown, all]) => [shown.length, perName(all).size]),
        totals: scopes.flatMap(([scope, shown, all]) => {
          const names = perName(all);
          return shown.map(({ name, proofs }) => [`${scope} proofs of ${name}`, proofs, sum(names.get(name) ?? [], 'proofs')]);
        }),
      };
    },
  },
  '/api/rounds': {
    gets: [{ path: '/api/rounds' }, { path: '/api/rounds?limit=1' }],
    totals(body, rows, tip) {
      const finished = Map.groupBy(rows.filter((row) => row.round_height < tip.windowStart()), (row) => `${row.round_height} ${row.round_hash}`);
      return {
        lists: [[body.rounds.length, finished.size]],
        totals: body.rounds.flatMap(({ round, proofs, miners }) => {
          const all = finished.get(`${round.height} ${round.hash}`) ?? [];
          return [[`proofs of round ${round.height}`, proofs, sum(all, 'proofs')], [`miners of round ${round.height}`, miners, all.length]];
        }),
      };
    },
  },
  '/api/miner': {
    gets: [
      { path: `/api/miner?name=${STEADY}`, passes: 3, why: 'its place in the window, of all time, and in each of its rounds' },
      { path: '/api/miner?name=nobody-here' },
      { path: `/api/miner?name=${HIDDEN}` },
    ],
    totals(body, rows) {
      const own = rows.filter(({ name }) => name === body.name);
      const inRound = Map.groupBy(rows, (row) => `${row.round_height} ${row.round_hash}`);
      const places = body.blocks.map(({ round, rank }) => {
        const peers = inRound.get(`${round.height} ${round.hash}`) ?? [];
        const mineInRound = peers.find(({ name }) => name === body.name);
        return [`place in round ${round.height}`, rank, mineInRound && 1 + peers.filter((row) => isAhead(row, mineInRound)).length];
      });
      return {
        lists: [[body.blocks.length, own.length]],
        totals: [...places, ...[['window', rows.filter(({ isRecent }) => isRecent)], ['allTime', rows]].flatMap(([scope, all]) => {
          const mineInScope = all.filter(({ name }) => name === body.name);
          const best = bestOf(mineInScope);
          const { rounds, proofs, bestHash } = body.summary[scope];
          return [
            [`${scope} rounds`, rounds, mineInScope.length],
            [`${scope} proofs`, proofs, sum(mineInScope, 'proofs')],
            [`${scope} best hash`, bestHash, best?.hash ?? null],
            [`${scope} rank`, body.rank[scope], best && 1 + perName(all.filter((row) => isAhead(row, best))).size],
          ];
        })],
      };
    },
  },
  '/api/shares': {
    gets: [],
    writes: {
      'the first block of a name': { after: [], request: (srv) => share(srv, 'new-rig') },
      'a new name on a full table': { after: [(srv) => share(srv, 'one-rig'), (srv) => share(srv, 'two-rig')], request: (srv) => share(srv, 'new-rig', { min: 2 }) },
      'a better block of a name': { after: [(srv) => share(srv, 'one-rig', { exact: 1 })], request: (srv) => share(srv, 'one-rig', { min: 2 }) },
      'a weaker block of a name': { after: [(srv) => share(srv, 'one-rig', { min: 2 })], request: (srv) => share(srv, 'one-rig', { exact: 1 }) },
    },
    flood: (srv, i) => share(srv, `flood-${i}`),
  },
};
export const GETS = Object.entries(ROUTES).flatMap(([route, { gets }]) => gets.map((request) => ({ route, ...request })));

/** Tables no public request writes: hidden_names belongs to admin.js. */
export const OPERATOR_TABLES = ['hidden_names'];
/** How to fill each table a public request writes. Its limit is the exported MAX_<TABLE>. */
export const FILL = { blocks: fillBlocks, counted: fillCounted };

export const tablesOf = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(({ name }) => name);
export const countOf = (db, table) => db.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).get().n;
/** Every row of every table, in an order of its own. */
export const contentOf = (db) => Object.fromEntries(tablesOf(db).map((table) => [table, db.prepare(`SELECT * FROM "${table}"`).all().map((row) => JSON.stringify(row)).sort()]));

const roundHash = (height, fork = 0) => `${'0'.repeat(20)}${fork}${height.toString(16).padStart(43, 'f')}`;
export const TOP = 900_500;
/** The window as Bitcoin leaves it: every ninth block was replaced by another at its height. */
export function longTip(window = ROUND_WINDOW) {
  const start = TOP - window + 1;
  const tip = fakeTip({ current: { height: start, hash: roundHash(start) }, window });
  for (let height = start + 1; height <= TOP; height += 1) {
    if (height % 9 === 0) tip.advance({ height, hash: roundHash(height, 1) });
    tip.advance({ height, hash: roundHash(height) });
  }
  return tip;
}

/**
 * `count` rows of `blocks`: one half in finished rounds, one half in the window (some of
 * them in replaced rounds), four rounds for most names, 250 for STEADY, and four for HIDDEN.
 */
export function fillBlocks(db, tip, count, seed = 1) {
  const { between, chance, hex } = seeded(seed);
  const insert = db.prepare(`INSERT INTO blocks (genesis_hash, name, round_height, round_hash, header, coinbase, branch, hash, zeros, proofs, created_at)
    VALUES (?, ?, ?, ?, ?, ?, '[]', ?, 1, ?, ?)`);
  const from = tip.windowStart();
  const window = tip.round().height - from + 1;
  const steady = Math.min(250, Math.floor(count / 4));
  const older = Math.max(steady, Math.floor(count / 20));
  db.exec('BEGIN');
  for (let i = 0; i < count; i += 1) {
    const j = Math.floor(i / 2);
    const isSteady = i < steady && (i % 2 === 0 || j < window);
    const name = isSteady ? STEADY : i >= steady && i < steady + 4 ? HIDDEN : `rig-${Math.floor(i / 4)}`;
    const at = name === HIDDEN ? j % 4 : j; // In rounds of STEADY, where it must not count.
    const height = i % 2 === 0 ? from - 1 - (at % older) : from + (at % window);
    const fork = height >= from && height % 9 === 0 && chance(0.5) ? 1 : 0;
    const hash = name === HIDDEN ? `000000${hex(58)}` : `0${hex(63)}`;
    insert.run(TEST_GENESIS, name, height, roundHash(height, fork), '00'.repeat(80), hex(300), hash, between(1, 9), T0 + between(0, 10 ** 6));
  }
  db.exec('COMMIT');
  createHiddenNames(db).hide(HIDDEN, T0);
}

/** `count` blocks that were counted before. */
export function fillCounted(db, _tip, count) {
  const insert = db.prepare('INSERT INTO counted (hash) VALUES (?)');
  db.exec('BEGIN');
  for (let i = 0; i < count; i += 1) insert.run(`f${i.toString(16).padStart(63, '0')}`);
  db.exec('COMMIT');
}

/** The rows of `blocks` that anyone may see; `isRecent` when the row's round is in the window now. */
export function visibleRows(db, tip) {
  const hidden = new Set(createHiddenNames(db).list().map(({ folded }) => folded));
  return db.prepare('SELECT * FROM blocks WHERE genesis_hash = ?').all(TEST_GENESIS).filter(({ name }) => !hidden.has(foldName(name)))
    .map((row) => ({ ...row, isRecent: tip.accepts({ height: row.round_height, hash: row.round_hash }) }));
}

/**
 * The database as the server gets it, with a hook: `before(sql)` is called ahead of every
 * statement that runs. It may count, throw in place of the statement, or write elsewhere.
 */
export function watch(db) {
  const watched = { before: null, prepared: [], db: null };
  const RUNS = new Set(['run', 'get', 'all', 'iterate']);
  const PASSED_ON = new Set(['function', 'aggregate', 'isTransaction', 'isOpen', 'open', 'close']);
  const statement = (sql, real) => new Proxy(real, { get(target, key) {
    const value = target[key];
    if (typeof value !== 'function') return value;
    return (...args) => {
      if (RUNS.has(key)) watched.before?.(sql);
      return value.apply(target, args);
    };
  } });
  watched.db = new Proxy(db, { get(target, key) {
    if (key === 'prepare') return (sql) => { watched.prepared.push(sql); return statement(sql, target.prepare(sql)); };
    if (key === 'exec') return (sql) => { watched.before?.(sql); target.exec(sql); };
    if (!PASSED_ON.has(key)) throw new Error(`watch() in server/test/harness.js does not see what db.${String(key)} runs: add it there`);
    const value = target[key];
    return typeof value === 'function' ? value.bind(target) : value;
  } });
  return watched;
}

/**
 * Counts what the queries cost, without a clock: the rows they step on in any table, and the
 * names they check for visibility. Each table makes room for a view of the same name that
 * reports every row; SQLite plans the queries through it as before. Only for reading.
 */
export function countRows(db) {
  const cost = { rows: 0, names: 0 };
  db.function('count_row', { deterministic: true }, (id) => { cost.rows += 1; return id === null ? 0 : 1; });
  db.function('fold_name', { deterministic: true }, (name) => { cost.names += 1; return foldName(name); });
  db.exec('PRAGMA legacy_alter_table = ON');
  for (const table of tablesOf(db)) {
    const columns = db.prepare(`PRAGMA table_info("${table}")`).all().map(({ name }) => `"${name}"`).join(', ');
    db.exec(`ALTER TABLE "${table}" RENAME TO "${table}_rows"; CREATE VIEW "${table}" AS SELECT rowid AS rowid, ${columns} FROM "${table}_rows" WHERE count_row(rowid)`);
  }
  return async (run) => {
    Object.assign(cost, { rows: 0, names: 0 });
    const result = await run();
    return { ...cost, result };
  };
}
