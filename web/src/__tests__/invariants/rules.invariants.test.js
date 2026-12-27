// What must hold for the rules of the chain, for generated chains, payments and numbers. These
// stand for: a reward raised by an edit that counted as valid once the block was mined again,
// two payments with the same signed hash, NaN and fractions of a satoshi taken as an amount, a
// payment too large for any block that waited forever, an adjustment that overshot by a factor
// of 16 or counted the pauses, a repair that worked on pages that were fine, and a browser that
// accepted leaderboard proofs the server refuses.
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { Block, BLOCK_SPACE, Blockchain, createBlockchain } from '../../lib/blockchain';
import { headerPrefix, labHeaderPrefix, sha256d } from '../../lib/blockHeader';
import { createPages, GUESSING, inspectPages, repairPages, sealOf, START_SEAL } from '../../lib/sealedPages';
import { proofCommitment, verifyRow } from '../../lib/poolProof';
import { Transaction } from '../../lib/tx/transaction';
import { createTestClock, createWorkbenchSession } from '../../lib/workbenchSession';
import { commitmentOf, commitsTo, proofPrefix } from '../../../../shared/pool-proof.mjs';
import vectors from '../../../../shared/block-proof-vectors.json';
import * as server from '../../../../server/src/blockProof.js';
import { eventfulChain, mineNext, solve } from './mining';
import { changedAt, differences, fieldsOf, leavesOf, ODD_NUMBERS, seeded } from './random';

vi.mock('../../lib/wallet', async original => ({ ...await original(), deriveWallet: (await import('./random')).quickWallet }));
vi.mock('../../lib/secp256k1', async original => (await import('./random')).remembered(await original()));
// A slow machine may take its time: nothing here depends on speed.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const sum = numbers => numbers.reduce((total, number) => total + number, 0);
const sha256 = text => createHash('sha256').update(text).digest('hex');
const pathText = path => path.join('.');
const unsigned = inputs => inputs.map(input => { const { scriptSig: _signature, ...rest } = input; return rest; });

describe('a valid chain with one changed field and every later block mined again', () => {
  const original = eventfulChain(createBlockchain, { blocks: 7 });
  // Without the note that this browser has checked the signatures: here nobody has.
  const saved = { ...JSON.parse(JSON.stringify(original.toSaved())), badSignatures: undefined };
  const minted = [312_500_000, 312_500_000, 312_500_000, 156_250_000, 156_250_000, 156_250_000, 156_250_000];
  // The bytes of the save opened up, so every field of a transaction can be changed.
  const open = saved.blocks.map(({ transactions, ...block }) => ({ ...block, transactions: transactions.map(hex => ({ ...Transaction.parse(hex) })) }));

  // Links and proofs of `blocks` from `from` on, done again as an attacker would.
  function mineAgain(blocks, from) {
    const done = structuredClone(blocks);
    for (let i = from; i < done.length; i++) {
      const block = done[i];
      const previousHash = i > from ? done[i - 1].hash : block.previousHash;
      const transactions = block.transactions.map(tx => new Transaction(tx));
      const { txRoot } = new Block(block.time, transactions, previousHash, block.bits);
      const candidate = { header: headerPrefix({ version: block.version, previousHash, merkleRoot: txRoot, time: block.time, bits: block.bits }), bits: block.bits };
      const [nonce, hash] = solve(candidate);
      Object.assign(block, { previousHash, txRoot, nonce, hash });
    }
    return done;
  }
  // As an edited chain, which opens in any state: here the rules of the chain have to say no.
  const load = blocks => Blockchain.fromSaved({ ...saved, historyEdited: true, memPool: [], blocks: blocks.map(({ transactions, ...block }) => ({ ...block, transactions: transactions.map(tx => new Transaction(tx).serialize()) })) });
  const signed = blocks => blocks.map(block => block.transactions.slice(1).map(({ inputs, outputs, version, locktime }) => ({ version, locktime, outputs, inputs: unsigned(inputs) })));

  const variants = value => {
    if (typeof value === 'number') return [value + 1, Math.max(0, value - 1), value * 2, 0].filter(other => other !== value);
    if (typeof value === 'string') return [`${value.slice(0, -1)}${value.endsWith('0') ? '1' : '0'}`, value.slice(2), `${value}00`].filter(other => other !== value);
    if (Array.isArray(value)) return [[...value, ...value.slice(-1)], value.slice(1), value.slice(0, -1), [...value].reverse()].filter(other => JSON.stringify(other) !== JSON.stringify(value));
    return [];
  };

  it('is refused, or makes no coins and changes no payment', () => {
    const seen = { unreadable: 0, refused: 0, harmless: 0 };
    const describe = original.describer();
    expect(load(mineAgain(open, 0)).isChainValid()).toBe(true);
    for (const { path, value } of fieldsOf(open)) {
      const [at, field] = path;
      if (path.length === 1 || !['version', 'time', 'transactions'].includes(field)) continue;
      for (const other of variants(value)) {
        const name = `${pathText(path)}: ${JSON.stringify(value)} -> ${JSON.stringify(other)}`.slice(0, 400);
        let chain;
        try { chain = load(mineAgain(changedAt(open, path, other), at)); } catch { seen.unreadable++; continue; }
        if (!chain.isChainValid()) { seen.refused++; continue; }
        seen.harmless++;
        const coins = sum(chain.getAllBalances().map(({ balance }) => Math.round(balance * 1e8)));
        expect(coins, name).toBeLessThanOrEqual(sum(minted));
        chain.blockArray.slice(1).forEach((block, i) => {
          const fees = sum(block.transactions.slice(1).map(tx => describe(tx).fee * 1e8));
          expect(sum(block.transactions[0].outputs.map(output => output.value)), `${name}: reward of block ${i + 1}`).toBeLessThanOrEqual(minted[i] + Math.round(fees));
        });
        // What somebody signed stays as it was signed.
        expect(differences(signed(chain.blockArray.slice(1)), signed(open)), name).toBe('');
      }
    }
    expect(seen.refused).toBeGreaterThan(200);
    expect(seen.unreadable).toBeGreaterThan(30);
    expect(seen.harmless).toBeGreaterThan(30);
  });
});

describe('a block that was never mined', () => {
  // Its hash and every link fit, only the work is missing: a rule that forgets the target says "valid".
  it('breaks the chain, wherever it stands and whoever asks', () => {
    const height = 7;
    for (let index = 1; index <= height; index++) {
      const chain = eventfulChain(createBlockchain, { blocks: height });
      for (let at = index; at <= height; at++) {
        const block = chain.blockArray[at];
        block.previousHash = chain.blockArray[at - 1].hash;
        block.nonce = 0;
        // The first nonce that misses the target, and the first that meets it for the later blocks.
        while ((block.createHash()[0] === '0') === (at === index)) block.nonce++;
        block.hash = block.createHash();
        chain.recordEdit(at);
      }
      const checks = chain.inspectBlocks();
      expect({ index, broken: checks.filter(check => check.status !== 'valid').map(check => check.index), meets: checks[index].meetsTarget })
        .toEqual({ index, broken: Array.from({ length: height - index + 1 }, (_, i) => index + i), meets: false });
      expect([chain.isChainValid(), chain.canExtend(), chain.firstBrokenBlock()]).toEqual([false, false, index]);
      expect(() => Blockchain.fromSaved({ ...chain.toSaved(), edits: [], historyEdited: false })).toThrow();
      expect(Blockchain.fromSaved(chain.toSaved()).isChainValid()).toBe(false);
    }
  });
});

describe('two different contents never give the same hash', () => {
  const payment = { version: 1, locktime: 0, inputs: [{ txid: '12'.repeat(32), vout: 11, scriptSig: '4730', sequence: 4294967295 }, { txid: '21'.repeat(32), vout: 1, scriptSig: '51', sequence: 7 }],
    outputs: [{ value: 25_000_011, scriptPubKey: `76a914${'11'.repeat(20)}88ac` }, { value: 12, scriptPubKey: `76a914${'22'.repeat(20)}88ac` }] };
  const HASHED = {
    'a transaction': [payment, tx => new Transaction(tx).createHash()],
    'what a payment signs': [{ ...payment, inputs: unsigned(payment.inputs) }, tx => new Transaction(tx).sigHash(0, '76a988ac')],
    'a block header': [{ version: 1, previousHash: '11'.repeat(32), merkleRoot: '12'.repeat(32), time: 1_900_000_011, bits: 0x1f0fffff, nonce: 11 }, header => headerPrefix(header) + sha256d(headerPrefix(header) + header.nonce)],
    'a block of the labs': [{ data: 'Parcel 11', previousHash: '11'.repeat(32), number: 11, bits: 0x200fffff }, labHeaderPrefix],
    'a sealed page': [{ previous: '11'.repeat(32), text: 'Alice pays Bob 11', number: 11 }, ({ previous, text, number }) => sealOf(previous, text, number)],
    'a leaderboard proof': [{ genesis: '11'.repeat(32), round: { height: 900_011, hash: '11'.repeat(32) }, name: 'miner-11' }, ({ genesis, round, name }) => proofPrefix(genesis, round, name)]
  };
  // `characters` move from the end of one field to the start of another one. Numbers move digits;
  // a hash always has its 64 digits.
  const isHash = value => /^[0-9a-f]{64}$/.test(value);
  const moved = (from, to, characters) => {
    if (isHash(from) || isHash(to)) return null;
    const [a, b] = [String(from), String(to)];
    if (a.length <= characters) return null;
    const next = [a.slice(0, -characters), a.slice(-characters) + b];
    const typed = [from, to].map((value, i) => (typeof value === 'number' ? Number(next[i]) : next[i]));
    return typed.every((value, i) => String(value) === next[i]) ? typed : null;
  };

  it.each(Object.entries(HASHED))('%s', (_name, [data, hashOf]) => {
    const fields = leavesOf(data);
    const seen = new Map([[hashOf(data), 'the original']]);
    const check = (other, name) => {
      let hash;
      // A field that cannot be written at all is refused, which is as good.
      try { hash = hashOf(other); } catch { return; }
      expect(seen.get(hash) ?? 'new', name).toBe('new');
      seen.set(hash, name);
    };
    for (const from of fields) {
      if (typeof from.value === 'number') check(changedAt(data, from.path, from.value + 1), `${pathText(from.path)} + 1`);
      for (const to of fields) {
        if (from === to) continue;
        for (const characters of [1, 2]) {
          const pair = moved(from.value, to.value, characters);
          if (pair) check(changedAt(changedAt(data, from.path, pair[0]), to.path, pair[1]), `${characters} from ${pathText(from.path)} to ${pathText(to.path)}`);
        }
      }
    }
    expect(seen.size).toBeGreaterThan(3);
  });
});

describe('a number no visitor should be able to enter', () => {
  const saved = JSON.parse(JSON.stringify(eventfulChain(createBlockchain, { blocks: 5 }).toSaved()));
  const textOf = chain => JSON.stringify({ ...chain.toSaved(), badSignatures: undefined });
  // A sensible value for every parameter name of the chain's own methods. Money and rates are the
  // strict ones: a wrong value is refused, never turned into another one.
  const SENSIBLE = { name: 'MinerA', next: 'Other', except: null, noun: 'wallet', isMiner: false, sender: null, senderName: 'MinerA', recipientName: 'WalletC', reference: '', publicKey: null,
    options: {}, candidate: null, miner: null, tx: null, hash: '', bad: null, minerPublicKey: '', sample: null };
  const NUMBERS = { amount: 0.5, transactionFee: 0.00001, feeRate: 5, fee: 1000, newAmount: 1, percent: 40, hashpower: 7, value: 5, index: 2, blockIndex: 2, txIndex: 0, height: 2, from: 1, space: 1300, nonce: 5 };
  const STRICT = new Set(['amount', 'transactionFee', 'feeRate', 'newAmount']);
  const parametersOf = method => {
    const list = /^[^(]*\(((?:[^()]|\([^()]*\))*)\)/.exec(method.toString().replaceAll(/\/\*.*?\*\//gs, ''))[1];
    return list.replace(/\{[^}]*\}(\s*=\s*\{\s*\})?/g, 'options').split(',').map(part => part.split('=')[0].trim()).filter(Boolean);
  };
  const methods = Object.getOwnPropertyNames(Blockchain.prototype).filter(name => name !== 'constructor' && typeof Object.getOwnPropertyDescriptor(Blockchain.prototype, name).value === 'function')
    .map(name => [name, parametersOf(Blockchain.prototype[name])]);
  const legal = (name, value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && (name === 'feeRate' || Number(value.toFixed(8)) === value) && (name !== 'amount' || value > 0);

  it('is tried on every parameter of the chain', () => {
    const unknown = methods.flatMap(([method, names]) => names.filter(name => !(name in SENSIBLE) && !(name in NUMBERS)).map(name => `${method}(${name})`));
    expect(unknown, 'parameters without a sensible value in this test').toEqual([]);
    expect(methods.filter(([, names]) => names.some(name => STRICT.has(name))).map(([name]) => name)).toContain('createTransaction');
  });

  const cases = methods.flatMap(([method, names]) => names.filter(name => name in NUMBERS).map(name => [method, name, names]));
  it.each(cases)('%s refuses it as %s, or stays a chain that can be saved', (method, name, names) => {
    const chain = Blockchain.fromSaved(structuredClone(saved));
    let before = textOf(chain);
    for (const odd of ODD_NUMBERS) {
      const args = names.map(other => (other === name ? odd : other === 'publicKey' ? chain.participants[0].publicKey : other === 'sender' ? chain.participants[0] : SENSIBLE[other] ?? NUMBERS[other]));
      let answer;
      try { answer = chain[method](...args); } catch { answer = 'refused'; }
      const after = textOf(chain);
      const what = `${method}(${args.map(String).join(', ')})`;
      if (answer === 'refused') expect(after, what).toBe(before);
      if (STRICT.has(name) && !legal(name, odd) && !(odd === undefined && name === 'feeRate')) expect(after, what).toBe(before);
      if (after === before) continue;
      before = after;
      const wrong = leavesOf(chain.toSaved()).filter(({ value }) => typeof value === 'number' && !(Number.isFinite(value) && value >= 0));
      expect(wrong, what).toEqual([]);
      expect(() => Blockchain.fromSaved(JSON.parse(JSON.stringify(chain.toSaved()))), what).not.toThrow();
      // A payment moves exactly what was asked.
      if (answer instanceof Transaction) {
        const { amount, fee } = chain.describer()(answer);
        if (name === 'amount') expect(amount, what).toBe(odd);
        if (name === 'transactionFee') expect(fee, what).toBe(odd);
      }
    }
  });
});

describe('a wallet full of small coins', () => {
  it('sends only payments that fit into an empty block', () => {
    const random = seeded(7);
    const chain = createBlockchain({ participants: ['MinerA', 'WalletC', 'WalletD'], miners: ['MinerA'] });
    for (let block = 0; block < 5; block++) {
      mineNext(chain);
      for (let i = 0; i < 4; i++) chain.createTransactionAtRate('MinerA', 'WalletC', random.int(1000, 90_000) / 1e6, 5);
    }
    mineNext(chain);
    const saved = JSON.stringify(chain.toSaved());
    const balance = chain.calculateBalance(chain.getParticipantByName('WalletC').publicKey);
    const seen = { sent: 0, refused: 0, inputs: 0 };
    for (let i = 0; i < 40; i++) {
      const wallet = Blockchain.fromSaved(JSON.parse(saved));
      const amount = Math.floor(balance * random.next() * 1e8) / 1e8;
      let tx;
      try { tx = wallet.createTransactionAtRate('WalletC', 'WalletD', amount, random.pick([0, 1, 5, 20]), 'x'.repeat(random.int(0, 80))); } catch { seen.refused++; continue; }
      seen.sent++;
      seen.inputs = Math.max(seen.inputs, tx.inputs.length);
      expect(wallet.blockTemplate(BLOCK_SPACE).included, `${amount} with ${tx.inputs.length} coins, ${tx.size} bytes`).toEqual([0]);
      mineNext(wallet);
      expect(wallet.memPool).toHaveLength(0);
    }
    expect(seen.sent).toBeGreaterThan(12);
    expect(seen.refused).toBeGreaterThan(5);
    expect(seen.inputs).toBeGreaterThan(5);
  });
});

describe('automatic payments', () => {
  it('go on with wallets that hold many small coins', async () => {
    // Every payment splits a coin, so a long chain ends with wallets like this one: 0.24 in 120 coins,
    // of which only some fit into one payment.
    const chain = createBlockchain({ participants: ['MinerA', 'WalletC'], miners: ['MinerA'] });
    for (let block = 0; block < 21; block++) {
      mineNext(chain);
      if (block) for (let i = 0; i < 6; i++) chain.createTransactionAtRate('MinerA', 'WalletC', 0.002, 5);
    }
    while (chain.memPool.length) mineNext(chain);
    const wallet = chain.getParticipantByName('WalletC').publicKey;
    expect(chain.largestSpend(wallet)).toBeLessThan(0.7 * chain.calculateBalance(wallet) * 1e8);
    const saved = JSON.stringify(chain.toSaved());
    const chance = seeded(3);
    const luck = vi.spyOn(Math, 'random').mockImplementation(chance.next);
    try {
      for (let run = 0; run < 25; run++) {
        const clock = createTestClock();
        const session = createWorkbenchSession({ chain: Blockchain.fromSaved(JSON.parse(saved)), clock });
        expect(session.getSnapshot().memPool).toEqual([]);
        session.actions.setAutoTransact(true);
        await clock.advance(1000);
        expect(session.getSnapshot().memPool.length, `payments of run ${run + 1}`).toBeGreaterThan(0);
        session.dispose();
      }
    } finally { luck.mockRestore(); }
  });
});

describe('the automatic adjustment', () => {
  // Attempts a target needs on average, from Bitcoin's definition of the compact form.
  const attemptsOf = bits => 2 ** 256 / (Number(BigInt(bits & 0x7fffff) << BigInt(8 * ((bits >>> 24) - 3))) + 1);
  const START_BITS = 0x2001ffff; // About 128 attempts, between two whole numbers of zeros.
  // One check: ten blocks of a miner with `rate` attempts per millisecond.
  function check({ rate, target, pause, headerGap = 0, wobble = () => 1 }) {
    const chain = createBlockchain({ participants: ['MinerA'], miners: ['MinerA'], targetSeconds: target, halvingEvent: 100 });
    Object.assign(chain, { autoBits: START_BITS, miningDifficulty: 1 });
    let time = chain.blockArray[0].time;
    for (let height = 1; height <= 10; height++) {
      const attempts = Math.round(attemptsOf(START_BITS) * wobble());
      mineNext(chain, { easy: false, time: time += headerGap, sample: { attempts, ms: attempts / rate, pause } });
    }
    return chain.currentBits;
  }
  const secondsOf = (bits, { rate, pause }) => (attemptsOf(bits) / rate + pause) / 1000;

  // Paces from a third of the wanted time to three times of it.
  const CASES = [0.34, 0.6, 0.65, 0.8, 0.95, 1, 1.05, 1.3, 1.6, 2, 3].flatMap(pace => [0, 1500].map(pause => {
    const target = 10;
    return { pace, pause, target, rate: attemptsOf(START_BITS) / (target * 1000 * pace - pause) };
  }));

  it.each(CASES)('brings the blocks closer to the wanted time: $pace times as long, pause $pause ms', ({ rate, target, pause, pace }) => {
    const bits = check({ rate, target, pause });
    const before = Math.abs(secondsOf(START_BITS, { rate, pause }) - target);
    const after = Math.abs(secondsOf(bits, { rate, pause }) - target);
    expect(after).toBeLessThanOrEqual(before + 0.02 * target);
    if (Math.abs(pace - 1) > 0.02) expect(after).toBeLessThan(before);
    // A small deviation is a small change.
    const change = attemptsOf(bits) / attemptsOf(START_BITS);
    const off = Math.max(pace, 1 / pace);
    expect(Math.max(change, 1 / change)).toBeLessThan(1 + 2 * (off - 1) + 0.02);
  });

  it('looks at the search, not at the clock on the wall', () => {
    const miner = { rate: 0.05, target: 10, pause: 0 };
    const random = seeded(3);
    const uneven = () => { const again = seeded(9); return check({ ...miner, headerGap: random.int(1, 5000), wobble: () => 0.5 + again.next() }); };
    expect(new Set([uneven(), uneven(), uneven()]).size).toBe(1);
  });
});

describe('the repair of the sealed pages', () => {
  it('works on nothing that still fits', () => {
    const random = seeded(11);
    const fits = (page, previous, zeros) => page.previous === previous && page.seal === sha256(`${page.previous} ${page.text} ${page.number}`) && page.seal.startsWith('0'.repeat(zeros));
    let repairs = 0;
    for (const zeros of GUESSING) {
      const fresh = createPages(zeros);
      expect(repairPages(fresh, zeros)).toEqual({ pages: fresh, hashes: fresh.map(() => 0), total: 0 });
      for (let i = 0; i < [16, 0, 8, 2][zeros]; i++) {
        const pages = fresh.map(page => ({ ...page }));
        for (let edits = random.int(1, 2); edits > 0; edits--) {
          const page = random.pick(pages);
          const field = random.pick(Object.keys(page));
          page[field] = typeof page[field] === 'number' ? page[field] + random.int(1, 9) : field === 'text' ? `${page.text}0` : sha256(String(i));
        }
        const first = pages.findIndex((page, at) => !fits(page, at ? pages[at - 1].seal : START_SEAL, zeros));
        const result = repairPages(pages, zeros);
        expect(inspectPages(result.pages, zeros).valid).toBe(true);
        expect(result.pages.slice(0, first)).toEqual(pages.slice(0, first));
        expect(result.hashes.slice(0, first)).toEqual(pages.slice(0, first).map(() => 0));
        expect(result.hashes[first]).toBeGreaterThan(0);
        expect(repairPages(result.pages, zeros)).toEqual({ pages: result.pages, hashes: result.pages.map(() => 0), total: 0 });
        repairs++;
      }
    }
    expect(repairs).toBe(26);
  });
});

describe('a leaderboard proof', () => {
  // The rule of the server (server/src/app.js), with its own SHA-256.
  const serverTakes = (row, genesisHash) => commitsTo(server.sha256d, row, commitmentOf(sha256, genesisHash, row.round, row.name)) && server.blockHash(row.header) === row.bestHash;
  const digit = (hex, at) => `${hex.slice(0, at)}${hex[at] === '0' ? '1' : '0'}${hex.slice(at + 1)}`;
  // The header made to fit the coinbase again, and the listed hash to the header.
  const refit = row => {
    const root = row.branch.reduce((node, sibling) => server.sha256d(node + sibling), server.sha256d(row.coinbase));
    const header = row.header.slice(0, 72) + root + row.header.slice(136);
    return { ...row, header, bestHash: server.blockHash(header) };
  };

  it('has one verdict in the browser and on the server, whatever is changed', () => {
    const seen = { taken: 0, refused: 0 };
    for (const { genesisHash, hash, name, round, header, coinbase, branch } of vectors) {
      const row = { name, round, header, coinbase, branch, bestHash: hash };
      const rows = [['nothing', row]];
      for (const { path, value } of leavesOf(row)) {
        const others = typeof value === 'number' ? [value + 1] : path[0] === 'name' ? [`${value}x`] : Array.from({ length: 40 }, (_, i) => digit(value, Math.floor(i * value.length / 40)));
        for (const other of others) {
          const changed = changedAt(row, path, other);
          rows.push([`${pathText(path)} = ${other}`, changed], [`${pathText(path)} = ${other}, mined again`, refit(changed)]);
        }
      }
      for (const [what, changed] of rows) {
        const taken = serverTakes(changed, genesisHash);
        expect(verifyRow(changed, genesisHash).matches, what).toBe(taken);
        seen[taken ? 'taken' : 'refused']++;
      }
      expect(serverTakes(row, genesisHash)).toBe(true);
      expect(proofCommitment(genesisHash, round, name)).toBe(commitmentOf(sha256, genesisHash, round, name));
    }
    expect(seen.taken).toBeGreaterThan(50);
    expect(seen.refused).toBeGreaterThan(200);
  });
});
