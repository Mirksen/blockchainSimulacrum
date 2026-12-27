const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

// Read the CLI settings in a fresh process without mining at high difficulties.
function settings(input) {
  return spawnSync(process.execPath, [
    '-p', "require('./config').miningDifficulty", '--', 'main.js', input,
  ], { cwd: __dirname, encoding: 'utf8', timeout: 5000 });
}

for (const input of ['1.0000000000000001', '0.99999999999999999', '64.000000000000001',
  '6.4000000000000001e1', '1e-500', '-1e-500']) {
  test(`reject a fractional difficulty even when it rounds to an integer: ${input}`, () => {
    const result = settings(input);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Error: Mining difficulty must be an integer/);
  });
}

test('exact integer settings still work across decimal points, exponents and bases', () => {
  for (const [input, expected] of [['0', 0], [' +003.00 ', 3], ['.1e1', 1], ['640e-1', 64],
    ['0e-500', 0], ['0x1e', 30], ['0b11', 3], ['0o10', 8]]) {
    const result = settings(input);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), String(expected), input);
  }
});
