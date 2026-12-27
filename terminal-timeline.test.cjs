const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

function runDemo(timeline, participants = ['Alice', 'Bob', 'Carol', 'Miner'], miners = ['Miner']) {
  // Each example runs the real entry point with a fresh config and ledger.
  return spawnSync(process.execPath, ['-e', `
    const config = require('./config');
    config.miningDifficulty = 0;
    config.audit = true;
    config.startingBalance = 10;
    config.blockReward = 3.125;
    config.halvingEvent = 2;
    config.participants = ${JSON.stringify(participants)};
    config.miners = ${JSON.stringify(miners)};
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

test('the first configured miner earns the subsidy and fees regardless of participant order', () => {
  const result = runDemo("[[], [['Alice', 'Alice', 'Bob', 1, 0.25, 'fee']]]",
    ['Alice', 'Bob'], ['Bob', 'Alice']);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual([...result.stdout.matchAll(/^(\S+) is mining a block/gm)].map(m => m[1]), ['Bob', 'Bob']);
  const balances = result.stdout.split('USER BALANCES').at(-1);
  assert.match(balances, /Alice : 8\.75\s/);
  // 10 starting coins + 1 received + 3.125 and 1.5625 in subsidies + 0.25 fee.
  assert.match(balances, /Bob : 15\.9375\s/);
  assert.match(result.stdout, /All transactions valid: true/);
  assert.match(result.stdout, /All blocks valid: true/);
});

for (const [field, participants, miners] of [
  ['participants', 'AB', ['B']],
  ['miners', ['A', 'B', 'AB'], 'AB'],
]) {
  test(`reject a string in config.${field} before its letters can earn rewards`, () => {
    const result = runDemo('[[]]', participants, miners);
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.stderr.includes(`config.${field} must be an array`), result.stderr);
    assert.doesNotMatch(result.stdout, /Miner enabled|Block mined/);
  });
}
