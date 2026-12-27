const test = require('node:test');
const assert = require('node:assert/strict');
const { Blockchain } = require('./blockchain');
const config = require('./config');

function ledger(t, start, subsidy) {
  t.mock.method(console, 'log', () => {});
  config.startingBalance = start;
  const chain = new Blockchain('Demo', 0, subsidy, 2);
  chain.addParticipants('Sender', 'Receiver', 'Miner');
  chain.setMiner('Miner');
  return chain;
}

test('a large subsidy plus 19 units survives validation and spending', (t) => {
  const chain = ledger(t, 10, 40000000);
  chain.createTx('Sender', 'Sender', 'Receiver', 1, 0.00000019, 'fee');
  chain.mineNextBlock();
  assert.equal(chain.areTxValid(), true);
  assert.equal(chain.blockArray[1].transactions.at(-1).amount, 40000000.00000019);
  const miner = chain.participant('Miner').publicKey;
  assert.equal(chain.calculateBalance(miner), 40000010.00000019);
  chain.createTx('Miner', 'Miner', 'Sender', 40000010.00000019, 0, 'all');
  assert.throws(() => chain.createTx('Miner', 'Miner', 'Sender', 1e-8, 0, 'extra'), /funds/);
  chain.setMiner('Receiver');
  chain.miningProcess(chain.participant('Receiver').publicKey);
  assert.equal(chain.calculateBalance(miner), 0);
  assert.equal(chain.areTxValid(), true);
});

for (const [field, start, reward, amount, fee] of [
  // Here the miner ends with ...00000003, so only the reward loses precision.
  ['reward', 10.00000001, 70000000, 1, 2e-8],
  ['recipient balance', 70000000, 0, 2e-8, 1e-8],
  ['sender balance', 70000000, 0, 1e-8, 1e-8],
  ['miner balance', 70000000, 2e-8, 1, 0],
]) {
  test(`an unrepresentable ${field} stops mining before any state changes`, (t) => {
    const chain = ledger(t, start, reward);
    chain.createTx('Sender', 'Sender', 'Receiver', amount, fee, 'waiting');
    const pending = JSON.stringify(chain.memPool);
    const mined = config.blockCounter;
    assert.throws(() => chain.mineNextBlock(), /precision|exact/i);
    assert.equal(config.blockCounter, mined);
    assert.equal(chain.blockArray.length, 1);
    assert.equal(chain.blockReward, reward);
    assert.equal(JSON.stringify(chain.memPool), pending);
  });
}

test('an exactly representable neighboring balance can still be spent', (t) => {
  const chain = ledger(t, 70000000, 0);
  chain.createTx('Sender', 'Sender', 'Receiver', 1e-8, 0, 'one unit');
  chain.mineNextBlock();
  chain.createTx('Receiver', 'Receiver', 'Sender', 1e-8, 0, 'return');
  chain.mineNextBlock();
  assert.equal(chain.calculateBalance(chain.participant('Receiver').publicKey), 70000000);
  assert.equal(chain.areTxValid(), true);
});

test('only final balances need to fit when two transfers settle together', (t) => {
  const chain = ledger(t, 70000000, 0);
  chain.createTx('Sender', 'Sender', 'Receiver', 2e-8, 0, 'two');
  chain.createTx('Sender', 'Sender', 'Receiver', 1e-8, 0, 'one');
  chain.mineNextBlock();
  assert.equal(chain.calculateBalance(chain.participant('Receiver').publicKey), 70000000.00000003);
  assert.equal(chain.areTxValid(), true);
});

test('the full decimal fee is reserved against the next payment', (t) => {
  const chain = ledger(t, 70000002, 0);
  chain.createTx('Sender', 'Sender', 'Receiver', 1, 70000000.0000002, 'large fee');
  assert.throws(() => chain.createTx('Sender', 'Sender', 'Receiver', 0.99999981, 0, 'extra'), /funds/);
  chain.createTx('Sender', 'Sender', 'Receiver', 0.99999980, 0, 'remainder');
  assert.equal(chain.memPool.length, 2);
});

test('the fee printed for a transfer and its block agrees with the recorded decimal', (t) => {
  const chain = ledger(t, 70000002, 0);
  chain.setMiner('Sender');
  chain.createTx('Sender', 'Sender', 'Receiver', 1, 70000000.0000002, 'large fee');
  chain.mineNextBlock();
  const output = console.log.mock.calls.map(call => call.arguments[0]).join('\n');
  assert.match(output, /transaction fee: 70000000\.00000020 /);
  assert.match(output, /transaction fees: 70000000\.00000020\b/);
  assert.equal(chain.areTxValid(), true);
});
