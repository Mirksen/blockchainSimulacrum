import assert from 'node:assert/strict';
import { test } from 'node:test';
import { storageReport } from '../src/storageReport.js';
import { startServer, prove } from './helpers.js';

test('report distinguishes no round, read-only and unavailable storage even with green liveness', async () => {
  const srv = await startServer();
  const tip = { ...srv.tip, lastRefresh: () => 123 };
  const report = () => storageReport(srv.db, 'unused', tip, () => ({ bavail: 6, bsize: 1024 }));
  try {
    assert.deepEqual(report(), { event: 'leaderboard_storage', database: 'readable', freeBytes: 6144, hasRound: true, lastRefreshMs: 123 });
    assert.equal(storageReport(srv.db, 'unused', tip, () => { throw Error(); }).freeBytes, null);
    assert.equal((await prove(srv, 'test-miner')).res.status, 200);
    srv.db.exec('PRAGMA query_only=ON');
    assert.equal(report().database, 'query_only');
    assert.equal((await prove(srv, 'other-miner')).res.status, 500);
    assert.ok(srv.lines.some(line => line.endsWith('internal error: sqlite')));
    assert.ok(srv.lines.some(line => line.endsWith('POST /api/shares 500 0ms')));
    srv.tip.state.current = null;
    assert.equal(report().hasRound, false);
    srv.db.close();
    assert.equal(report().database, 'unavailable');
    const health = await fetch(srv.base + '/api/health');
    assert.equal((await health.json()).ok, true);
    await fetch(srv.base + '/unknown-private-value?name=test-miner');
    assert.ok(srv.lines.at(-1).endsWith('GET /other 404 0ms'));
    assert.doesNotMatch(srv.lines.join(' '), /unknown-private-value|test-miner|other-miner/);
  } finally { await srv.close(); }
});
