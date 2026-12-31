// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { CHAIN_EXPERIMENTS, experimentOf, initialProgress, MISSIONS, reduce, STORAGE_KEY } from '../lib/missions';
import { START_KEY } from '../lib/startChoice';
import { telemetry } from '../lib/telemetry';
import { COMPLETE } from './fixtures/missionEvents';
import { loadNameLine } from './arrived';

// Keep real App, rail, start question, progress storage and Workbench with a test session. Lab
// internals are covered separately; their evidence callbacks exercise the real App wiring here.
// No signer: the simulator's blocks are signed for nobody's leaderboard entry.
vi.mock('../hooks/useMinerIdentity', () => ({ useMinerIdentity: () => ({ name: 'Not-Satoshi-4', setName: () => {}, signer: null }) }));
// The real client without a token, with track recorded: the counting events of App.
vi.mock('../lib/telemetry', async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, telemetry: { ...actual.telemetry, track: vi.fn(async () => false) } };
});
// A test session: an in-memory store and a clock only the test moves (lib/workbenchSession.js),
// over synthetic fixture keys instead of BIP39 derivation (covered in wallet.test.js).
// The clock of the mounted session is the test's, so a test can let a race finish.
const fixtureKeys = vi.hoisted(() => ({ wallet: 0, clock: null }));
vi.mock('../lib/wallet', async importOriginal => ({ ...await importOriginal(), deriveWallet: () => {
  const privateKey = new Uint8Array(32);
  privateKey[31] = ++fixtureKeys.wallet % 250 + 1;
  return { privateKey, seedPhrase: 'synthetic wallet fixture' };
} }));
vi.mock('../hooks/useWorkbenchSession', async importOriginal => {
  const actual = await importOriginal();
  const { useState } = await import('react');
  const { createTestClock, inlineSearch, memoryStore } = await import('../lib/workbenchSession');
  return { ...actual, useWorkbenchSession: config => {
    const [clock] = useState(createTestClock);
    fixtureKeys.clock = clock;
    return actual.useWorkbenchSession({ ...config, miningDifficulty: 1 }, { store: memoryStore(), clock, search: inlineSearch(clock) });
  } };
});
// The real Workbench; beside it the coach App hands it, for the assertions on free play.
vi.mock('../components/workbench/Workbench', async importOriginal => {
  const { Workbench } = await importOriginal();
  return { Workbench: props => <><span data-testid="workbench-coach" hidden>{props.coach?.target ?? 'Free play'}</span><Workbench {...props} /></> };
});
vi.mock('../components/workbench/TopBar', () => ({ TopBar: ({ onNavigate, onOpenStart }) =>
  <nav><button onClick={onOpenStart}>Choose a starting point</button><button onClick={() => onNavigate('hash-lab')}>Hash lab</button>
    <button onClick={() => onNavigate('workbench')}>Workbench</button></nav> }));
vi.mock('../components/workbench/LeaderboardTicker', () => ({ LeaderboardTicker: () => null }));
// The evidence a stubbed screen reports when the test presses its Send evidence button.
const lab = vi.hoisted(() => ({ events: [] }));
vi.mock('../components/HashLab', () => ({ HashLab: ({ lesson, coach, onLessonEvent }) =>
  <section aria-label="Hash experiment">
    <span>{lesson ?? 'Free hash lab'}</span><span>{coach?.target ?? 'No coach'}</span>
    <button onClick={() => onLessonEvent?.({ type: 'manual_hash_found', hash: '0' + 'a'.repeat(63) })}>Complete manual proof</button>
    <button onClick={() => lab.events.forEach(event => onLessonEvent?.(event))}>Send evidence</button>
  </section> }));
// The real Chain lab around stubbed experiments (the repair stays real, it is part of ChainLab). A stub
// shows the coach it is handed and reports what its real experiment reports: the reset first
// (ForkExperiment: fork_reset, MerkleProof: lesson_reset), then the evidence the test hands it. Like
// MerkleProof, the Merkle stub also reports lesson_reset when it leaves.
const labStub = vi.hoisted(() => (name, { useEffect }, { reset = null, resetOnLeave = false } = {}) =>
  function LabStub({ onLessonEvent, coach }) {
    useEffect(() => () => { if (resetOnLeave) onLessonEvent?.({ type: 'lesson_reset' }); }, [onLessonEvent]);
    return <section aria-label={`Stub experiment ${name}`}>
      <span>{coach?.target ?? 'No coach'}</span>
      <button onClick={() => [...(reset ? [{ type: reset }] : []), ...lab.events].forEach(event => onLessonEvent?.(event))}>
        Send evidence</button>
    </section>;
  });
vi.mock('../components/ForkExperiment', async () => ({ ForkExperiment: labStub('fork', await import('react'), { reset: 'fork_reset' }) }));
vi.mock('../components/NodeViews', async () => ({ NodeViews: labStub('nodes', await import('react')) }));
vi.mock('../components/DoubleSpendExperiment', async () => ({ DoubleSpendExperiment: labStub('confirmations', await import('react')) }));
vi.mock('../components/SignatureExperiment', async () => ({ SignatureExperiment: labStub('keys', await import('react')) }));
vi.mock('../components/MerkleProof', async () => ({
  MerkleProof: labStub('merkle', await import('react'), { reset: 'lesson_reset', resetOnLeave: true }) }));
// The course host has its own tests; here it shows what App hands it and replays the
// evidence of the first scene.
vi.mock('../components/basics/BasicsCourse', () => ({ BasicsCourse: ({ coach, onLessonEvent }) =>
  <section aria-label="Basics course">
    <span>{coach?.target ?? 'No coach'}</span><span>{onLessonEvent ? 'Guided basics' : 'Free basics'}</span>
    <button onClick={() => ['photo', 'double-spend', 'rejected'].forEach(kind => onLessonEvent?.({ type: 'copy_tried', kind }))}>
      Complete the copy problem</button>
    <button onClick={() => lab.events.forEach(event => onLessonEvent?.(event))}>Send evidence</button>
  </section> }));

const RAIL = 'proofofwork-rail-collapsed';
const BASICS = MISSIONS.filter(mission => mission.chapter === 'basics').map(mission => mission.id);
const LOAD = { timeout: 30000 };
const startQuestion = () => screen.queryByRole('region', { name: 'Where do you want to start?' });
const rail = () => within(document.querySelector('.wb-rail'));
const mobile = () => within(document.querySelector('.wb-mbar'));
const collapsed = () => document.querySelector('.app-shell').classList.contains('is-rail-collapsed');
const reload = () => { cleanup(); render(<App />); };
const course = () => screen.findByRole('region', { name: 'Basics course' }, LOAD);
const completedCounts = () => telemetry.track.mock.calls.filter(([name]) => name === 'mission_completed').map(([, properties]) => properties);

beforeAll(() => loadNameLine(<App />));
beforeEach(() => {
  telemetry.track.mockClear();
  localStorage.clear();
  // A returning visitor who answered the start question with "Just let me play"
  // (the first visit itself: AppStart.test.jsx).
  localStorage.setItem(START_KEY, 'play');
  localStorage.setItem('proofofwork-step-by-step', '1');
  history.replaceState(null, '', '/');
  vi.stubGlobal('requestAnimationFrame', callback => callback());
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('optional missions in App', () => {
  it('starts in free play everywhere and stays there after reload', () => {
    render(<App />);
    expect(collapsed()).toBe(true);
    expect(startQuestion()).toBeNull();
    expect(screen.getByTestId('workbench-coach').textContent).toBe('Free play');
    expect(mobile().getByRole('button', { name: 'Open missions' }).textContent).toBe('Missions');
    expect(document.activeElement).toBe(document.body);
    reload();
    expect(startQuestion()).toBeNull();
    expect(collapsed()).toBe(true);
  });

  it('keeps the free labs usable without touching progress', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Hash lab', exact: true }));
    expect(await screen.findByText('Free hash lab', {}, LOAD)).toBeTruthy();
    expect(screen.getByText('No coach')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Complete manual proof' }));
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).completed).toEqual([]);
    reload();
    expect(startQuestion()).toBeNull();
    expect(collapsed()).toBe(true);
  });

  it('remembers explicit expansion and collapse without losing completed missions', async () => {
    const progress = { ...initialProgress(), completed: BASICS };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    render(<App />);
    fireEvent.click(rail().getByRole('button', { name: 'Missions – expand' }));
    expect(localStorage.getItem(RAIL)).toBeNull();
    expect(screen.getByTestId('workbench-coach').textContent).toBe('Free play');
    fireEvent.click(rail().getByRole('button', { name: 'Go to Hash lab' }));
    expect(localStorage.getItem(RAIL)).toBe('0');
    expect(await screen.findByText('work', {}, LOAD)).toBeTruthy();
    reload();
    expect(collapsed()).toBe(false);
    expect(document.querySelector('.wb-rail .mission-rail-xp').textContent).toBe('100 XP1 badge6 of 20 done');
    fireEvent.click(rail().getByRole('button', { name: 'Show me' }));
    expect(await screen.findByText('work', {}, LOAD)).toBeTruthy();
    expect(screen.getByText('hash-lab.search')).toBeTruthy();
    fireEvent.click(rail().getByRole('button', { name: 'Collapse mission rail' }));
    expect(await screen.findByText('Free hash lab', {}, LOAD)).toBeTruthy();
    expect(screen.getByText('No coach')).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual(progress);
    reload();
    expect(collapsed()).toBe(true);
    expect(localStorage.getItem(RAIL)).toBe('1');
  });

  it('starts missions voluntarily in the course and preserves newly earned progress when hidden', async () => {
    render(<App />);
    fireEvent.click(rail().getByRole('button', { name: 'Missions – expand' }));
    expect(collapsed()).toBe(false);
    expect(location.hash).toBe('');
    fireEvent.click(rail().getByRole('button', { name: 'Go to Basics' }));
    await course();
    expect(location.hash).toBe('#/basics');
    expect(screen.getByText('basics.copy-photo')).toBeTruthy();
    expect(screen.getByText('Guided basics')).toBeTruthy();
    expect(completedCounts()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Complete the copy problem' }));
    expect(completedCounts()).toEqual([]);
    fireEvent.click(await rail().findByText('The coin is already spent', {}, LOAD));
    expect(document.querySelector('.wb-rail .mission-rail-xp').textContent).toBe('10 XP0 badges1 of 20 done');
    expect(completedCounts()).toEqual([{ mission: 'copy-problem' }]);
    fireEvent.click(rail().getByRole('button', { name: 'Collapse mission rail' }));
    reload();
    expect(collapsed()).toBe(true);
    expect(startQuestion()).toBeNull();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).completed).toEqual(['copy-problem']);
    // Hiding the missions and the reload count nothing more.
    expect(completedCounts()).toEqual([{ mission: 'copy-problem' }]);
  });

  it('enables lessons from mobile access, then hides tasks and coaches using Hide missions', async () => {
    render(<App />);
    fireEvent.click(mobile().getByRole('button', { name: 'Open missions' }));
    expect(collapsed()).toBe(true);
    const sheet = screen.getByRole('dialog', { name: 'Missions' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Go to Basics' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await course();
    expect(screen.getByText('basics.copy-photo')).toBeTruthy();
    fireEvent.click(mobile().getByRole('button', { name: 'Hide missions' }));
    expect(collapsed()).toBe(true);
    expect(screen.getByText('Free basics')).toBeTruthy();
    expect(screen.getByText('No coach')).toBeTruthy();
    reload();
    expect(mobile().getByRole('button', { name: 'Open missions' }).textContent).toBe('Missions');
  });

  it.each(['invalid', null])('defaults to collapsed for an absent or invalid preference (%s)', stored => {
    if (stored !== null) localStorage.setItem(RAIL, stored);
    render(<App />);
    expect(collapsed()).toBe(true);
  });

  it('honours an existing expanded preference', () => {
    localStorage.setItem(RAIL, '0');
    render(<App />);
    expect(collapsed()).toBe(false);
    expect(startQuestion()).toBeNull();
    expect(screen.getByTestId('workbench-coach').textContent).toBe('basics.copy-photo');
  });

  it('lets both mission lists close over the same free lesson without changing guidance', async () => {
    history.replaceState(null, '', '/#/chain-lab/keys');
    render(<App />);
    const lab = await screen.findByRole('region', { name: 'Stub experiment keys' }, LOAD);
    const length = history.length;
    fireEvent.click(rail().getByRole('button', { name: 'Missions – expand' }));
    expect(document.activeElement).toBe(rail().getByRole('button', { name: 'Collapse mission rail' }));
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(document.activeElement).toBe(rail().getByRole('button', { name: 'Missions – expand' }));
    fireEvent.click(mobile().getByRole('button', { name: 'Open missions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close missions' }));
    expect(document.activeElement).toBe(mobile().getByRole('button', { name: 'Open missions' }));
    expect(screen.getByRole('region', { name: 'Stub experiment keys' })).toBe(lab);
    expect(within(lab).getByText('No coach')).toBeTruthy();
    expect(location.hash).toBe('#/chain-lab/keys');
    expect(history.length).toBe(length);
    expect(localStorage.getItem(RAIL)).toBeNull();
  });

  it('reports failed mission writes separately from chain storage and recovers after a successful write', async () => {
    const write = Storage.prototype.setItem;
    let blocked = true;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      if (key === STORAGE_KEY && blocked) throw new DOMException('Full', 'QuotaExceededError');
      write.call(this, key, value);
    });
    render(<App />);
    fireEvent.click(rail().getByRole('button', { name: 'Missions – expand' }));
    expect(rail().getByText(/^Only for this visit/)).toBeTruthy();
    fireEvent.click(mobile().getByRole('button', { name: 'Open missions' }));
    expect(mobile().getByText(/^Only for this visit/)).toBeTruthy();
    fireEvent.click(mobile().getByRole('button', { name: 'Go to Basics' }));
    await course();
    expect(localStorage.getItem(RAIL)).toBe('0');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    blocked = false;
    fireEvent.click(screen.getByRole('button', { name: 'Complete the copy problem' }));
    expect(rail().getByText(/Your progress stays in this browser/)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).review).toBe('copy-problem');
    fireEvent.click(mobile().getByRole('button', { name: /Open missions$/ }));
    expect(mobile().getByText(/Your mission progress stays in this browser/)).toBeTruthy();
  });

  it('completes a workbench mission end to end: the real Workbench, session and evidence', async () => {
    const before = MISSIONS.findIndex(mission => mission.id === 'send-first-coin');
    localStorage.setItem(RAIL, '0');
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...initialProgress(), completed: MISSIONS.slice(0, before).map(mission => mission.id) }));
    render(<App />);
    expect(screen.getByTestId('workbench-coach').textContent).toBe('workbench.start-demo');
    const race = async name => {
      fireEvent.click(screen.getByRole('button', { name, exact: true }));
      await act(() => fixtureKeys.clock.advance(0));
    };
    // The demo's block and its distribution are no transaction of the learner's.
    await race('Start demo');
    expect(screen.getByTestId('workbench-coach').textContent).toBe('workbench.new-transaction');
    expect(screen.getByText(/Block #1 is on the chain/)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).completed).toHaveLength(before);
    // The missions loaded as completed are not counted.
    expect(completedCounts()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'New transaction' }));
    const form = screen.getByRole('form', { name: 'New transaction' });
    fireEvent.change(within(form).getByLabelText('From'), { target: { value: 'Alice' } });
    fireEvent.change(within(form).getByLabelText('To'), { target: { value: 'Bob' } });
    fireEvent.change(within(form).getByLabelText(/^Amount/), { target: { value: '0.1' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add to mempool' }));
    expect(screen.queryByRole('form', { name: 'New transaction' })).toBeNull();
    expect(completedCounts()).toEqual([]);
    fireEvent.click(await rail().findByRole('button', { name: 'Zero' }, LOAD));
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).completed).toEqual(MISSIONS.slice(0, before + 1).map(mission => mission.id));
    expect(completedCounts()).toEqual([{ mission: 'send-first-coin' }]);
  });

  it('keeps controls usable for this visit when storage is blocked', async () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError'); });
    render(<App />);
    const welcome = await screen.findByRole('dialog', { name: 'Welcome to Panorama' }, LOAD);
    fireEvent.click(within(welcome).getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Choose a starting point' }));
    expect(await screen.findByRole('region', { name: 'Where do you want to start?' }, LOAD)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Just let me play/ }));
    expect(startQuestion()).toBeNull();
    expect(collapsed()).toBe(true);
    fireEvent.click(rail().getByRole('button', { name: 'Missions – expand' }));
    expect(collapsed()).toBe(false);
    expect(rail().getByText(/Only for this visit/)).toBeTruthy();
    fireEvent.click(rail().getByRole('button', { name: 'Go to Panorama' }));
    // A player's track starts at the first workbench mission, so the workbench stays open.
    expect(screen.getByTestId('workbench-coach').textContent).toBe('workbench.start-demo');
    fireEvent.click(rail().getByRole('button', { name: 'Collapse mission rail' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hash lab', exact: true }));
    expect(await screen.findByText('Free hash lab', {}, LOAD)).toBeTruthy();
    expect(startQuestion()).toBeNull();
  });
});

// Every mission outside the workbench, as missions.js lists it (issue #111): its screen gets the
// coach and the screen's evidence advances it, while no foreign Chain lab experiment changes its
// progress. Switching experiments still reports fork_reset, which restarts some missions by design;
// the check starts after each switch.
describe('every mission outside the workbench', () => {
  const saved = () => JSON.parse(localStorage.getItem(STORAGE_KEY));
  const editBlockOne = () => fireEvent.change(screen.getByLabelText('Block 1 data'), { target: { value: 'Edited fixture record' } });
  const send = events => { lab.events = events; fireEvent.click(screen.getByRole('button', { name: 'Send evidence' })); };
  // The coach as a stub shows it, or as the real Chain lab marks it.
  const coached = target => Boolean(screen.queryByText(target) ??
    document.querySelector(`.coach-mark.is-active[data-coach-target="${target}"]`));
  const opened = (view, experiment) => view === 'basics' ? course()
    : view === 'hash-lab' ? screen.findByRole('region', { name: 'Hash experiment' }, LOAD)
    : experiment === 'repair' ? screen.findByLabelText('Block 1 data', {}, LOAD)
    : screen.findByRole('region', { name: `Stub experiment ${experiment}` }, LOAD);
  const openExperiment = experiment => {
    act(() => { history.pushState(null, '', `#/chain-lab/${experiment}`); dispatchEvent(new HashChangeEvent('hashchange')); });
    return opened('chain-lab', experiment);
  };
  // What an experiment reports while it is explored: the repair edits and resets the real chain, a
  // stub reports the evidence of every mission that runs in it.
  const explore = experiment => {
    if (experiment !== 'repair') {
      send(MISSIONS.filter(mission => mission.view === 'chain-lab' && experimentOf(mission.id) === experiment).flatMap(mission => COMPLETE[mission.id]));
      return;
    }
    editBlockOne();
    fireEvent.click(screen.getByRole('button', { name: 'Reset chain lab' }));
  };
  const outside = MISSIONS.filter(mission => mission.view !== 'workbench');

  it('covers each Basics, Hash lab and Chain lab mission', () => {
    expect(new Set(outside.map(mission => mission.view))).toEqual(new Set(['basics', 'hash-lab', 'chain-lab']));
  });

  it.each(outside.map(mission => [mission.id, mission]))('%s: coach and evidence on its screen, none from a foreign experiment', async (_id, mission) => {
    const start = { ...initialProgress(), completed: MISSIONS.slice(0, MISSIONS.indexOf(mission)).map(other => other.id) };
    localStorage.setItem(RAIL, '0');
    localStorage.setItem(STORAGE_KEY, JSON.stringify(start));
    render(<App />);
    fireEvent.click(rail().getByRole('button', { name: 'Show me' }));
    const own = mission.view === 'chain-lab' ? experimentOf(mission.id) : null;
    await opened(mission.view, own);
    expect(coached(mission.steps[0].target)).toBe(true);
    const [first] = COMPLETE[mission.id];
    if (own === 'repair') editBlockOne();
    else send([first]);
    const advanced = reduce(start, first, 'guided');
    expect(advanced).not.toBe(start);
    expect(saved()).toEqual(advanced);
    for (const experiment of CHAIN_EXPERIMENTS.filter(other => other !== own)) {
      await openExperiment(experiment);
      const before = saved();
      explore(experiment);
      expect(saved(), `after exploring ${experiment}`).toEqual(before);
    }
  });
});

// Free play suggests the next workbench mission in the Next block card (web/DESIGN.md, "Mission rail").
describe('the free-play suggestion', () => {
  const FIRST_WORKBENCH = MISSIONS.findIndex(mission => mission.view === 'workbench');
  const playProgress = { ...initialProgress(), skipped: MISSIONS.slice(0, FIRST_WORKBENCH).map(mission => mission.id) };
  const suggestion = () => document.querySelector('.next-block .next-block-suggestion');
  const startDemo = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Start demo', exact: true }));
    await act(() => fixtureKeys.clock.advance(0));
    // Block #1 is mined: the card now prepares #2 (the demo recap only shows with guidance on).
    expect(screen.getByRole('region', { name: /^Next block 2(,|$)/ })).toBeTruthy();
  };

  it('appears after block #1, names the next mission and opens the missions on its step', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(playProgress));
    render(<App />);
    expect(suggestion()).toBeNull();
    await startDemo();
    expect(suggestion().textContent).toContain('Want a goal? Next mission: Send your first coin.');
    expect(screen.getByTestId('workbench-coach').textContent).toBe('Free play');
    fireEvent.click(within(suggestion()).getByRole('button', { name: 'Start mission' }));
    expect(collapsed()).toBe(false);
    expect(localStorage.getItem(RAIL)).toBe('0');
    expect(location.hash).toBe('');
    expect(screen.getByTestId('workbench-coach').textContent).toBe('workbench.new-transaction');
    expect(suggestion()).toBeNull();
    // Hidden again, the missions were chosen once: the line stays away, also after a reload.
    fireEvent.click(rail().getByRole('button', { name: 'Collapse mission rail' }));
    expect(collapsed()).toBe(true);
    expect(suggestion()).toBeNull();
    reload();
    await startDemo();
    expect(suggestion()).toBeNull();
  });

  it('stays away for a learner who hid the missions before', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(playProgress));
    localStorage.setItem(RAIL, '1');
    render(<App />);
    await startDemo();
    expect(suggestion()).toBeNull();
  });

  it('stays away while the active mission lives outside the workbench', async () => {
    render(<App />);
    await startDemo();
    expect(suggestion()).toBeNull();
  });

  it('stays away while the missions are open', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(playProgress));
    localStorage.setItem(RAIL, '0');
    render(<App />);
    await startDemo();
    expect(suggestion()).toBeNull();
  });
});
