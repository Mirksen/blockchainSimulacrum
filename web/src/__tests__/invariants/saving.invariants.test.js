// What must hold for a saved chain, whatever stands in the save and whenever it is written.
// These stand for: a difficulty of zero in a save that crashed every start, a reward and other
// values taken from the save although they follow from the rest of it, a refused save that was
// deleted or replaced, a long chain written again in full after one edit, an edit lost while
// another write was running.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createBlockchain, Blockchain } from '../../lib/blockchain';
import { CHAIN_KEY, CHAIN_VERSION, saveChain, serializeChain } from '../../lib/chainStore';
import { telemetry } from '../../lib/telemetry';
import { browserStore, createTestClock, createWorkbenchSession } from '../../lib/workbenchSession';
import { buildBlockViews } from '../../components/workbench/blockView';
import { epochMark, upcomingOf } from '../../components/workbench/keyFigureText';
import { eventNote } from '../../components/workbench/eventNote';
import { chainEventsOf, keyFiguresOf, repairOf } from '../../components/workbench/workbenchModel';
import { eventfulChain, memoryStorage } from './mining';
import { changedAt, differences, fieldsOf, leavesOf, ODD_NUMBERS } from './random';

vi.mock('../../lib/wallet', async original => ({ ...await original(), deriveWallet: (await import('./random')).quickWallet }));
vi.mock('../../lib/secp256k1', async original => (await import('./random')).remembered(await original()));
// A slow machine may take its time: nothing here depends on speed.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const savedForm = chain => JSON.parse(JSON.stringify({ version: CHAIN_VERSION, ...serializeChain(chain) }));
const reportError = vi.spyOn(telemetry, 'reportError').mockImplementation(() => {});

// chainStore.js remembers that it refused a save. Two saves of new chains, the second one after
// a restart, end that, so every case starts like a new visit.
function newVisit() {
  for (let i = 0; i < 2; i++) saveChain(memoryStorage(), createBlockchain({ participants: [], miners: [] }));
  reportError.mockClear();
}

// Starts the app with `saved` in the storage and draws what the workbench reads from a chain.
function start(saved) {
  newVisit();
  const text = JSON.stringify(saved);
  const storage = memoryStorage();
  storage.setItem(CHAIN_KEY, text);
  let chain = null;
  const store = { ...browserStore(storage), load: () => (chain = browserStore(storage).load()) };
  const session = createWorkbenchSession({ store, clock: createTestClock() });
  const snapshot = session.getSnapshot();
  const figures = keyFiguresOf(snapshot);
  const events = Object.values(chainEventsOf(snapshot)).flat();
  // Genesis has no reward of its own rules; its view shows a dash there.
  const drawn = [buildBlockViews(snapshot).slice(1), figures, upcomingOf(figures), events.map(epochMark), events.map(event => eventNote(event, snapshot)),
    repairOf(snapshot.blockStatus, snapshot.tamperedEdits), snapshot.blocks.flatMap(block => block.transactions.map(snapshot.describeTx)), snapshot.memPool.map(snapshot.describeTx)];
  return { text, storage, chain, session, snapshot, drawn };
}

// What holds for every save the app opens, and for every one it does not.
function checkStart({ text, storage, chain, session, snapshot, drawn }) {
  expect(storage.getItem(CHAIN_KEY)).toBe(text);
  if (!snapshot.restored) {
    expect(reportError).toHaveBeenCalledTimes(1);
    // A visitor who goes on without a restart must not lose the save this version could not read.
    session.actions.createWallet('Extra');
    session.actions.setHalvingInterval(7);
    expect(session.getSnapshot().saveState).toBe('unavailable');
    expect(storage.getItem(CHAIN_KEY)).toBe(text);
    return;
  }
  const odd = leavesOf([drawn, snapshot.balances, snapshot.nextBlock]).filter(({ value }) => typeof value === 'number' && !(Number.isFinite(value) && value >= 0));
  expect(odd).toEqual([]);
  expect(snapshot.chainValid).toBe(snapshot.blockStatus.every(check => check.status === 'valid'));
  // The next block pays what the workbench announces, if anybody is there to mine it.
  const [miner] = chain.participants;
  if (miner) expect(chain.prepareCandidate(miner).transactions[0].outputs[0].value).toBe(snapshot.nextBlock.subsidy + snapshot.blockTemplate.fees);
  // Saving it again and opening that is the same chain once more.
  const again = savedForm(chain);
  const { badSignatures: _seen, ...twice } = savedForm(Blockchain.fromSaved(again));
  const { badSignatures: _known, ...once } = again;
  expect(differences(twice, once)).toBe('');
  if (chain.historyEdited) return;
  expect(snapshot.chainValid).toBe(true);
  const minted = snapshot.blocks.slice(1).reduce((sum, block) => sum + block.subsidy, 0);
  // One wallet named twice still holds its coins once.
  const wallets = new Map(snapshot.balances.map(({ publicKey, coins }) => [publicKey, coins]));
  expect([...wallets.values()].flat().reduce((sum, coin) => sum + coin.value, 0)).toBeLessThanOrEqual(minted);
}

// Everything JSON can hold in the place of `value`.
function otherValues(value) {
  const lists = [null, true, 0, 'x', [], {}];
  if (typeof value === 'number') return [...lists, value + 1, value / 2, -1, 0.5, 1e21, String(value)];
  if (typeof value === 'string') return [...lists, '', value.slice(0, -1), `${value.slice(0, -1)}${value.endsWith('0') ? '1' : '0'}`, value.toUpperCase(), value + value.slice(0, 2)];
  if (typeof value === 'boolean') return [null, !value, 0, 'x'];
  return Array.isArray(value) ? [...lists, [null], [...value, ...value.slice(-1)], value.slice(1)] : [...lists, [value]];
}
const shapeOf = path => path.map(key => (typeof key === 'number' ? '*' : key)).join('.');
// The fields of a save by their shape ("blocks.*.nonce"), each at a few different places.
function fieldsByShape(saved) {
  const shapes = new Map();
  for (const field of fieldsOf(saved)) {
    const shape = shapeOf(field.path);
    const found = shapes.get(shape) ?? shapes.set(shape, []).get(shape);
    const kind = ({ value }) => `${typeof value} ${Boolean(value)}`;
    if (found.length < 2 || !found.some(other => kind(other) === kind(field))) found.push(field);
  }
  return shapes;
}

const CLEAN = savedForm(eventfulChain(createBlockchain));
const EDITED = savedForm(eventfulChain(createBlockchain, { blocks: 5, edited: true }));
// The form of the first releases: without the fields that came later.
const OLD = structuredClone(CLEAN);
for (const key of ['autoBits', 'challenge', 'samples', 'targetSeconds', 'badSignatures']) delete OLD[key];
for (const block of OLD.blocks) { delete block.retarget; delete block.seconds; }
OLD.miningDifficulty = OLD.blocks.at(-1).difficulty;

// An edit that was undone again: nothing is wrong with this chain, but it was edited once.
const REPAIRED = (() => {
  const chain = eventfulChain(createBlockchain, { blocks: 5 });
  chain.tamperTransaction(3, 0, 1);
  chain.undoTamper(3);
  return savedForm(chain);
})();

describe('a save with one damaged field', () => {
  beforeEach(newVisit);

  it('has everything in it that can be saved', () => {
    expect(CLEAN.blocks.some(block => block.halved)).toBe(true);
    expect(CLEAN.blocks.some(block => block.retarget?.toBits)).toBe(true);
    expect(CLEAN.memPool.length).toBeGreaterThan(0);
    expect(EDITED.edits).toHaveLength(1);
    for (const base of [CLEAN, EDITED, OLD]) {
      const visit = start(base);
      expect(visit.snapshot.restored).toBe(true);
      checkStart(visit);
    }
  });

  // An edited chain and an old save go other ways only in some of their fields.
  const OTHER_WAY = { CLEAN: /./, EDITED: /^(blocks|edits|memPool|historyEdited|badSignatures)/, OLD: /^(?!version|genesis|name)[^.]+$/ };
  const cases = Object.entries({ CLEAN, EDITED, OLD }).flatMap(([name, saved]) => [...fieldsByShape(saved)]
    .filter(([shape]) => OTHER_WAY[name].test(shape)).map(([shape, fields]) => [name.toLowerCase(), shape, saved, fields]));
  it.each(cases)('opens or is refused, never breaks the start: %s %s', (_name, _shape, saved, fields) => {
    for (const { path, value } of fields) {
      for (const change of [[], ...otherValues(value).map(other => [other])]) {
        const damaged = changedAt(saved, path, ...change);
        try { checkStart(start(damaged)); } catch (error) {
          throw new Error(`${path.join('.')} = ${change.length ? JSON.stringify(change[0]) : 'removed'}: ${error.message}\n${'actual' in error ? differences(error.actual, error.expected) : error.stack}`, { cause: error });
        }
      }
    }
  });

  // How long a block took and why the target changed are notes: nothing else in the save says so.
  const NOTES = /^blocks\.\*\.(seconds|retarget)/;
  // An edited reward may claim less than it could, so on an edited chain nothing shows a wrong `halved`.
  const UNKNOWN = { clean: NOTES, repaired: /^blocks\.\*\.(seconds|retarget|halved)/ };
  const blockFields = Object.entries({ clean: CLEAN, repaired: REPAIRED }).flatMap(([name, saved]) => [...fieldsByShape(saved)]
    .filter(([shape]) => shape.startsWith('blocks.') && !UNKNOWN[name].test(shape)).map(([shape, fields]) => [name, shape, saved, fields]));
  it.each(blockFields)('never believes a changed field of a block: %s %s', (_name, _shape, saved, fields) => {
    expect(start(saved).snapshot).toMatchObject({ restored: true, chainValid: true });
    for (const { path, value } of fields) {
      for (const change of [[], ...otherValues(value).map(other => [other])]) {
        const { chain, snapshot } = start(changedAt(saved, path, ...change));
        // Refused, or shown as broken: nobody is told that it is fine.
        if (!snapshot.restored || !snapshot.chainValid) continue;
        expect(differences(savedForm(chain).blocks, saved.blocks), `${path.join('.')} = ${change.length ? JSON.stringify(change[0]) : 'removed'}`).toBe('');
      }
    }
  });
});

describe('a setting in a save', () => {
  // Saved name -> what sets it on a chain. A new number in the save must be added here or below.
  const SETTERS = { miningDifficulty: 'requestDifficulty', halvingEvent: 'setHalvingInterval', targetSeconds: 'setTargetSeconds' };
  const NOT_SET = ['version', 'blockReward', 'autoBits'];

  it('is known here', () => {
    expect(Object.keys(CLEAN).filter(key => typeof CLEAN[key] === 'number' && !NOT_SET.includes(key)).sort()).toEqual(Object.keys(SETTERS).sort());
  });

  it.each(Object.entries(SETTERS))('%s: the save opens with exactly the values %s takes', (key, setter) => {
    const numbers = [...ODD_NUMBERS.filter(value => typeof value === 'number'), ...Array.from({ length: 20 }, (_, i) => i), 99, 100, 101, 599, 600, 601, 209999, 210001];
    const fresh = savedForm(createBlockchain({ participants: [], miners: [] }));
    for (const old of ['autoBits', 'challenge', 'samples']) delete fresh[old];
    const verdicts = numbers.map(value => {
      const chain = createBlockchain({ participants: [], miners: [] });
      let opens = true;
      try { Blockchain.fromSaved({ ...fresh, [key]: value }); } catch { opens = false; }
      return { value, opens, set: chain[setter](value).outcome !== 'invalid' };
    });
    expect(verdicts.filter(({ opens, set }) => opens !== set)).toEqual([]);
    expect(verdicts.filter(({ opens }) => opens).length).toBeGreaterThan(5);
  });
});

describe('a save this version refuses', () => {
  // The visitor's own restart is what ends it (chainStore.js), whatever came before it.
  it.each([['as the first action', []], ['after other actions', ['createWallet', 'setHalvingInterval']]])('makes room for a new chain after a restart %s', (_when, before) => {
    const { session, storage, snapshot } = start({ ...CLEAN, targetSeconds: 1e6 });
    expect(snapshot.restored).toBe(false);
    for (const action of before) session.actions[action](action === 'createWallet' ? 'Extra' : 7);
    session.actions.reset();
    session.actions.createWallet('Later');
    expect(session.getSnapshot().saveState).toBe('saved');
    newVisit();
    expect(browserStore(storage).load()?.participants.map(p => p.name)).toContain('Later');
  });
});
