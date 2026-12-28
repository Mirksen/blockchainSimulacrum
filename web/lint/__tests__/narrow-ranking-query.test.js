import { testRule } from './testRule.js';

const prepare = (sql) => `db.prepare(\`${sql}\`);`;

testRule('narrow-ranking-query', {
  good: [
    // Keys only, one named window for the place and the total, wide rows for the winners.
    prepare(`WITH ranked AS (
      SELECT rowid AS id, name, ROW_NUMBER() OVER by_name AS rn, SUM(proofs) OVER by_name AS total
      FROM blocks WHERE genesis_hash = ?1 AND \${IN_SCOPE}
      WINDOW by_name AS (PARTITION BY name ORDER BY hash ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)
    ) SELECT * FROM ranked JOIN blocks ON blocks.rowid = ranked.id WHERE rn = 1`),
    "db.prepare('SELECT COUNT(*) OVER (PARTITION BY name) AS n, name FROM blocks')",
    "db.prepare('SELECT * FROM blocks WHERE name = ?')",
    "db.prepare('SELECT proofs * 2 AS twice, ROW_NUMBER() OVER (ORDER BY hash) FROM blocks')",
    "say('the week is over (at last), select * from the menu')",
  ],
  bad: [
    // app.js: four seconds for a leaderboard with 20,000 rows.
    { code: prepare(`WITH scoped AS (SELECT * FROM blocks WHERE genesis_hash = ?1), ranked AS (
      SELECT *, ROW_NUMBER() OVER (PARTITION BY name ORDER BY hash ASC, created_at ASC) AS rn,
             SUM(proofs) OVER (PARTITION BY name) AS total
      FROM scoped
    ) SELECT name, total FROM ranked WHERE rn = 1`), errors: 2 },
    // The round history ranked whole rows with a second window for the counts.
    { code: prepare(`WITH finished AS (
      SELECT *, ROW_NUMBER() OVER (PARTITION BY round_height, round_hash ORDER BY hash, created_at, name) AS place,
        SUM(proofs) OVER (PARTITION BY round_height, round_hash) AS total
      FROM blocks WHERE \${NOT_HIDDEN}
    ) SELECT * FROM finished WHERE place = 1`), errors: 2 },
    "db.prepare('SELECT blocks.*, RANK() OVER (ORDER BY hash) AS place FROM blocks')",
    "db.prepare('SELECT name, RANK() OVER by_hash AS a, SUM(proofs) OVER by_name AS b FROM blocks WINDOW by_hash AS (ORDER BY hash), by_name AS (PARTITION BY name)')",
  ],
});
