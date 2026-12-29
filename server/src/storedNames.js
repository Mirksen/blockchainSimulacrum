// What the database holds under a miner name, for a person who asks what is stored about them or
// wants it deleted (web/public/privacy.html, "Your rights"). src/admin.js is the only caller.
//
// Only exactly this spelling counts: `Ada-1` and `ada-1` are two miners. Every table with a column
// `name` is asked, so that a new one is never forgotten, nor are `shares` and `proofs` of earlier
// versions, which the server no longer reads.
import { foldName } from './names.js';
import { createTransaction } from './transaction.js';

/** @typedef {import('node:sqlite').DatabaseSync} DatabaseSync */

const quoted = (/** @type {unknown} */ identifier) => `"${String(identifier).replaceAll('"', '""')}"`;

/** @type {(db: DatabaseSync) => string[]} */
export function tablesWithNames(db) {
  return db.prepare(`
    SELECT m.name FROM sqlite_master m JOIN pragma_table_info(m.name) c
    WHERE m.type = 'table' AND c.name = 'name' ORDER BY m.name
  `).all().map((row) => String(row.name));
}

/** Every row under this name, by table. @type {(db: DatabaseSync, name: string) => Record<string, object[]>} */
export function storedUnder(db, name) {
  const transaction = createTransaction(db);
  return transaction(() => Object.fromEntries(tablesWithNames(db).map((table) => [table,
    db.prepare(`SELECT * FROM ${quoted(table)} WHERE name = ?`).all(name).map((row) => ({
      ...row,
      ...(row.created_at ? { created_at: new Date(Number(row.created_at)).toISOString() } : {}),
    }))])));
}

/** Other stored names that look like this one: perhaps the person wrote theirs differently. @type {(db: DatabaseSync, name: string) => string[]} */
export function similarNames(db, name) {
  const transaction = createTransaction(db);
  const names = transaction(() => tablesWithNames(db).flatMap((table) => db.prepare(`SELECT DISTINCT name FROM ${quoted(table)}`).all().map((row) => String(row.name))));
  const folded = foldName(name);
  return [...new Set(names)].filter((other) => other !== name && foldName(other) === folded).sort();
}

/**
 * Deletes every row under this name, and its bytes from the files of the database. A deleted row
 * otherwise stays readable there: SQLite only marks its place as free, and the write-ahead log
 * keeps the pages from before. The hashes in `counted` stay. They hold no name, and without them a
 * browser that sends an old block again would put the name back on the board.
 * @param {DatabaseSync} db
 * @param {string} name
 * @returns {{ deleted: Record<string, number>, isLogEmpty: boolean }}  `isLogEmpty` is false when
 *   someone was reading for longer than the busy timeout; then call this again.
 */
export function deleteName(db, name) {
  const transaction = createTransaction(db);
  db.exec('PRAGMA secure_delete = ON');
  // Read before the transaction: one that starts with a read cannot wait for the server's write.
  const tables = tablesWithNames(db);
  const deleted = transaction(() => Object.fromEntries(tables.map((table) => [table,
    Number(db.prepare(`DELETE FROM ${quoted(table)} WHERE name = ?`).run(name).changes)])));
  return { deleted, isLogEmpty: db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get()?.busy === 0 };
}
