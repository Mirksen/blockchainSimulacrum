const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

function run(...args) {
  return spawnSync(process.execPath, args, { cwd: __dirname, encoding: 'utf8', timeout: 5000 });
}

test('help explains both arguments and exits before the simulation starts', () => {
  for (const flag of ['--help', '-h']) {
    const result = run('main.js', flag);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    assert.match(result.stdout, /^Usage: node main\.js \[difficulty\] \[log\]/);
    assert.match(result.stdout, /0 to 64 \(default 3\)/);
    assert.match(result.stdout, /true, false, 1 or 0 \(default false\)/);
    assert.match(result.stdout, /Example: node main\.js 3 true/);
    assert.doesNotMatch(result.stdout, /Block mined|AUDIT|MINING LOG/);
  }
});

test('bad options print the relevant error and the same help on stderr', () => {
  const help = run('main.js', '--help').stdout;
  for (const [args, reason] of [
    [['1.5'], 'Mining difficulty must be an integer between 0 and 64.'],
    [['0', 'yes'], 'Mining log must be true, false, 1 or 0.'],
  ]) {
    const result = run('main.js', ...args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, reason + '\n' + help);
  }
});

test('a programming error keeps its stack and does not print CLI help', () => {
  const result = run('-e', "require('./config').transactions = null; require('./main')");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /config.transactions must be an array of blocks\./);
  assert.match(result.stderr, /\bat .+main\.js:\d+/);
  assert.doesNotMatch(result.stderr, /Usage:/);
});
