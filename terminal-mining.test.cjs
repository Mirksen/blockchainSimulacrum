const test = require('node:test');
const assert = require('node:assert/strict');
const { Blockchain } = require('./blockchain');
const config = require('./config');

function setup(t) {
  t.mock.method(console, 'log', () => {});
  config.blockCounter = 0;
  config.miningTimes = [];
  config.blockHashes = [];
  config.miningLog = true;
  config.miningDifficulty = 0;
  return () => console.log.mock.calls.map(call => call.arguments[0]).join('\n');
}

function network(name, difficulty = 0) {
  const chain = new Blockchain(name, difficulty, 4, 2);
  chain.addParticipants('Miner', 'Sender');
  chain.setMiner('Miner');
  return chain;
}

test('interleaved mining reports only the current chain, even for equal names', t => {
  const output = setup(t);
  const a = network('Demo');
  const b = network('Demo');
  const ticks = [0, 1000, 1000, 3000, 3000, 6000];
  t.mock.method(Date, 'now', () => ticks.shift());
  for (const [chain, times] of [[a, [1]], [b, [2]], [a, [1, 3]]]) {
    console.log.mock.resetCalls();
    chain.mineNextBlock();
    const log = output();
    assert.equal(log.match(/==> #(\d+) Block mined/)[1], String(times.length));
    assert.deepEqual([...log.matchAll(/#(\d+) block mining time: (\S+) s/g)].map(
      ([, height, seconds]) => [Number(height), Number(seconds)]
    ), times.map((seconds, index) => [index + 1, seconds]));
    assert.deepEqual(log.split('proof-of-work hashes: \n')[1].match(/^[0-9a-f]{64}$/gm),
      chain.blockArray.slice(1).map(block => block.hash));
  }
  assert.equal(config.blockCounter, 3);
  assert.deepEqual(config.miningTimes, [1, 2, 3]);
  assert.deepEqual(config.blockHashes, [a.blockArray[1].hash, b.blockArray[1].hash, a.blockArray[2].hash]);
});

test('the mining log reports the difficulty passed to the chain', t => {
  const output = setup(t);
  network('Demo', 1).mineNextBlock();
  assert.match(output(), /difficulty: 1 leading zeros/);
});

for (const stage of ['miningTimes', 'blockHashes', 'blockArray']) {
  test(`failure at ${stage} leaves no mining record and the next attempt counts once`, t => {
    const output = setup(t);
    const chain = network('Demo');
    chain.mineNextBlock();
    chain.createTx('Sender', 'Sender', 'Miner', 1, 0, 'pending');
    const pending = chain.memPool[0];
    const times = config.miningTimes.slice();
    const target = stage === 'blockArray' ? chain.blockArray : config[stage];
    target.push = () => { throw new Error('append failed'); };
    console.log.mock.resetCalls();
    assert.throws(() => chain.mineNextBlock(), /append failed/);
    delete target.push;
    assert.equal(chain.blockArray.length, 2);
    assert.equal(chain.blockReward, 4);
    assert.equal(chain.memPool[0], pending);
    assert.doesNotMatch(output(), /Block mined/);
    assert.equal(config.blockCounter, 1);
    assert.deepEqual(config.miningTimes, times);
    assert.deepEqual(config.blockHashes, [chain.blockArray[1].hash]);

    chain.mineNextBlock();
    assert.match(output(), /==> #2 Block mined/);
    assert.equal(chain.blockReward, 2);
    assert.equal(chain.memPool.length, 0);
    assert.equal(config.blockCounter, 2);
    assert.equal(config.miningTimes.length, 2);
    assert.deepEqual(config.blockHashes, chain.blockArray.slice(1).map(block => block.hash));
    assert.equal(chain.areBlocksValid() && chain.areTxValid(), true);
  });
}

test('a new miner selection changes the default without disabling explicit mining', t => {
  setup(t);
  const chain = network('Demo');
  const miner = chain.participant('Miner').publicKey;
  const sender = chain.participant('Sender').publicKey;
  chain.mineNextBlock();
  chain.setMiner('Sender');
  assert.throws(() => chain.setMiner('Miner', 'Missing'), /Unknown participant/);
  chain.mineNextBlock();
  chain.miningProcess(miner);
  chain.mineNextBlock();
  assert.deepEqual(chain.blockArray.slice(1).map(block => block.transactions.at(-1).recipient),
    [miner, sender, miner, sender]);
  assert.equal(chain.areTxValid(), true);
});
