// A visitor who tries everything: a repeatable random walk over the workbench session. It calls
// every action the session has, also with odd arguments, also while a search runs, lets time
// pass, reloads the page and restarts the chain. After every step it asks each invariant.
//
// The list of actions comes from the session itself. A new action needs an entry in ACTIONS
// below, or the walk fails, so it is covered from its first day.
import { vi } from 'vitest';
import { Blockchain, createBlockchain } from '../../lib/blockchain';
import { runSearch } from '../../lib/powSearch';
import { createTestClock, createWorkbenchSession, memoryStore } from '../../lib/workbenchSession';
import { differences, ODD_NUMBERS, seeded } from './random';

export const START = Date.UTC(2030, 0, 1);
const CONFIG = { miningDifficulty: 1, halvingEvent: 4, participants: ['MinerA', 'MinerB', 'WalletC', 'WalletD'], miners: ['MinerA', 'MinerB'] };
// More attempts than this take too long for a test: such a search only ends when it is stopped.
const MAX_ATTEMPTS = 12_000;

const miners = w => w.snapshot.participants.filter(p => p.isMiner).map(p => p.name);
const names = w => w.snapshot.participants.map(p => p.name);
const height = w => w.snapshot.blocks.length - 1;
const oneOf = (w, list) => (w.random.chance(0.9) ? w.random.pick(list) : 'Nobody');
const numberOr = (w, value) => (w.random.chance(0.85) ? value : w.random.pick(ODD_NUMBERS));
const newName = w => (w.random.chance(0.8) ? `New${w.steps.length}` : w.random.pick([...names(w), '', 'x', 'far too long for a name', null]));
const blockOf = w => numberOr(w, w.random.int(1, Math.max(1, height(w))));
const broken = w => w.snapshot.blockStatus.find(check => check.status !== 'valid')?.index;
const pendingId = w => (w.snapshot.memPool.length ? w.random.pick(w.snapshot.memPool).createHash() : 'unknown');
const amountFor = (w, sender) => {
  const balance = Math.round((w.snapshot.balances.find(entry => entry.name === sender)?.balance ?? 0) * 1e8);
  return w.random.int(1, Math.max(2, Math.floor(balance / w.random.int(1, 6)))) / 1e8;
};

/**
 * Every action of the session:
 *   args    the arguments of one call
 *   weight  how often it comes, compared with the others (1)
 *   race    it starts a search and answers with a promise
 *   stops   it may end a running search
 *   keeps   what it never touches: 'chain' (the whole save) or 'blocks' (blocks and mempool)
 *   shows   what the snapshot says after a success: [shown, asked for]
 */
const ACTIONS = {
  mine: { weight: 24, race: true, args: () => [] },
  startDemo: { weight: 2, race: true, args: () => [] },
  remine: { weight: 8, race: true, args: w => [broken(w) !== undefined && w.random.chance(0.85) ? broken(w) : blockOf(w)] },
  pause: { weight: 2, stops: true, keeps: 'chain', args: () => [] },
  setAutoMine: { weight: 2, keeps: 'chain', args: w => [w.random.chance(0.6)], shows: (s, [on]) => [s.settings.autoMine, on] },
  setAutoTransact: { weight: 2, keeps: 'chain', args: w => [w.random.chance(0.6)], shows: (s, [on]) => [s.settings.autoTransact, on] },
  followPayment: { keeps: 'chain', args: w => [w.random.chance(0.8) ? pendingId(w) : null], shows: (s, [txid]) => [s.followedPayment?.txid ?? null, txid] },
  predictPayment: { weight: 3, keeps: 'chain', args: w => [w.snapshot.followedPayment?.txid ?? 'unknown', w.snapshot.blocks.length - (w.random.chance(0.2) ? 1 : 0), w.random.chance(0.5)],
    shows: (s, [, at, included]) => [s.followedPayment.prediction, { height: at, included }] },
  createTransaction: { weight: 14, args: w => {
    const rich = w.snapshot.balances.filter(entry => entry.balance > 0).map(entry => entry.name);
    const sender = oneOf(w, rich.length && w.random.chance(0.8) ? rich : names(w));
    const others = names(w).filter(name => name !== sender);
    return [sender, oneOf(w, w.random.chance(0.95) ? others : names(w)), numberOr(w, amountFor(w, sender)), w.random.pick(['', '', 'Invoice 7', 'x'.repeat(80), 'x'.repeat(81), undefined]), numberOr(w, w.random.pick([0, 1, 2, 5, 20, 0.5]))];
  } },
  setDifficulty: { weight: 2, keeps: 'blocks', args: w => (w.random.chance(0.3) ? [6, { source: 'challenge' }] : [numberOr(w, w.random.pick([1, 1, 2, 2, 3]))]),
    shows: (s, [value]) => [s.difficulty, Number(value)] },
  resumeAdjustment: { weight: 3, keeps: 'blocks', args: () => [], shows: s => [s.nextBlock.challenge, false] },
  setHalvingInterval: { weight: 2, keeps: 'blocks', args: w => [numberOr(w, w.random.int(2, 9))], shows: (s, [value]) => [s.halvingInterval, Number(value)] },
  setTargetBlockTime: { weight: 2, keeps: 'blocks', args: w => [numberOr(w, w.random.pick([1, 2, 5, 10, 20, 60, 600]))], shows: (s, [value]) => [s.targetSeconds, Number(value)] },
  tamper: { weight: 4, args: w => {
    const at = blockOf(w);
    return [at, w.random.int(0, Math.max(0, (w.snapshot.blocks[at]?.transactions.length ?? 1) - 1)), numberOr(w, w.random.pick([0.5, 1, 2, 3.125, 50]))];
  } },
  undo: { weight: 5, args: w => [w.snapshot.tamperedEdits.length && w.random.chance(0.9) ? w.random.pick(w.snapshot.tamperedEdits).blockIndex : blockOf(w)] },
  createWallet: { keeps: 'blocks', args: w => [newName(w)] },
  createMiner: { keeps: 'blocks', args: w => [newName(w)] },
  renameMiner: { keeps: 'blocks', args: w => [oneOf(w, names(w)), newName(w)], shows: (s, [, next]) => [s.participants.filter(p => p.name === next).length, 1] },
  backMiner: { keeps: 'chain', args: w => [w.random.chance(0.7) ? oneOf(w, names(w)) : null], shows: (s, [name]) => [s.backedMiner, name] },
  toggleMiner: { keeps: 'blocks', args: w => [oneOf(w, names(w))] },
  setMinerShare: { keeps: 'blocks', args: w => [oneOf(w, miners(w)), numberOr(w, w.random.int(5, 90))] },
  setSlowMotion: { keeps: 'chain', args: w => [w.random.chance(0.5)], shows: (s, [on]) => [s.settings.slowMotion, on] },
  setSigner: { keeps: 'chain', args: w => [w.random.chance(0.5) ? null : { current: () => ({ name: 'Synthetic', commitment: 'ab'.repeat(32) }), submit: () => {} }] },
  reset: { stops: true, args: w => [w.random.pick([undefined, {}, { difficulty: 1 }, { difficulty: 2 }, { difficulty: 6, challenge: true }, { difficulty: w.random.pick(ODD_NUMBERS) }])] }
};

// The save without the notes about signatures: they are a cache of checks this visit has made.
const savedText = chain => JSON.stringify({ ...chain.toSaved(), badSignatures: undefined });
const shown = value => (typeof value === 'object' && value?.submit ? 'signer' : typeof value === 'number' ? String(value) : JSON.stringify(value) ?? 'undefined');

/**
 * Walks `steps` steps from `seed`, on a new chain or on a `saved` one, and asks every one of `invariants` ({ name: (world, step) => {} },
 * which throw) after each. Returns the world: `failures` by invariant, `counts` of what happened.
 */
export async function walk(seed, { steps, invariants, ending = {}, saved = null }) {
  const random = seeded(seed);
  const clock = createTestClock(START);
  const spies = [vi.spyOn(Date, 'now').mockImplementation(clock.now), vi.spyOn(Math, 'random').mockImplementation(random.next)];
  const store = memoryStore();
  const world = {
    seed, random, clock, store, actions: Object.keys(ACTIONS), steps: [], failures: {}, counts: {}, chain: saved ? Blockchain.fromSaved(structuredClone(saved)) : createBlockchain(CONFIG), saved, session: null, race: null,
    get snapshot() { return world.session.getSnapshot(); },
    count(what) { world.counts[what] = (world.counts[what] ?? 0) + 1; },
    config: CONFIG
  };
  const save = store.save;
  store.save = chain => { world.chain = chain; return save(chain); };
  // The search of the app without its real pauses. Each batch of attempts takes a random time on
  // the test clock, so races overlap with other actions and take as long as their work.
  const search = async options => {
    const pace = random.int(20, 900);
    const { weights } = options.control;
    const found = await runSearch({ ...options, control: { weights, slow: false }, batch: 5, limit: MAX_ATTEMPTS,
      yieldControl: () => new Promise(resolve => clock.setTimeout(resolve, pace)) }, { mode: 'inline' });
    if (found.status !== 'exhausted' || options.signal.aborted) return found;
    await new Promise(resolve => options.signal.addEventListener('abort', resolve, { once: true }));
    return { ...found, status: 'stopped' };
  };
  let published = [];
  const open = chain => {
    world.session = createWorkbenchSession({ chain, search, clock, store, config: CONFIG });
    world.leave = world.session.subscribe((events, snapshot) => { published.push({ events, snapshot, at: clock.now() }); });
    const unknown = Object.keys(world.session.actions).filter(name => !ACTIONS[name]);
    if (unknown.length) throw new Error(`The session has new actions: ${unknown.join(', ')}. Say in ACTIONS (invariants/world.js) how to call them.`);
  };
  const look = () => ({ snapshot: world.snapshot, saved: savedText(world.chain), at: clock.now(), race: world.race });
  const fail = (name, error) => {
    // The message of a comparison leaves out the values, and the runner no longer knows them here.
    const values = error && 'actual' in error ? `\n${differences(error.actual, error.expected)}` : '';
    world.failures[name] ??= `${error?.message ?? error}${values}\n\nSeed ${seed}, step ${world.steps.length}. Steps so far:\n${world.steps.map((text, i) => `${i + 1}. ${text}`).join('\n')}`;
  };
  const ask = (checks, step) => {
    for (const [name, check] of Object.entries(checks)) {
      if (world.failures[name]) continue;
      try { check(world, step); } catch (error) { fail(name, error); }
    }
  };
  // One step: what was there before, what was called, what it answered and what was published.
  const take = async (name, args, run) => {
    world.steps.push(args ? `${name}(${args.map(shown).join(', ')})` : name);
    world.count(name);
    const step = { name, args, rules: ACTIONS[name] ?? {}, before: look(), outcome: null };
    published = [];
    await run(step);
    Object.assign(step, { after: look(), published });
    for (const { events } of published) for (const event of events) world.count(event.type);
    if (step.outcome && !step.outcome.ok) world.count('refused');
    if (step.outcome?.ok && !step.rules.race) world.count(`${name} done`);
    ask(invariants, step);
    return step;
  };
  world.act = (name, args) => take(name, args, async step => {
    const answer = world.session.actions[name](...args);
    if (!ACTIONS[name].race) { step.outcome = answer; return; }
    // Give a refusal the time to arrive; a search that began stays open and other steps go on.
    const race = { name, startedAt: clock.now(), outcome: null };
    race.promise = answer.then(outcome => { race.outcome = outcome; if (world.race === race) world.race = null; world.count(`${name} ${outcome.ok ? 'done' : outcome.reason}`); });
    const running = world.snapshot.run;
    for (let i = 0; i < 20 && !race.outcome; i++) await Promise.resolve();
    if (race.outcome) step.outcome = race.outcome;
    else if (running.kind !== 'idle') world.race = race;
  });
  world.wait = ms => take(`wait ${ms} ms`, null, () => clock.advance(ms));
  // Waits like a visitor who wants to see the block; a search that is too hard goes on.
  world.finish = () => take('wait for the block', null, async () => {
    for (let i = 0; i < 40 && world.snapshot.run.kind !== 'idle'; i++) await clock.advance(5000);
  });
  world.reload = () => take('reload', null, () => {
    world.session.dispose();
    world.leave();
    world.race = null;
    // Nothing is saved before the first change: such a visitor starts again.
    const saved = store.load();
    if (saved) world.chain = saved;
    open(world.chain);
  });
  try {
    open(world.chain);
    if (random.chance(0.5)) await world.act('startDemo', []);
    const table = Object.entries(ACTIONS).flatMap(([name, { weight = 1 }]) => Array(weight).fill(name));
    while (world.steps.length < steps) {
      const busy = world.snapshot.run.kind !== 'idle';
      if (busy && random.chance(0.4)) await world.finish();
      else if (random.chance(0.2)) await world.wait(random.pick([10, 700, 3000, 20_000]));
      else if (random.chance(0.03)) await world.reload();
      else {
        // A search that is still running after a long wait is too hard; Pause ends it.
        if (busy && world.steps.at(-1) === 'wait for the block') {
          await world.act('pause', []);
          if (random.chance(0.5)) await world.act(...random.pick([['resumeAdjustment', []], ['reset', [{ difficulty: 1 }]]]));
          continue;
        }
        // Mostly repair a broken chain, or nothing else could happen any more.
        const name = !world.snapshot.chainValid && random.chance(0.4) ? random.pick(['undo', 'remine', 'remine']) : random.pick(table);
        await world.act(name, ACTIONS[name].args(world));
      }
    }
    for (const [name, end] of Object.entries(ending)) {
      try { await end(world); } catch (error) { fail(name, error); }
    }
  } catch (error) {
    fail('no action throws', error);
  } finally {
    world.session?.dispose();
    await clock.advance(60_000);
    for (const spy of spies) spy.mockRestore();
  }
  return world;
}
