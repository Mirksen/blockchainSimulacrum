// What must hold for the workbench session in every situation, checked after every step of a
// random walk (world.js). The rules are stated here on their own, not read from the code.
// They stand for these breakages: a stopped search that had already halved the reward, a
// setting without effect on the running chain, two answers to "is this chain valid?", a preview
// that announced another reward than the block paid, meters of the last race in a new one,
// Auto-mine off that threw a running block away, the time of the wrong block, notes about old
// blocks that changed with a setting, a save that was not the chain on the screen.
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createBlockchain, DEFAULT_FEE_RATE } from '../../lib/blockchain';
import { createWorkbenchSession, createTestClock, inlineSearch, memoryStore } from '../../lib/workbenchSession';
import { buildBlockViews } from '../../components/workbench/blockView';
import { epochMark } from '../../components/workbench/keyFigureText';
import { eventNote } from '../../components/workbench/eventNote';
import { chainEventsOf } from '../../components/workbench/workbenchModel';
import released from '../fixtures/released-chains.json';
import { START, walk } from './world';

vi.mock('../../lib/wallet', async original => {
  const real = await original();
  return { ...real, deriveWallet: (await import('./random')).walletsLike(real.deriveWallet) };
});
vi.mock('../../lib/secp256k1', async original => (await import('./random')).remembered(await original()));

const FIRST_REWARD = 312_500_000; // satoshis
const sum = numbers => numbers.reduce((total, number) => total + number, 0);
const satoshis = coins => Math.round(coins * 1e8);
const paid = tx => sum(tx.outputs.map(output => output.value));
const idOf = tx => tx.createHash();
const accepted = step => step.published.flatMap(({ events, snapshot, at }, i) => events.filter(event => event.type === 'block-accepted')
  .map(event => ({ event, snapshot, at, before: step.published[i - 1]?.snapshot ?? step.before.snapshot })));
// Neither the blocks nor what waits for them changed: a setting, a name, a view.
const keepsBlocks = step => step.rules.keeps && step.outcome?.ok;

// The rules of a block, from Bitcoin's own definition and Node's SHA-256.
const sha = bytes => createHash('sha256').update(createHash('sha256').update(bytes).digest()).digest();
const reversed = hex => Buffer.from(hex, 'hex').reverse();
const word = number => { const bytes = Buffer.alloc(4); bytes.writeUInt32LE(number); return bytes; };
function rootOf(txids) {
  let row = txids.map(reversed);
  while (row.length > 1) row = Array.from({ length: Math.ceil(row.length / 2) }, (_, i) => sha(Buffer.concat([row[2 * i], row[2 * i + 1] ?? row[2 * i]])));
  return row[0];
}
function facts(block, previous) {
  const root = rootOf(block.transactions.map(idOf));
  const hash = sha(Buffer.concat([word(block.version), reversed(block.previousHash), root, word(block.time), word(block.bits), word(block.nonce)])).reverse().toString('hex');
  const target = BigInt(block.bits & 0x7fffff) << BigInt(8 * ((block.bits >>> 24) - 3));
  return { hashMatches: hash === block.hash, meetsTarget: BigInt(`0x${block.hash}`) <= target, linkIntact: !previous || block.previousHash === previous.hash };
}

// Everything a visitor reads about a block that is already mined. `bits` of the next blocks and
// the bars that compare with the present target are about now, so they are not part of it.
function story(snapshot) {
  const views = buildBlockViews(snapshot).map(view => ({ ...view, minerName: null, minerKey: null }));
  const events = Object.values(chainEventsOf(snapshot)).flat().filter(event => event.index < snapshot.blocks.length);
  const now = { halvingInterval: snapshot.halvingInterval, targetSeconds: snapshot.targetSeconds };
  return { views, events, marks: events.map(epochMark), notes: events.filter(event => event.kind === 'difficulty').map(event => eventNote(event, now)) };
}

// What a snapshot says, without the keys: two sessions never share those.
const saying = ({ blocks, participants, balances, memPool, describeTx, ...rest }) => ({ ...rest, previewTransaction: null,
  blocks: blocks.map(block => ({ ...block, transactions: block.transactions.map(tx => [tx.serialize(), describeTx(tx)]) })), waiting: memPool.map(tx => tx.serialize()),
  participants: participants.map(({ name, colorKey, isMiner, hashpower, minerEnabled, blocksWon, activeMiner }) => ({ name, colorKey, isMiner, hashpower, minerEnabled, blocksWon, activeMiner })),
  balances: balances.map(({ name, balance, coins, isMiner }) => ({ name, balance, coins, isMiner })) });
const same = (seen, expected) => { if (seen !== expected) expect(JSON.parse(seen)).toEqual(JSON.parse(expected)); };
const plain = value => JSON.parse(JSON.stringify(value));

// Halvings so far; a chain that was opened from a save has some behind it.
const halvingsOf = world => world.halvings ??= (world.saved?.blocks ?? []).filter(block => block.halved).length;

const INVARIANTS = {
  'every call gets a clear answer'(world, step) {
    if (!step.outcome) return;
    expect(typeof step.outcome.ok).toBe('boolean');
    expect(step.outcome.snapshot).toBe(step.after.snapshot);
    if (!step.outcome.ok) expect(step.outcome.reason).toMatch(/^[\w-]+$/);
  },

  'a refused or stopped action changes nothing'(world, step) {
    // Only an accepted action or an event that names the change may change the chain. The start
    // of a search is neither, and so is its end when it was stopped.
    const told = step.outcome?.ok || step.published.some(({ events }) => events.some(({ type }) =>
      ['block-accepted', 'block-remined', 'transaction-created'].includes(type)));
    if (told) return;
    same(step.after.saved, step.before.saved);
    if (step.outcome) {
      expect(step.after.snapshot.settings).toEqual(step.before.snapshot.settings);
      expect(step.after.snapshot.blocks).toBe(step.before.snapshot.blocks);
    }
  },

  'an accepted setting is in force'(world, step) {
    if (!step.outcome?.ok || !step.rules.shows) return;
    const [shown, asked] = step.rules.shows(step.after.snapshot, step.args);
    expect(shown).toEqual(asked);
  },

  'an action that does not touch the blocks keeps their views'(world, step) {
    if (!keepsBlocks(step)) return;
    if (step.rules.keeps === 'chain') same(step.after.saved, step.before.saved);
    expect(step.after.snapshot.blocks).toBe(step.before.snapshot.blocks);
    expect(step.after.snapshot.blockStatus).toBe(step.before.snapshot.blockStatus);
  },

  'old blocks keep their story when a setting changes'(world, step) {
    if (!keepsBlocks(step) || step.name === 'renameMiner') return;
    expect(plain(story(step.after.snapshot))).toEqual(plain(story(step.before.snapshot)));
  },

  'only Pause and Restart end a running search'(world, step) {
    const { run } = step.before.snapshot;
    if (run.kind === 'idle' || step.rules.stops || step.name === 'reload') return;
    // Time may bring the block; nothing else ends the search.
    const ended = step.published.some(({ events }) => events.some(({ type }) => type === 'block-accepted' || type === 'block-remined'));
    if (!ended) expect(step.after.snapshot.run).toBe(run);
    if (!step.name.startsWith('wait')) expect(ended).toBe(false);
  },

  'a search starts with empty meters'(world, step) {
    let run = step.before.snapshot.run;
    for (const { snapshot } of step.published) {
      if (snapshot.run !== run && snapshot.run.kind !== 'idle') expect([snapshot.progress, snapshot.raceWinner]).toEqual([{ perMiner: {}, total: null }, null]);
      run = snapshot.run;
    }
  },

  'the next block is what its preview announced'(world, step) {
    for (const { event, before } of accepted(step)) {
      const { nextBlock, blockTemplate, memPool } = before;
      const [coinbase, ...payments] = event.block.transactions;
      expect({ height: event.index, bits: event.block.bits, difficulty: event.block.difficulty, pays: paid(coinbase), halved: event.halved })
        .toEqual({ height: nextBlock.height, bits: nextBlock.bits, difficulty: nextBlock.difficulty, pays: nextBlock.subsidy + blockTemplate.fees, halved: nextBlock.halving.in === 1 });
      expect(payments.map(idOf)).toEqual(blockTemplate.included.map(index => idOf(memPool[index])));
      if (event.halved) { world.count('halvings'); expect(event.block.subsidy).toBe(nextBlock.halving.subsidy); }
      if (event.retarget) world.count('adjustments');
    }
  },

  'a running search keeps its payments, and later ones say that they wait for its end'(world, step) {
    let { run } = step.before.snapshot;
    for (const { snapshot } of step.published) {
      const { memPool, blockTemplate: { included, reasons } } = snapshot;
      const late = memPool.map(idOf).filter((_, index) => reasons[index] === 'late');
      if (snapshot.run !== run || snapshot.run.kind !== 'mining') world.chosen = null;
      run = snapshot.run;
      if (run.kind !== 'mining') { expect(late).toEqual([]); continue; }
      const chosen = included.map(index => idOf(memPool[index]));
      expect(chosen).toEqual(world.chosen ??= chosen);
      if (late.length) world.count('payments during a search');
    }
  },

  'the note about a difficulty check gives the time that led to the change'(world, step) {
    for (const { event } of accepted(step)) {
      if (!event.retarget) continue;
      const { expected, targetSeconds, fromBits, toBits } = event.retarget;
      // Rounded to a thousandth. Closer than that the two are the same.
      if (Math.abs(expected - targetSeconds) > 0.002) expect(expected < targetSeconds, `${expected} s for ${targetSeconds} s`).toBe(toBits < fromBits);
    }
  },

  'the reward halves at the interval on the screen'(world, step) {
    if (step.name === 'reset') { world.halvings = 0; return; }
    for (const { event, before } of accepted(step)) {
      if (event.index % before.halvingInterval === 0) world.halvings = halvingsOf(world) + 1;
      expect(event.block.subsidy).toBe(Math.floor(FIRST_REWARD / 2 ** halvingsOf(world)));
      expect(event.epoch).toBe(halvingsOf(world));
    }
  },

  'coins come only from block rewards'(world, step) {
    const { blocks, balances, chainValid, memPool, blockTemplate } = step.after.snapshot;
    world.edited ??= Boolean(world.saved?.historyEdited);
    if (step.name === 'reset') world.edited = false;
    if (step.name === 'tamper' && step.outcome.ok) world.edited = true;
    for (const { balance, coins } of balances) {
      expect(balance).toBeGreaterThanOrEqual(0);
      expect(satoshis(balance)).toBe(sum(coins.map(coin => coin.value)));
    }
    expect(blockTemplate.fees).toBeGreaterThanOrEqual(0);
    if (!chainValid) return;
    const minted = sum(blocks.slice(1).map(block => block.subsidy));
    const held = sum(balances.map(({ balance }) => satoshis(balance)));
    // A reward that was ever edited may claim less than it could, never more.
    if (world.edited) expect(held).toBeLessThanOrEqual(minted);
    else expect(held).toBe(minted);
    // The same coins, counted from the raw transactions.
    if (step.after.snapshot.blocks === step.before.snapshot.blocks) return;
    const open = new Map();
    for (const tx of blocks.slice(1).flatMap(block => block.transactions)) {
      if (!tx.isCoinbase) for (const { txid, vout } of tx.inputs) expect(open.delete(`${txid}:${vout}`)).toBe(true);
      tx.outputs.forEach(({ value }, vout) => { if (value) open.set(`${idOf(tx)}:${vout}`, value); });
    }
    expect(sum([...open.values()])).toBe(held);
    expect(memPool.every(tx => paid(tx) >= 0)).toBe(true);
  },

  'one verdict on the chain and its blocks'(world, step) {
    const { blocks, blockStatus, chainValid } = step.after.snapshot;
    expect(chainValid).toBe(blockStatus.every(check => check.status === 'valid'));
    expect(world.chain.isChainValid()).toBe(chainValid);
    if (step.after.snapshot.blocks === step.before.snapshot.blocks) return;
    let sound = true;
    blocks.forEach((block, index) => {
      const own = facts(block, blocks[index - 1]);
      const check = blockStatus[index];
      expect({ index, hashMatches: check.hashMatches, meetsTarget: check.meetsTarget, linkIntact: check.linkIntact }).toEqual({ index, ...own });
      const rules = check.issue === null && check.signaturesValid;
      sound &&= own.hashMatches && own.meetsTarget && own.linkIntact && rules;
      expect(`${index} ${check.status === 'valid'}`).toBe(`${index} ${sound}`);
    });
    if (!chainValid) world.count('invalid chains');
  },

  'a block shows the time its own search took'(world, step) {
    world.times ??= new Map();
    if (step.name === 'reset') world.times.clear();
    let { run } = step.before.snapshot;
    for (const { snapshot, events, at } of step.published) {
      for (const { type, index } of events) {
        if (type === 'block-accepted') world.times.set(index, (at - world.startedAt) / 1000 + (snapshot.settings.autoMine ? 1.5 : 0));
      }
      if (snapshot.run !== run && snapshot.run.kind !== 'idle') world.startedAt = at;
      run = snapshot.run;
    }
    if (step.after.snapshot.blocks === step.before.snapshot.blocks) return;
    for (const view of buildBlockViews(step.after.snapshot)) {
      if (world.times.has(view.index)) expect(Math.abs(view.seconds - world.times.get(view.index)), `block ${view.index}: ${view.seconds} s`).toBeLessThanOrEqual(0.051);
    }
  },

  'the save is the chain on the screen'(world, step) {
    if (!world.store.saved) { same(step.after.saved, step.before.saved); return; }
    const { version: _version, ...saved } = world.store.saved;
    same(JSON.stringify({ ...saved, badSignatures: undefined }), step.after.saved);
  },

  'a reload brings back the same chain'(world, step) {
    if (step.name !== 'reload') return;
    // It ends a search, so what came during that one has its chance at once.
    const late = Object.values(step.before.snapshot.blockTemplate.reasons).includes('late');
    const visit = { followedPayment: null, restored: null, saveState: null, run: null, settings: null, repeating: null, progress: null, raceWinner: null, backedMiner: null, luck: null, lastRound: null, error: null, ...(late && { blockTemplate: null }) };
    expect(plain({ ...saying(step.after.snapshot), ...visit })).toEqual(plain({ ...saying(step.before.snapshot), ...visit }));
  },

  'after a restart everything is as on the first day'(world, step) {
    if (step.name !== 'reset') return;
    const { difficulty, halvingInterval, targetSeconds, nextBlock } = step.after.snapshot;
    const chain = createBlockchain({ ...world.config, miningDifficulty: nextBlock.challenge ? 1 : difficulty, halvingEvent: halvingInterval, targetSeconds });
    if (nextBlock.challenge) chain.requestDifficulty(difficulty, { source: 'challenge' });
    const fresh = createWorkbenchSession({ chain, store: memoryStore(), clock: createTestClock(START) });
    const before = step.before.snapshot;
    // Settings stay, except the two switches that would start something at once.
    fresh.actions.setSlowMotion(before.settings.slowMotion);
    expect(plain({ ...saying(step.after.snapshot), saveState: null })).toEqual(plain({ ...saying(fresh.getSnapshot()), saveState: null }));
    expect([halvingInterval, targetSeconds]).toEqual([before.halvingInterval, before.targetSeconds]);
  },

  'a payment carries what was asked'(world, step) {
    if (step.name !== 'createTransaction' || !step.outcome?.ok) return;
    const [sender, recipient, amount, , rate] = step.args;
    const { tx } = step.outcome;
    const shown = step.after.snapshot.describeTx(tx);
    expect(paid(tx)).toBeGreaterThan(0);
    expect(tx.outputs.every(({ value }) => Number.isSafeInteger(value) && value >= 0)).toBe(true);
    expect({ sender: shown.from, recipient: shown.to, amount: tx.outputs[0].value / 1e8 }).toEqual({ sender, recipient, amount: Number(amount) });
    const coins = new Map(step.before.snapshot.memPool.concat(step.before.snapshot.blocks.flatMap(block => block.transactions)).flatMap(from => from.outputs.map(({ value }, vout) => [`${idOf(from)}:${vout}`, value])));
    const fee = sum(tx.inputs.map(({ txid, vout }) => coins.get(`${txid}:${vout}`))) - paid(tx);
    const asked = rate === undefined ? DEFAULT_FEE_RATE : Number(rate);
    expect(fee).toBeGreaterThanOrEqual(Math.floor(asked * tx.size));
    expect(fee).toBeLessThanOrEqual(Math.ceil(asked * (tx.size + 4 * tx.inputs.length)));
  },

  'an accepted payment waits until a block takes it'(world, step) {
    const { memPool, blocks, blockTemplate } = step.after.snapshot;
    // An edit of history may take a payment its coin (`invalid`), and a restart begins without any.
    const waiting = step.name === 'reset' ? [] : world.waiting ?? [];
    const pending = new Set(memPool.map(idOf));
    const missing = waiting.filter(id => !pending.has(id));
    world.waiting = memPool.filter((_, index) => blockTemplate.reasons[index] !== 'invalid').map(idOf);
    if (!missing.length) return;
    const confirmed = new Set(blocks.flatMap(block => block.transactions.map(idOf)));
    expect(missing.filter(id => !confirmed.has(id))).toEqual([]);
    world.count('payments confirmed');
  },

  'the snapshot is never behind the session'(world, step) {
    // Backing the same miner again publishes the state once more and changes nothing.
    const { snapshot } = step.after;
    const { ok, snapshot: again } = world.session.actions.backMiner(snapshot.backedMiner);
    expect(ok).toBe(true);
    const changed = Object.keys(snapshot).filter(key => snapshot[key] !== again[key]);
    expect(Object.fromEntries(changed.map(key => [key, plain(again[key])]))).toEqual(Object.fromEntries(changed.map(key => [key, plain(snapshot[key])])));
  }
};

// The end of every walk: undo and repair what is broken, then mine until nothing waits.
const ENDING = {
  'a broken chain can be repaired'(world) { return repair(world); },
  async 'every accepted payment is confirmed sooner or later'(world) {
    // Nothing can be confirmed on a chain that stays broken; the invariant above reports that.
    try { await repair(world); } catch { return; }
    world.count('payments followed to the end');
    const { session, clock } = world;
    for (const miner of world.snapshot.participants.filter(p => p.isMiner && !p.minerEnabled)) session.actions.toggleMiner(miner.name);
    session.actions.setAutoTransact(false);
    for (let left = world.snapshot.memPool.length; left > 0; left = world.snapshot.memPool.length) {
      const search = session.actions.mine();
      await clock.advance(50_000_000, { limit: 100_000 });
      expect(await answerOf(search)).toMatchObject({ ok: true });
      expect(world.snapshot.memPool.length, 'payments that still wait after a block').toBeLessThan(left);
    }
  },
  async 'a closed page leaves nothing running'(world) {
    const { session, clock } = world;
    session.actions.setAutoMine(true);
    session.actions.setAutoTransact(true);
    void session.actions.mine();
    await clock.tick();
    session.dispose();
    await clock.advance(60_000);
    const { blocks } = world.snapshot;
    expect(clock.pending()).toBe(0);
    expect(world.snapshot.blocks).toBe(blocks);
  }
};
async function repair(world) {
  const { session, clock } = world;
  session.actions.pause();
  session.actions.setAutoMine(false);
  // What many slow blocks would do: the automatic adjustment makes mining easy again.
  world.chain.requestDifficulty(1, { source: 'auto' });
  if (!world.snapshot.participants.some(p => p.isMiner && p.minerEnabled)) session.actions.toggleMiner(world.snapshot.participants.find(p => p.isMiner).name);
  for (const { blockIndex } of world.snapshot.tamperedEdits) session.actions.undo(blockIndex);
  for (let at = 0; !world.snapshot.chainValid; at++) {
    expect(at, 'blocks mined again').toBeLessThan(world.snapshot.blocks.length);
    const search = session.actions.remine(world.snapshot.blockStatus.find(check => check.status !== 'valid').index);
    await clock.advance(50_000_000, { limit: 100_000 });
    expect(await answerOf(search)).toMatchObject({ ok: true });
  }
}
// A search that does not end must fail the test, not hold it up.
const answerOf = search => Promise.race([search, new Promise(resolve => setTimeout(resolve, 0, 'no answer'))]);

describe('a session of random steps', () => {
  const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const worlds = [];
  beforeAll(async () => {
    for (const seed of SEEDS) worlds.push(await walk(seed, { steps: 200, invariants: INVARIANTS, ending: ENDING }));
    // Visitors who come back with the chain of a released version.
    for (const [i, { saved }] of released.entries()) worlds.push(await walk(100 + i, { steps: 60, saved, invariants: INVARIANTS, ending: ENDING }));
  });

  it.each(['no action throws', ...Object.keys(INVARIANTS), ...Object.keys(ENDING)])('%s', name => {
    const failed = worlds.find(world => world.failures[name]);
    if (failed) throw new Error(failed.failures[name]);
  });

  // A walk that did nothing would pass every invariant. About half of what it does today.
  const FLOORS = { 'block-accepted': 130, 'block-remined': 90, 'block-tampered': 20, 'edit-undone': 12, 'transaction-created': 50, 'payments confirmed': 30, 'payments during a search': 10,
    halvings: 25, adjustments: 5, refused: 400, 'mine aborted': 8, 'remine aborted': 12, 'invalid chains': 100, reload: 25, 'payments followed to the end': 6 };
  it('really did all of this', () => {
    const counts = {};
    for (const world of worlds) for (const [what, count] of Object.entries(world.counts)) counts[what] = (counts[what] ?? 0) + count;
    for (const [what, least] of Object.entries(FLOORS)) expect(counts[what] ?? 0, what).toBeGreaterThanOrEqual(least);
    expect(worlds[0].actions.filter(name => !counts[`${name} done`]), 'actions that never succeeded').toEqual([]);
  });
});

describe('Auto-transact', () => {
  // The refill draws a sender. With a source that always draws the same place, a draw among
  // wallets without coins would find nobody.
  it.each([0, 0.4, 0.6, 1 - 2 ** -32])('finds a payment when one wallet can pay, with a random source stuck at %s', async stuck => {
    const participants = ['WalletA', 'WalletB', 'WalletC', 'WalletD'];
    for (const miner of participants) {
      const clock = createTestClock(START);
      const session = createWorkbenchSession({ clock, search: inlineSearch(clock), config: { miningDifficulty: 1, participants, miners: [miner] } });
      const mined = session.actions.mine();
      await clock.advance(0);
      expect((await mined).ok).toBe(true);
      const random = vi.spyOn(Math, 'random').mockReturnValue(stuck);
      session.actions.setAutoTransact(true);
      await clock.advance(5000);
      random.mockRestore();
      session.dispose();
      expect(session.getSnapshot().memPool.length, `payments when only ${miner} has coins`).toBeGreaterThan(0);
    }
  });
});
