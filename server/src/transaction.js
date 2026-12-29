/**
 * Synchronous only: keeps a multi-query read on one snapshot, or commits writes that belong
 * together. SQLite may already have rolled back after an I/O error.
 * @param {import('node:sqlite').DatabaseSync} db
 */
export function createTransaction(db) {
  /** @type {<T>(run: () => T) => T} */
  function transaction(run) {
    db.exec('BEGIN');
    try {
      const result = run();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
  }
  return transaction;
}
