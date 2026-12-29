import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHiddenNames } from '../src/names.js';
import {
  contentOf, countOf, countRows, EXPORTS, FILL, fillBlocks, GETS, HIDDEN, longTip, newClient, OPERATOR_TABLES, pathsInCode, ROUTES,
  send, sendRaw, share, STEADY, tablesOf, visibleRows, watch,
} from './harness.js';
import { startServer, T0 } from './helpers.js';
import { seeded } from './random.js';

// What must hold for every route, table and statement of the server, not only for the cases
// that once broke. It stands for these breakages: a table without a limit could fill the
// disk, and so could a table with a limit when its rows were large; one request for the
// leaderboard, a profile or a short history ranked the whole table and held up everyone else; a repeated request ranked it again; a request path starting with
// // ended in a 500; one answer mixed two states of the database; a failed eviction left
// half a write behind, and the retry was a duplicate; totals covered only the rows shown.
//
// The routes come from the server's code and the tables from its schema. A new one fails
// here until harness.js has requests for it. Nothing is timed: rows and calls are counted.

const { MAX_BLOCKS } = EXPORTS;
/** What an answer may cost that does not have to go over the whole table. */
const SMALL = MAX_BLOCKS / 4;
const nameLists = { blocked: ['badword'], reserved: ['operator'] };
const writesTo = (sql) => /^\s*(?:INSERT\s+(?:OR\s+\w+\s+)?INTO|REPLACE\s+INTO|UPDATE(?:\s+OR\s+\w+)?|DELETE\s+FROM)\s+"?(\w+)/i.exec(sql)?.[1] ?? null;

async function onFile(run) {
  const dir = await mkdtemp(path.join(tmpdir(), 'invariants-'));
  const file = path.join(dir, 'board.sqlite');
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = OFF');
  const other = new DatabaseSync(file);
  try {
    await run(db, other);
  } finally {
    other.close();
    db.close();
    await rm(dir, { recursive: true });
  }
}

test('harness.js knows every route and every table of the server', async () => {
  const known = Object.keys(ROUTES).sort();
  assert.deepEqual(pathsInCode(), known, 'give the new route its requests in ROUTES of server/test/harness.js');
  assert.ok(known.length >= 6);
  const srv = await startServer({ tip: longTip() });
  try {
    for (const route of known) {
      for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
        const { status } = await send(srv, { path: route, method, body: method === 'GET' ? undefined : {} });
        const { gets, writes, flood } = ROUTES[route];
        const isDescribed = method === 'GET' ? gets.length > 0 : method === 'POST' && Boolean(writes && flood);
        assert.equal(status !== 405, isDescribed, `${method} ${route} answers ${status}: ROUTES in server/test/harness.js says otherwise`);
      }
    }
    for (const { path: target, passes = 0, why } of GETS) {
      assert.ok(passes === 0 || (passes <= 3 && why), `${target}: say why it needs ${passes} passes; more than three are too many`);
    }
    for (const table of tablesOf(srv.db)) {
      if (OPERATOR_TABLES.includes(table)) continue;
      assert.ok(FILL[table], `add a way to fill the table ${table} to FILL in server/test/harness.js`);
      assert.ok(Number.isSafeInteger(EXPORTS[`MAX_${table.toUpperCase()}`]), `the server must export MAX_${table.toUpperCase()}, the most rows ${table} may hold`);
    }
  } finally {
    await srv.close();
  }
});

describe('with every table filled to its limit', () => {
  let srv;
  const filled = async () => {
    const full = await startServer({ tip: longTip(), nameLists });
    for (const [table, fill] of Object.entries(FILL)) fill(full.db, full.tip, EXPORTS[`MAX_${table.toUpperCase()}`]);
    return full;
  };
  before(async () => { srv = await filled(); });
  after(() => srv.close());

  test('a flood of accepted requests to every writing route keeps every table within its limit', async () => {
    const flooded = await filled();
    try {
      const { db } = flooded;
      const start = Object.fromEntries(tablesOf(db).map((table) => [table, countOf(db, table)]));
      const changes = db.prepare('SELECT total_changes() AS n');
      const flooding = new Set();
      for (const [route, { flood }] of Object.entries(ROUTES)) {
        for (let i = 0; flood && i < 60; i += 1) {
          const earlier = changes.get().n;
          assert.equal((await send(flooded, flood(flooded, i))).status, 200, `${route}, request ${i + 1} of the flood`);
          assert.ok(changes.get().n > earlier, `${route}: the flood must store something`);
          for (const table of tablesOf(db)) {
            const rows = countOf(db, table);
            const limit = OPERATOR_TABLES.includes(table) ? start[table] : EXPORTS[`MAX_${table.toUpperCase()}`];
            assert.ok(rows <= limit, `${table} holds ${rows} rows after ${i + 1} requests to ${route}; its limit is ${limit}`);
          }
          flooding.add(route);
        }
      }
      assert.ok(flooding.size >= 1, 'no route was flooded');
      assert.equal(countOf(db, 'blocks'), MAX_BLOCKS, 'rows of the usual size must reach the limit in rows, not the one in bytes');
    } finally {
      await flooded.close();
    }
  });

  test('every total counts all visible rows, also those a list leaves out', async () => {
    const rows = visibleRows(srv.db, srv.tip);
    assert.ok(rows.length > MAX_BLOCKS * 0.9);
    assert.ok(rows.some((row) => !row.isRecent && row.round_height >= srv.tip.windowStart()), 'some rows belong to a round that Bitcoin replaced');
    const cut = new Set();
    let compared = 0;
    for (const { route, path: target } of GETS) {
      const { status, body } = await send(srv, { path: target });
      assert.ok(!JSON.stringify(body).includes(HIDDEN), `${target} shows a name the operator hid`);
      const hasList = (value) => value !== null && typeof value === 'object' &&
        ((Array.isArray(value) && value.length > 0 && typeof value[0] === 'object') || Object.values(value).some(hasList));
      const { totals: totalsOf } = ROUTES[route];
      assert.ok(totalsOf || !hasList(body), `${target} lists rows: add totals() for ${route} to server/test/harness.js`);
      if (!totalsOf || status !== 200) continue;
      const { totals, lists } = totalsOf(body, rows, srv.tip);
      for (const [what, shown, counted] of totals) assert.equal(shown, counted, `${target}: ${what}`);
      compared += totals.length;
      if (lists.some(([shown, all]) => shown < all)) cut.add(route);
    }
    assert.deepEqual([...cut], Object.keys(ROUTES).filter((route) => ROUTES[route].totals), 'each list must be shorter than what it counts');
    assert.ok(compared >= 80, `only ${compared} totals compared`);
  });

  test('a board of few names behind a full history goes over the table once at most', async () => {
    const quiet = await startServer({ tip: longTip(), nameLists });
    try {
      fillBlocks(quiet.db, quiet.tip, MAX_BLOCKS);
      // A day after a flood: every row is finished and better than the three blocks since then.
      quiet.db.prepare("UPDATE blocks SET round_height = round_height - 1000, hash = '00' || substr(hash, 3) WHERE round_height >= ?").run(quiet.tip.windowStart());
      const fresh = ['late-rig-a', 'late-rig-b', 'late-rig-c'];
      for (const name of fresh) assert.equal((await send(quiet, share(quiet, name, { exact: 1 }))).status, 200);
      const { rows, names, result } = await countRows(quiet.db)(() => send(quiet, { path: '/api/leaderboard' }));
      assert.deepEqual(result.body.recent.rows.map(({ name }) => name).sort(), fresh);
      assert.equal(result.body.allTime.length, EXPORTS.LEADERBOARD_SIZE);
      assert.ok(rows <= MAX_BLOCKS + SMALL, `stepped on ${rows} rows of a table with ${MAX_BLOCKS}`);
      assert.ok(names <= SMALL, `checked ${names} names for visibility`);
    } finally {
      await quiet.close();
    }
  });

  test('a block of the window leaves the finished rounds as they were, so nobody reads them again', async () => {
    const db = new DatabaseSync(':memory:');
    const watched = watch(db);
    const calm = await startServer({ db: watched.db, tip: longTip(), nameLists });
    try {
      fillBlocks(db, calm.tip, 400);
      const before = await send(calm, { path: '/api/rounds' });
      assert.ok(before.body.rounds.length > 0);
      for (const request of [share(calm, 'calm-rig', { exact: 1 }), share(calm, 'calm-rig', { min: 2 }), share(calm, 'calm-rig', { exact: 1, start: 10 ** 6 })]) {
        assert.equal((await send(calm, request)).status, 200);
        const read = [];
        watched.before = (sql) => { if (/\bblocks\b/.test(sql)) read.push(sql); };
        assert.deepEqual(await send(calm, { path: '/api/rounds' }), before);
        watched.before = null;
        assert.deepEqual(read, []);
      }
    } finally {
      await calm.close();
      db.close();
    }
  });

  describe('counted in rows and names', () => {
    let measure;
    let names;
    before(() => {
      names = srv.db.prepare('SELECT COUNT(DISTINCT name) AS n FROM blocks').get().n;
      measure = countRows(srv.db);
    });
    /** The first request after a write: no answer kept from before is good any more. */
    const readAfterWrite = (target) => {
      srv.db.exec('UPDATE hidden_names_rows SET hidden_at = hidden_at + 1');
      return measure(() => send(srv, { path: target }));
    };

    for (const { route, path: target, passes = 0, why } of GETS) {
      test(`GET ${target} goes over the table ${passes ? `${passes} times at most: ${why}` : 'not even once'}`, async () => {
        const cost = await readAfterWrite(target);
        assert.ok(cost.result.status < 500, `${target} answers ${cost.result.status}`);
        assert.ok(cost.rows <= passes * MAX_BLOCKS + SMALL,
          `${target} stepped on ${cost.rows} rows of a table with ${MAX_BLOCKS}; a request that needs all of them says so with \`passes\` in ROUTES (${route})`);
        assert.ok(cost.names <= passes * names + SMALL, `${target} checked ${cost.names} names for visibility; there are ${names}`);
        // The counter itself works: a ranking cannot be had for nothing.
        if (passes) assert.ok(cost.rows >= MAX_BLOCKS, `${target} was not counted: ${cost.rows} rows`);
      });

      test(`a second GET ${target} without a write in between ranks nothing`, async () => {
        const { result } = await readAfterWrite(target);
        const cost = await measure(() => send(srv, { path: target }));
        assert.deepEqual(cost.result, result);
        assert.ok(cost.rows <= SMALL && cost.names <= SMALL, `${target} again stepped on ${cost.rows} rows and checked ${cost.names} names`);
      });
    }
  });
});

test('every route is limited per client, or a repeated request reads no rows at all', async () => {
  const srv = await startServer({ tip: longTip(), nameLists });
  try {
    fillBlocks(srv.db, srv.tip, 400);
    const measure = countRows(srv.db);
    const requests = [...GETS, ...Object.entries(ROUTES).filter(([, { writes }]) => writes).map(([route]) => ({ route, path: route, method: 'POST', body: {} }))];
    const most = Math.max(...Object.values(EXPORTS.RATE_LIMITS)) + 1;
    let limited = 0;
    for (const request of requests) {
      const client = newClient();
      await send(srv, request, client);
      let rows = 0;
      let refused = false;
      for (let i = 1; i < most && !refused; i += 1) {
        const cost = await measure(() => send(srv, request, client));
        refused = cost.result.status === 429;
        rows += cost.rows;
      }
      assert.ok(refused || (rows === 0 && !request.body), `${request.path} answered one client ${most} times and stepped on ${rows} rows: give it a limit in RATE_LIMITS`);
      if (refused) limited += 1;
    }
    assert.ok(limited >= 5, `only ${limited} requests met a limit`);
  } finally {
    await srv.close();
  }
});

describe('odd requests', () => {
  const PIECES = ['/', '//', '///', '/.', '/..', '/%2e%2e/', '%', '%2', '%00', '%zz', '%ff', '%E0%A4%A', '?', '??', '#', '&', '=', ':', ':99999', '@', '[', ']', '[::1',
    '\\', '*', ';', '"', '<', '{', '|', '^', '`', '+', '.', 'api', 'api/', 'miner', 'shares', 'name=', 'name=a&name=b', 'limit=', 'limit=1e1', 'limit=-1', 'limit=20',
    'constructor', '__proto__', 'http:', 'http://other.example/api/miner', 'x'.repeat(3000), '\u00e9', '\u00ff', '\u0001', ' '];
  const METHODS = [...http.METHODS, 'get', 'FOO', 'G T'];
  const ODD = [null, undefined, true, 0, -1, 1.5, 2 ** 53, 1e300, '', ' ', 'x', '\ud800', '__proto__', 'a'.repeat(1900), [], [null], [[]], {}, { height: null, hash: [] },
    { length: 64 }, { toString: 1 }, '0'.repeat(64), '0'.repeat(160), 'g'.repeat(160), '0'.repeat(161), Array(13).fill('0'.repeat(64))];

  function oddTarget({ below, chance, pick }) {
    const tail = Array.from({ length: below(5) }, () => pick(PIECES)).join('');
    if (chance(0.5)) return pick(Object.keys(ROUTES)) + tail;
    return chance(0.8) ? `/${tail}` : tail;
  }

  /** A body that no server may accept: `valid` misses the target of eight zeros, whatever else is odd about it. */
  function oddBody({ below, between, chance, hex, pick }, valid) {
    const body = structuredClone(valid);
    const field = pick(Object.keys(body));
    const kind = pick(['field', 'field', 'round', 'bytes', 'bytes', 'text', 'top', 'missing', 'deep', 'long']);
    if (kind === 'field') body[field] = pick(ODD);
    if (kind === 'round') body.round[pick(['height', 'hash'])] = pick(ODD);
    if (kind === 'missing') delete body[field];
    if (kind === 'bytes') {
      const part = pick(['header', 'coinbase']);
      const at = below(body[part].length / 2) * 2;
      body[part] = chance(0.3) ? hex(between(1, 256) * 2) : body[part].slice(0, at) + hex(2) + body[part].slice(at + 2);
      if (chance(0.3)) body.branch = Array.from({ length: between(1, 12) }, () => hex(64));
    }
    if (kind === 'top') return JSON.stringify(pick(ODD)) ?? 'undefined';
    if (kind === 'deep') return '['.repeat(1000) + ']'.repeat(chance(0.5) ? 1000 : 999);
    if (kind === 'long') return JSON.stringify({ ...body, more: 'x'.repeat(between(100, 6000)) });
    const text = JSON.stringify(body);
    return kind === 'text' ? text.slice(0, below(text.length)) + pick(['', '\u0000', '}', '\u00ff']) : text;
  }

  function oddRequest(random, valid) {
    const { chance, pick } = random;
    const method = pick(['GET', 'GET', 'POST', 'POST', 'POST', 'OPTIONS', 'HEAD', pick(METHODS)]);
    const target = method === 'POST' && chance(0.8) ? '/api/shares' : oddTarget(random);
    const headers = ['host: x', `cf-connecting-ip: ${newClient()['cf-connecting-ip']}`, 'connection: close'];
    if (chance(0.3)) headers.push(`origin: ${pick(['https://proofofwork.fyi', 'https://proofofwork.fyi', 'https://proofofwork.fyi', 'null', '', '//', '\u00e9', 'https://proofofwork.fyi, x'])}`);
    let body = '';
    if (method === 'POST' || chance(0.1)) {
      body = Buffer.from(oddBody(random, valid), 'utf8').toString('latin1');
      if (chance(0.2)) {
        headers.push('transfer-encoding: chunked');
        body = `${body.length.toString(16)}\r\n${body}\r\n0\r\n\r\n`;
        if (body.startsWith('0')) body = '0\r\n\r\n';
      } else headers.push(`content-length: ${body.length}`);
    }
    return `${method} ${target} HTTP/1.1\r\n${headers.join('\r\n')}\r\n\r\n${body}`;
  }

  async function fuzz(options, seeds, rounds, statuses) {
    // Eight zeros take 2^32 tries, so nothing here is ever accepted.
    const srv = await startServer({ tip: longTip(), nameLists, shareZeros: 8, ...options });
    try {
      fillBlocks(srv.db, srv.tip, 60);
      const content = contentOf(srv.db);
      const { body: valid } = share(srv, 'odd-rig');
      const seen = new Map();
      for (const seed of seeds) {
        const random = seeded(seed);
        for (let i = 0; i < rounds; i += 1) {
          const request = oddRequest(random, valid);
          const label = `seed ${seed}, request ${i}: ${JSON.stringify(request.length > 400 ? `${request.slice(0, 400)}…` : request)}`;
          srv.lines.length = 0;
          const { status } = await sendRaw(srv.port, request);
          assert.ok(status < 500, `${label} answered ${status}`);
          assert.ok(!srv.lines.some((line) => / 5\d\d |internal error/.test(line)), `${label} logged ${srv.lines.join(' | ')}`);
          // Only what reached the server's own code counts; Node refuses broken HTTP itself.
          if (srv.lines.length) seen.set(status, (seen.get(status) ?? 0) + 1);
        }
        assert.deepEqual(contentOf(srv.db), content, `seed ${seed} changed the database`);
      }
      for (const status of statuses) assert.ok(seen.has(status), `no odd request was answered ${status}: ${JSON.stringify([...seen])}`);
      const total = [...seen.values()].reduce((all, n) => all + n, 0);
      assert.ok(total >= seeds.length * rounds * 0.6, `only ${total} odd requests reached the server`);
    } finally {
      await srv.close();
    }
  }

  // The time limit only ends a run in which a request was never answered.
  test('never end in a 5xx and never change the database', { timeout: 60_000 }, () => fuzz({}, [1, 2, 3], 250, [200, 204, 400, 403, 404, 405, 413, 422]));

  test('neither do they where the server also sends files', { timeout: 60_000 }, async () => {
    const staticDir = await mkdtemp(path.join(tmpdir(), 'invariants-'));
    try {
      await writeFile(path.join(staticDir, 'index.html'), '<title>test</title>');
      await fuzz({ staticDir }, [4, 5], 150, [200, 400, 404, 405]);
    } finally {
      await rm(staticDir, { recursive: true });
    }
  });

  test('a client that hangs up in the middle of its request is not an error of the server', { timeout: 10_000 }, async () => {
    const srv = await startServer({ tip: longTip(), nameLists });
    try {
      const text = JSON.stringify(share(srv, 'cut-rig').body);
      for (const [route, { writes }] of Object.entries(ROUTES)) {
        for (const sent of writes ? [0, 1, 200] : []) {
          srv.lines.length = 0;
          await sendRaw(srv.port, `POST ${route} HTTP/1.1\r\nhost: x\r\ncontent-length: ${text.length}\r\n\r\n${text.slice(0, sent)}`, { cut: true });
          while (!srv.lines.some((line) => line.includes(` POST ${route} `))) await new Promise((resolve) => setImmediate(resolve));
          assert.deepEqual(srv.lines.filter((line) => / 5\d\d |internal error/.test(line)), [], `${route}: the client hung up after ${sent} of ${text.length} bytes`);
        }
      }
      assert.deepEqual(contentOf(srv.db).blocks, []);
    } finally {
      await srv.close();
    }
  });
});

test('a failure at any statement of a write changes nothing, and the same request succeeds afterwards', async () => {
  const ran = new Set();
  const prepared = new Set();
  let failures = 0;
  for (const [route, { writes = {} }] of Object.entries(ROUTES)) {
    for (const [name, { after: earlier, request }] of Object.entries(writes)) {
      const label = `${route}, ${name}`;
      let done = null;
      for (let failAt = 0; done === null || failAt <= done.statements; failAt += 1) {
        const db = new DatabaseSync(':memory:');
        const watched = watch(db);
        const srv = await startServer({ db: watched.db, tip: longTip(), nameLists, maxBlocks: 2 });
        try {
          watched.prepared.forEach((sql) => prepared.add(sql));
          for (const step of earlier) assert.equal((await send(srv, step(srv))).status, 200, `${label}: what comes before it`);
          const content = contentOf(db);
          const wanted = request(srv);
          let statements = 0;
          let failed = '';
          watched.before = (sql) => {
            statements += 1;
            if (writesTo(sql)) ran.add(sql);
            if (statements === failAt) { failed = sql.trim(); throw Object.assign(new Error('synthetic failure'), { code: 'ERR_SQLITE_ERROR' }); }
          };
          const answer = await send(srv, wanted);
          watched.before = null;
          if (failAt === 0) {
            assert.equal(answer.status, 200, label);
            done = { statements, content: contentOf(db) };
            assert.notDeepEqual(done.content, content, `${label}: this case must store something`);
            continue;
          }
          const where = `${label}: statement ${failAt} of ${done.statements} failed (${failed})`;
          assert.equal(answer.status, 500, where);
          assert.equal(db.isTransaction, false, `${where} and left a transaction open`);
          assert.deepEqual(contentOf(db), content, `${where} and left a part of the write behind`);
          assert.equal((await send(srv, wanted)).status, 200, `${where} and the same request was refused afterwards`);
          assert.deepEqual(contentOf(db), done.content, `${where} and the retry stored something else`);
          failures += 1;
        } finally {
          await srv.close();
          db.close();
        }
      }
    }
  }
  const missed = [...prepared].filter((sql) => writesTo(sql) && !OPERATOR_TABLES.includes(writesTo(sql)) && !ran.has(sql));
  assert.deepEqual(missed, [], 'no case under `writes` in server/test/harness.js runs these statements');
  assert.ok(ran.size >= 4 && failures >= 16, `only ${ran.size} writing statements and ${failures} failures`);
});

describe('while another process writes', () => {
  const RIVAL = 'rival-rig';
  /** A change that shows in every list, total and rank: all counts grow, and a leader goes. */
  function change(other, on) {
    other.exec('BEGIN IMMEDIATE');
    other.prepare('UPDATE blocks SET proofs = proofs + ?').run(on ? 1 : -1);
    createHiddenNames(other)[on ? 'hide' : 'unhide'](RIVAL, T0);
    other.exec('COMMIT');
  }

  test('each answer shows the database before or after a change, never half of it, and the next one is up to date', () => onFile(async (db, other) => {
    const watched = watch(db);
    const srv = await startServer({ db: watched.db, tip: longTip(), nameLists });
    try {
      fillBlocks(db, srv.tip, 300);
      db.prepare("UPDATE blocks SET name = ?, hash = '00000' || substr(hash, 6) WHERE name = 'rig-70'").run(RIVAL);
      const changing = new Set();
      let moments = 0;
      for (const { route, path: target } of GETS) {
        const read = async () => JSON.stringify(await send(srv, { path: target }));
        const old = await read();
        change(other, true);
        const now = await read();
        change(other, false);
        assert.equal(await read(), old, `${target}: the change was taken back`);
        if (now !== old) changing.add(route);
        for (let moment = 1, last = 0; moment === 1 || moment <= last; moment += 1) {
          // Another write first, so that the answer has to be worked out again.
          other.exec('UPDATE hidden_names SET hidden_at = hidden_at + 1');
          let statements = 0;
          let sqlAt = '';
          watched.before = (sql) => {
            statements += 1;
            if (statements === moment) { sqlAt = sql.trim().split('\n')[0]; change(other, true); }
          };
          const answer = await read();
          watched.before = null;
          last = statements;
          if (last === 0) break;
          const where = `${target}: changed before statement ${moment} of ${last} (${sqlAt})`;
          assert.ok(answer === old || answer === now, `${where}, the answer mixes both states`);
          assert.equal(await read(), now, `${where}, the next answer is out of date`);
          change(other, false);
          moments += 1;
        }
      }
      assert.deepEqual([...changing], Object.keys(ROUTES).filter((route) => ROUTES[route].totals), 'the change must show in every route that lists rows');
      assert.ok(moments >= 20, `only ${moments} moments tried`);
    } finally {
      await srv.close();
    }
  }));

  for (const [size, maxBlocks] of /** @type {const} */ ([['a table with room', undefined], ['a full table', 60]])) test(`after any series of blocks, rounds and hidden names every answer is the one a new server gives, with ${size}`, () => onFile(async (db, other) => {
    const tip = longTip(6);
    const srv = await startServer({ db, tip, nameLists, maxBlocks });
    const hidden = createHiddenNames(other);
    const changed = new Map(GETS.map(({ path: target }) => [target, 0]));
    const names = [STEADY, HIDDEN, 'one-rig', 'two-rig'];
    try {
      fillBlocks(db, tip, 60);
      const last = new Map();
      for (const seed of [21, 22]) {
        const { between, hex, pick } = seeded(seed);
        for (let step = 1; step <= 30; step += 1) {
          const event = pick(['block', 'block', 'block', 'advance', 'replace', 'hide', 'unhide']);
          const label = `seed ${seed}, step ${step} (${event})`;
          srv.clock.t += 1000;
          const { height } = tip.round();
          if (event === 'block') await send(srv, share(srv, pick(names), { start: between(0, 10 ** 6) }));
          if (event === 'advance') tip.advance({ height: height + 1, hash: hex(64) });
          if (event === 'replace') tip.advance({ height, hash: hex(64) });
          if (event === 'hide') hidden.hide(pick(names), T0);
          if (event === 'unhide') names.forEach(hidden.unhide);
          const fresh = await startServer({ db, tip, nameLists, maxBlocks, startAt: srv.clock.t });
          try {
            for (const { path: target } of GETS) {
              const answer = await send(srv, { path: target });
              assert.deepEqual(answer, await send(fresh, { path: target }), `${label}: ${target} is out of date`);
              const text = JSON.stringify(answer);
              if (last.has(target) && last.get(target) !== text) changed.set(target, changed.get(target) + 1);
              last.set(target, text);
            }
          } finally {
            await fresh.close();
          }
        }
      }
      const still = GETS.filter(({ route, path: target }) => ROUTES[route].totals && !target.includes('nobody') && changed.get(target) < 5);
      assert.deepEqual(still, [], `these answers hardly ever changed: ${JSON.stringify([...changed])}`);
    } finally {
      await srv.close();
    }
  }));
});
