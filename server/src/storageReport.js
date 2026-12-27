import { statfsSync } from 'node:fs';

// Private log heartbeat. A successful read alone cannot establish write availability.
/**
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string} path
 * @param {Pick<import('./bitcoinTip.js').Tip, 'round' | 'lastRefresh'>} tip
 * @param {(path: string) => { bavail: number, bsize: number }} [statfs]
 */
export function storageReport(db, path, tip, statfs = statfsSync) {
  let database = 'unavailable';
  /** @type {number | null} */
  let freeBytes = null;
  try {
    db.prepare('SELECT 1 FROM blocks LIMIT 1').get();
    database = db.prepare('PRAGMA query_only').get()?.query_only ? 'query_only' : 'readable';
  } catch { /* The next heartbeat tries again. */ }
  try {
    const { bavail, bsize } = statfs(path);
    freeBytes = bavail * bsize;
  } catch { /* Unknown is distinct from an empty volume. */ }
  return {
    event: 'leaderboard_storage', database, freeBytes,
    hasRound: tip.round() !== null, lastRefreshMs: tip.lastRefresh(),
  };
}
