// What always holds for the terminal chain, whatever is done to it: tried with random steps
// from a fixed seed, with a failure at every point, and with every field of the chain changed.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Blockchain } = require('../blockchain');
const config = require('../config');

const COIN = 100000000;
const START = 10;
const NAMES = ['Sender', 'Receiver', 'Saver', 'Miner'];
const units = (coins) => Math.round(coins * COIN);

/** Runs with a fixed clock and collects what the program prints. */
function invariant(name, run) {
  test(name, (context) => {
    context.mock.timers.enable({ apis: ['Date'], now: 1767225600000 });
    const printed = [];
    context.mock.method(console, 'log', (text) => { printed.push(String(text)); });
    Object.assign(config, { startingBalance: START, miningLog: false, miningTimes: [], blockHashes: [], blockCounter: 0 });
    run(printed);
  });
}
/** The same numbers in every run. */
function seeded(seed) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return { below: (n) => Math.floor(next() * n), pick: (list) => list[Math.floor(next() * list.length)] };
}
function network({ difficulty = 0, reward = 4, halving = 2 } = {}) {
  const chain = new Blockchain('TestCoin', difficulty, reward, halving);
  chain.addParticipants(...NAMES);
  chain.setMiner('Miner');
  return chain;
}
const stateOf = (chain) => JSON.stringify([chain.blockArray, chain.memPool, chain.blockReward, chain.transactionCounter]);
const isAccepted = (chain) => chain.areBlocksValid() && chain.areTxValid();
/** Halved at every interval, in whole units: written out here again on purpose. */
function subsidy(height, reward, halving) {
  let left = units(reward);
  for (let passed = halving; passed <= height; passed += halving) left = Math.floor(left / 2);
  return left;
}
/** Runs a step; a step that is refused must not have changed anything. */
function attempt(chain, step) {
  const before = stateOf(chain);
  try { step(); } catch {
    assert.equal(stateOf(chain), before, 'a refused step changed the chain');
    return false;
  }
  return true;
}
function assertMoney(chain, { reward = 4, halving = 2 } = {}) {
  let issued = 0;
  for (let height = 1; height < chain.blockArray.length; height++) issued += subsidy(height, reward, halving);
  const balances = chain.participants.map((entry) => ({ entry, balance: units(chain.calculateBalance(entry.publicKey)) }));
  for (const { entry, balance } of balances) {
    const promised = chain.memPool.filter((tx) => tx.sender === entry.publicKey).reduce((sum, tx) => sum + units(tx.amount) + units(tx.transactionFee), 0);
    assert.ok(balance >= promised, `${entry.name} has ${balance} and promised ${promised}`);
  }
  assert.equal(balances.reduce((sum, { balance }) => sum + balance, 0), chain.participants.length * units(START) + issued, 'money appeared or vanished');
}

invariant('random transfers, mining and refused steps keep the money and the chain whole', (printed) => {
  const seen = { accepted: 0, refused: 0, repeated: 0 };
  for (const seed of [1, 2, 3, 4]) {
    const random = seeded(seed);
    const chain = network();
    for (let step = 0; step < 30; step++) {
      if (random.below(4) === 0) {
        assert.ok(attempt(chain, () => chain.mineNextBlock()), 'an ordinary block was refused');
        assert.ok(isAccepted(chain), 'the chain calls its own block invalid');
      } else {
        const sender = random.pick(NAMES);
        const signer = random.below(8) === 0 ? random.pick([...NAMES, 'Stranger']) : sender;
        const isBroken = random.below(4) === 0;
        const amount = random.pick(isBroken ? [START, 0, -1, 0.000000001, NaN, '1'] : [random.below(units(2)) / COIN, 1, 0.00000001]);
        const fee = random.pick(isBroken ? [START, -1, NaN] : [0, 0.00000001, random.below(units(1)) / COIN]);
        const done = attempt(chain, () => chain.createTx(signer, sender, random.pick(NAMES), amount, fee, `payment ${random.below(6)}`));
        seen[done ? 'accepted' : 'refused'] += 1;
      }
      assertMoney(chain);
      // Whatever was accepted once, waiting or mined, is not accepted again.
      for (const tx of [...chain.memPool, ...chain.blockArray.flatMap((block) => block.transactions)].slice(-4)) {
        assert.equal(attempt(chain, () => chain.appendTx(tx)), false, 'a transaction was accepted twice');
        seen.repeated += 1;
      }
    }
    for (const { name, privateKey } of chain.participants) assert.ok(!printed.some((text) => text.includes(privateKey)), `the private key of ${name} was printed`);
  }
  for (const [kind, count] of Object.entries(seen)) assert.ok(count > 20, `only ${count} ${kind} steps, the sequence tests nothing`);
});

invariant('a step that fails anywhere leaves the chain as it was, and the next one works', (printed) => {
  const { log } = console;
  let stops = 0;
  for (let stop = 1; ; stop++) {
    const chain = network();
    chain.mineNextBlock(); // the next block halves the reward
    chain.createTx('Sender', 'Sender', 'Receiver', 1, 0.5, 'waiting');
    const before = stateOf(chain);
    let calls = 0;
    console.log = (text) => { if (++calls === stop) throw new Error('synthetic failure'); log(text); };
    let failed = false;
    try { chain.mineNextBlock(); } catch (error) { failed = true; assert.match(error.message, /synthetic failure/); } finally { console.log = log; }
    if (!failed) break;
    stops += 1;
    if (chain.blockArray.length === 2) {
      assert.equal(stateOf(chain), before, `stopped at output ${stop}, the failed block left something behind`);
      chain.mineNextBlock();
    }
    assert.ok(isAccepted(chain), `stopped at output ${stop}, the chain is no longer valid`);
    assertMoney(chain);
  }
  assert.ok(stops > 3 && printed.length > 0, 'the failure was never reached');
});

/** Other values for a field: near ones, and ones of the wrong kind. */
function changed(value) {
  if (typeof value === 'number') return [value + 1, -1, NaN, String(value), null, undefined];
  if (typeof value === 'string') return [`${value}0`, value.slice(1), '', 7, null, undefined];
  return ['', 'somebody', undefined];
}
const fieldsOf = (object) => Object.keys(object).filter((key) => typeof object[key] !== 'function' && !Array.isArray(object[key]));
/** Changes one thing, asks the audit, and puts it back. */
function assertFound(chain, object, key, value, what) {
  const old = object[key];
  if (JSON.stringify(old) === JSON.stringify(value)) return;
  object[key] = value;
  let answer;
  try { answer = isAccepted(chain) && Boolean(object.isValid()); object.isValid(); } catch (error) { answer = `threw ${error.message}`; }
  assert.equal(answer, false, `the audit of ${what}.${key} = ${String(value)} should say false`);
  object[key] = old;
}

invariant('the audit finds every changed field and answers for broken data too', () => {
  for (const difficulty of [0, 1]) {
    const chain = network({ difficulty });
    chain.createTx('Sender', 'Sender', 'Receiver', 1, 0.25, 'first');
    chain.mineNextBlock();
    chain.createTx('Receiver', 'Receiver', 'Saver', 2, 0, 'second');
    chain.createTx('Sender', 'Sender', 'Saver', 3, 0, 'third');
    chain.mineNextBlock();
    assert.ok(isAccepted(chain));
    for (const [height, block] of chain.blockArray.entries()) {
      for (const key of fieldsOf(block)) for (const value of changed(block[key])) assertFound(chain, block, key, value, `block ${height}`);
      const { transactions } = block;
      for (const value of [transactions.slice(1), [...transactions, ...transactions.slice(-1)], [...transactions].reverse(), null, undefined]) assertFound(chain, block, 'transactions', value, `block ${height}`);
      for (const [index, tx] of transactions.entries()) for (const key of fieldsOf(tx)) for (const value of changed(tx[key])) assertFound(chain, tx, key, value, `block ${height}, transaction ${index}`);
    }
    assert.ok(isAccepted(chain), 'the test did not put everything back');
  }
});

invariant('a changed payment stays invalid after its block is mined again', () => {
  const chain = network({ difficulty: 1 });
  chain.createTx('Sender', 'Sender', 'Receiver', 1, 0.25, 'first');
  chain.mineNextBlock();
  const block = chain.blockArray[1];
  const [payment, reward] = block.transactions;
  const cases = [...fieldsOf(payment).map((key) => [payment, key]), [reward, 'amount'], [reward, 'transactionFee']];
  for (const [tx, key] of cases) for (const value of changed(tx[key])) {
    const old = tx[key];
    tx[key] = value;
    block.searchXZeroHash(1);
    assert.equal(isAccepted(chain), false, `${key} = ${String(value)} was accepted`);
    tx[key] = old;
  }
  block.searchXZeroHash(1);
  assert.ok(isAccepted(chain));
});

/** Moves a character from one field to another. If the two share a hash, a signature or proof covers both. */
function assertOwnHashes(object, what) {
  const keys = Object.keys(object).filter((key) => typeof object[key] !== 'function' && !['hash', 'signature'].includes(key));
  assert.ok(keys.length > 3, `${what} has no fields to compare`);
  const hashWith = (fields) => { for (const key of keys) object[key] = fields[key] ?? ''; return object.createHash(); };
  for (const one of keys) for (const other of keys) if (one !== other) {
    assert.notEqual(hashWith({ [one]: '12', [other]: '3' }), hashWith({ [one]: '1', [other]: '23' }), `${what}: "12"+"3" and "1"+"23" in ${one} and ${other} share a hash`);
  }
}
invariant('two different transactions never share a hash', () => {
  const chain = network();
  chain.createTx('Sender', 'Sender', 'Receiver', 1, 0, 'any');
  assertOwnHashes(chain.memPool[0], 'transaction');
});
invariant('two different blocks never share a hash', () => {
  assertOwnHashes(network().blockArray[0], 'block');
});

invariant('a fresh chain is valid for every allowed setting', () => {
  for (const difficulty of [0, 1, 2]) for (const reward of [0, 0.00000001, 3.125, 1000]) for (const halving of [1, 3, Number.MAX_SAFE_INTEGER]) {
    const settings = `difficulty ${difficulty}, reward ${reward}, halving ${halving}`;
    const chain = network({ difficulty, reward, halving });
    chain.mineNextBlock(); // without any payment
    chain.createTx('Sender', 'Sender', 'Receiver', 1, 0.5, 'any');
    chain.mineNextBlock();
    assert.ok(isAccepted(chain), settings);
    assert.ok(chain.blockArray.slice(1).every((block) => block.hash.startsWith('0'.repeat(difficulty))), settings);
    assertMoney(chain, { reward, halving });
  }
});
