const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

function runDemo(transactions, { tamperTry = true, audit = true } = {}) {
  const options = {
    participants: ['Alice', 'Bob'], miners: ['Bob'], startingBalance: 10,
    miningDifficulty: 0, blockReward: 4, halvingEvent: 10,
    transactions, tamperTry, audit,
  };
  return spawnSync(process.execPath, ['-e', `
    Object.assign(require('./config'), JSON.parse(process.argv[1]));
    require('./main');
  `, JSON.stringify(options)], { cwd: __dirname, encoding: 'utf8', timeout: 10000 });
}

function payment(amount, reference) {
  return ['Alice', 'Alice', 'Bob', amount, 0, reference];
}

function amounts(output) {
  return [...output.matchAll(/"amount":\s*([^,}\s]+)/g)].map(match => Number(match[1]));
}

test('tampering changes even a two-coin payment and breaks both audits', () => {
  const result = runDemo([[payment(2, 'first')]]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(amounts(result.stdout), [3, 4]);
  assert.match(result.stdout, /All transactions valid: false/);
  assert.match(result.stdout, /All blocks valid: false/);
});

test('only the first signed payment changes after a reward-only block', () => {
  const result = runDemo([[], [payment(1, 'first'), payment(5, 'second')]]);
  assert.equal(result.status, 0, result.stderr);
  // A changed reward can also fail both aggregate checks. Check each entry.
  assert.deepEqual(amounts(result.stdout), [4, 2, 5, 4]);
  assert.deepEqual(result.stdout.match(/^Block .*; Transaction; .*$/gm), [
    'Block 1; Transaction; 0; true',
    'Block 2; Transaction; 0; false',
    'Block 2; Transaction; 1; true',
    'Block 2; Transaction; 2; true',
  ]);
});

for (const transactions of [[], [[], []]]) {
  test(`tampering requires a payment with ${transactions.length} empty blocks`, () => {
    const result = runDemo(transactions);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Error: tamperTry requires at least one payment/);
    assert.doesNotMatch(result.stdout, /All (transactions|blocks) valid:/);
  });
}

test('the demo still reports tampering without the detailed audit', () => {
  const result = runDemo([[payment(1, 'first')]], { audit: false });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /All transactions valid: false/);
  assert.match(result.stdout, /All blocks valid: false/);
});

test('disabling tampering leaves payments and rewards intact', () => {
  const result = runDemo([[], [payment(2, 'first')]], { tamperTry: false });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(amounts(result.stdout), [4, 2, 4]);
  assert.match(result.stdout, /All transactions valid: true/);
  assert.match(result.stdout, /All blocks valid: true/);
});
