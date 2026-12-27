import { testRule } from './testRule.js';

const STATEMENTS = `
  const insertBlock = db.prepare('INSERT INTO blocks (name) VALUES (?)');
  const countBlock = db.prepare('UPDATE blocks SET proofs = proofs + 1 WHERE name = ?');
  const dropWorst = db.prepare(\`DELETE FROM blocks WHERE rowid = (SELECT rowid FROM blocks ORDER BY \${ORDER} LIMIT 1)\`);
  const countBlocks = db.prepare('SELECT COUNT(*) AS total FROM blocks');
  const selectRank = db.prepare(\`WITH mine AS (SELECT hash FROM blocks) SELECT 1 FROM mine\`);
  const selectRows = db.prepare('SELECT * FROM blocks WHERE name = ?');
  const ownWrites = db.prepare('SELECT total_changes() AS n');
  const otherWrites = db.prepare('PRAGMA data_version');
  function transaction(run) { db.exec('BEGIN'); try { const result = run(); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } }
`;
const only = (code) => STATEMENTS + code;

testRule('statements-in-transaction', {
  good: [
    only(`function trimBlocks() { if (countBlocks.get().total > limit) dropWorst.run(); }
      function record(name, stored) {
        if (!stored) transaction(() => { insertBlock.run(name); trimBlocks(); });
        else countBlock.run(name);
      }`),
    // Only one of the two writes ever runs.
    only('function record(name, stored) { if (stored) { countBlock.run(name); return; } insertBlock.run(name); }'),
    // Covered, because every call is inside transaction().
    only(`function profile(name) { return { rows: selectRows.all(name), rank: selectRank.get(name) }; }
      function handle(name) { send(transaction(() => profile(name))); }`),
    // Neither statement reads a table.
    only('function key() { return [ownWrites.get().n, otherWrites.get().data_version].join(); }'),
    only('const list = (name) => selectRows.all(name).map((row) => ({ ...row }));'),
    "db.exec('PRAGMA journal_mode = WAL'); db.exec('CREATE TABLE IF NOT EXISTS blocks (name TEXT)');",
  ],
  bad: [
    // app.js: a failed eviction left the new row, and the retry was a duplicate.
    { code: only(`function trimBlocks() { if (countBlocks.get().total > limit) dropWorst.run(); }
      async function handleShare(req, res) {
        const name = await read(req);
        if (!known(name)) { insertBlock.run(name); trimBlocks(); } else countBlock.run(name);
        send(res, 200);
      }`), errors: [{ messageId: 'writes' }] },
    // app.js: a name hidden by the operator in between split one profile over two states.
    { code: only(`function handleMiner(name, res) {
        const rows = selectRows.all(name);
        const rankIn = (scope) => selectRank.get(scope, name)?.place ?? null;
        send(res, 200, { rows, rank: { window: rankIn(1), allTime: rankIn(null) } });
      }`), errors: [{ messageId: 'reads' }] },
    // app.js: both lists of the board came from the same helper, one statement each.
    { code: only(`const leaderboardRows = (scope) => selectRows.all(scope).map((row) => row.name);
      function handleLeaderboard(res) { send(res, { recent: leaderboardRows(1), allTime: leaderboardRows(null) }); }`), errors: [{ messageId: 'reads' }] },
    { code: only('function addAll(names) { for (const name of names) insertBlock.run(name); }'), errors: [{ messageId: 'writes' }] },
    { code: only('const addAll = (names) => names.forEach((name) => insertBlock.run(name));'), errors: [{ messageId: 'writes' }] },
    { code: only("function move(name) { db.exec('BEGIN'); insertBlock.run(name); db.exec('COMMIT'); }"), errors: [{ messageId: 'helper' }] },
    { code: only('function save(name) { return transaction(async () => { await check(name); insertBlock.run(name); }); }'), errors: [{ messageId: 'async' }] },
  ],
});
