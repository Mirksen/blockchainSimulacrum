const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

function runDemo(timeline) {
  // Each example runs the real entry point with a fresh config and ledger.
  return spawnSync(process.execPath, ['-e', `
    const config = require('./config');
    config.miningDifficulty = 0;
    config.audit = true;
    config.startingBalance = 10;
    config.participants = ['Alice', 'Bob', 'Carol', 'Miner'];
    config.miners = ['Miner'];
    const a = ['Alice', 'Alice', 'Bob', 1, 0, 'first'];
    const b = ['Bob', 'Bob', 'Carol', 2, 0, 'second'];
    config.transactions = ${timeline};
    require('./main');
  `], { cwd: __dirname, encoding: 'utf8', timeout: 10000 });
}

test('only indexed payments enter each block, including after an empty block', () => {
  const result = runDemo('[[], Object.assign([a], { note: b }), [b]]');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(
    [...result.stdout.matchAll(/"referenceNumber": "([^"]+)"/g)].map(match => match[1]),
    ['Mining Compensation', 'first', 'Mining Compensation', 'second', 'Mining Compensation'],
  );
  const balances = result.stdout.split('USER BALANCES').at(-1);
  assert.match(balances, /Alice : 9\s/);
  assert.match(balances, /Bob : 9\s/);
  assert.match(balances, /Carol : 12\s/);
  assert.match(result.stdout, /All transactions valid: true/);
  assert.match(result.stdout, /All blocks valid: true/);
});

for (const [timeline, location] of [
  ["''", 'config.transactions'],
  ['[[a], null]', 'config.transactions[1]'],
  ['[[a], , [b]]', 'config.transactions[1]'],
  ['[[a], {}]', 'config.transactions[1]'],
  ['[[a, , b]]', 'config.transactions[0][1]'],
  ['[[a], [null]]', 'config.transactions[1][0]'],
  ['[[a], [b.slice(0, 5)]]', 'config.transactions[1][0]'],
  ['[[[...a, ...b]]]', 'config.transactions[0][0]'],
  ['[[a], [[...b.slice(0, 5), undefined]]]', 'config.transactions[1][0]'],
]) {
  test(`reject malformed timeline ${timeline} before the first block`, () => {
    const result = runDemo(timeline);
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.stderr.includes(`Error: ${location} must be`), result.stderr);
    assert.doesNotMatch(result.stdout, /NEW TRANSACTION|Block mined|AUDIT/);
  });
}
