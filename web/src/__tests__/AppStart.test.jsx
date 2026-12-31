// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import './fixtures/patience';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { activeMission, initialProgress, MISSIONS, STORAGE_KEY } from '../lib/missions';
import { START_KEY } from '../lib/startChoice';
import { telemetry } from '../lib/telemetry';

// The first-visit question and the Basics view in the real App, with the real top bar,
// mission rail and start question. The simulator runs on a test session (as in
// AppMissions.test.jsx); the workbench, the labs, the pool and the course host are stand-ins.
vi.mock('../hooks/useMinerIdentity', () => ({ useMinerIdentity: () => ({ name: 'Not-Satoshi-4', generated: true, valid: true, setName: () => {}, signer: null }) }));
// The real client without a token, with track recorded: the counting events of App.
vi.mock('../lib/telemetry', async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, telemetry: { ...actual.telemetry, track: vi.fn(async () => false) } };
});
const fixtureKeys = vi.hoisted(() => ({ wallet: 0 }));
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
    return actual.useWorkbenchSession({ ...config, miningDifficulty: 1 }, { store: memoryStore(), clock, search: inlineSearch(clock) });
  } };
});
vi.mock('../components/workbench/Workbench', () => ({ Workbench: () => <div data-testid="workbench">Workbench view</div> }));
vi.mock('../components/workbench/LeaderboardTicker', () => ({ LeaderboardTicker: () => <div data-testid="ticker" /> }));
vi.mock('../components/HashLab', () => ({ HashLab: ({ lesson }) => <section aria-label="Hash experiment">{lesson ?? 'Free hash lab'}</section> }));
vi.mock('../components/PoolPanel', () => ({ PoolPanel: ({ profile }) => <section aria-label="Leaderboard view">{profile ?? 'Board'}</section> }));
// The course host is built elsewhere: record every prop App hands it.
const course = vi.hoisted(() => ({ props: null }));
vi.mock('../components/basics/BasicsCourse', () => ({ BasicsCourse: props => {
  course.props = props;
  return <section aria-label="Basics course">{props.coach?.target ?? 'No coach'}</section>;
} }));

const RAIL = 'proofofwork-rail-collapsed';
const SEEN = 'proofofwork-missions-intro-seen';
const BASICS = MISSIONS.filter(mission => mission.chapter === 'basics').map(mission => mission.id);
// Everything before the first workbench mission: the Basics course and the two lab missions.
const BEFORE_WORKBENCH = [...BASICS, 'earn-proof-of-work', 'change-the-past'];
const LOAD = { timeout: 30000 };
const startQuestion = () => screen.queryByRole('region', { name: 'Where do you want to start?' });
const main = () => screen.getByRole('main');
const rail = () => within(document.querySelector('.wb-rail'));
const collapsed = () => document.querySelector('.app-shell').classList.contains('is-rail-collapsed');
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY));
const findCourse = () => screen.findByRole('region', { name: 'Basics course' }, LOAD);
const choose = async title => fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${title}`) }, LOAD));
const counted = event => telemetry.track.mock.calls.filter(([name]) => name === event).map(([, properties]) => properties);

beforeEach(() => {
  telemetry.track.mockClear();
  localStorage.clear();
  history.replaceState(null, '', '/');
  course.props = null;
  vi.stubGlobal('requestAnimationFrame', callback => callback());
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('Panorama home', () => {
  it.each(['/', '/#/', '/#/panorama'])('starts at %s with the same welcome, without changing progress', async path => {
    history.replaceState(null, '', path);
    render(<App />);
    expect(main().getAttribute('aria-label')).toBe('Panorama');
    const welcome = await screen.findByRole('dialog', { name: 'Welcome to Panorama' }, LOAD);
    expect(await within(welcome).findByRole('heading', { name: 'Who will mine the next block?' }, LOAD)).toBeTruthy();
    expect(within(welcome).getByRole('textbox', { name: 'Public miner name' })).toBeTruthy();
    expect(within(welcome).getByText(/verified work appear on the public leaderboard/)).toBeTruthy();
    expect(startQuestion()).toBeNull();
    expect(localStorage.getItem(START_KEY)).toBeNull();
    expect(within(welcome).queryByRole('button', { name: /Choose a starting point/ })).toBeNull();
    const close = within(welcome).getByRole('button', { name: 'Close' });
    expect(close.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    fireEvent.click(close);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Choose a starting point' }));
    expect(await screen.findByRole('region', { name: 'Where do you want to start?' }, LOAD)).toBeTruthy();
    expect(location.hash).toBe('#/start');
  });

  it('starts dark on a device set to light', () => {
    vi.stubGlobal('matchMedia', query => ({ matches: query.includes('prefers-color-scheme: light'), addEventListener() {}, removeEventListener() {} }));
    render(<App />);
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('opens the welcome with its content and lets the reader start at the question', async () => {
    render(<App />);
    const welcome = await screen.findByRole('dialog', { name: 'Welcome to Panorama' }, LOAD);
    // At once: a window that waits for its content would grow in front of the reader.
    expect(document.activeElement).toBe(within(welcome).getByRole('heading', { name: 'Who will mine the next block?' }));
  });

  it('gives the bar of a phone browser the colour of the top bar', () => {
    const bar = document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'theme-color', content: '#000000' }));
    vi.spyOn(window, 'getComputedStyle').mockImplementation(element => /** @type {any} */ ({
      getPropertyValue: name => `${name} of ${/** @type {HTMLElement} */ (element).dataset.theme}` }));
    localStorage.setItem('proofofwork-panorama-intro', 'hide');
    try {
      render(<App />);
      expect(bar.content).toBe('--bg-2 of dark');
      fireEvent.click(screen.getByRole('button', { name: 'Switch to light' }));
      expect(bar.content).toBe('--bg-2 of light');
    } finally { bar.remove(); }
  });

  it('takes a newcomer from the welcome to the course without mining', async () => {
    render(<App />);
    const welcome = await screen.findByRole('dialog', { name: 'Welcome to Panorama' }, LOAD);
    fireEvent.click(await within(welcome).findByRole('button', { name: /^New to Bitcoin\? Take the course/ }, LOAD));
    await findCourse();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(location.hash).toBe('#/basics');
    expect(localStorage.getItem(START_KEY)).toBe('new');
    expect(collapsed()).toBe(false);
    expect(counted('welcome_closed')).toEqual([{ choice: 'course' }]);
    expect(counted('start_chosen')).toEqual([{ choice: 'new' }]);
    expect(telemetry.track.mock.calls.filter(([name]) => name.startsWith('mining_'))).toEqual([]);
  });

  it('restores the light theme on reload and lets a returning player reopen the welcome', async () => {
    localStorage.setItem(START_KEY, 'play');
    render(<App />);
    const welcome = await screen.findByRole('dialog', { name: 'Welcome to Panorama' }, LOAD);
    fireEvent.click(await within(welcome).findByRole('checkbox', {}, LOAD));
    fireEvent.click(within(welcome).getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Switch to light' }));
    cleanup();
    render(<App />);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open the welcome' }));
    expect(await screen.findByRole('dialog', { name: 'Welcome to Panorama' }, LOAD)).toBeTruthy();
  });
});

describe('Welcome dialog counts', () => {
  const openWelcome = async () => {
    render(<App />);
    const welcome = await screen.findByRole('dialog', { name: 'Welcome to Panorama' }, LOAD);
    return { welcome, mine: await within(welcome).findByRole('button', { name: 'Mine block #1' }, LOAD) };
  };
  it('reports a click on Mine block once, and no setting the app switched itself', async () => {
    const { mine } = await openWelcome();
    expect(counted('welcome_closed')).toEqual([]);
    fireEvent.click(mine);
    expect(screen.queryByRole('dialog', { name: 'Welcome to Panorama' })).toBeNull();
    expect(counted('welcome_closed')).toEqual([{ choice: 'mine' }]);
    expect(counted('settings_changed')).toEqual([]);
  });
  it.each([['Close', welcome => fireEvent.click(within(welcome).getByRole('button', { name: 'Close' }))],
    ['See the introduction', welcome => fireEvent.click(within(welcome).getByRole('button', { name: 'See the introduction' }))],
    ['Escape', welcome => fireEvent(welcome, new Event('cancel', { cancelable: true }))]])('reports %s as closed', async (_, leave) => {
    const { welcome } = await openWelcome();
    leave(welcome);
    expect(counted('welcome_closed')).toEqual([{ choice: 'close' }]);
    expect(counted('settings_changed')).toEqual([]);
  });
});

describe('Choose a starting point link', () => {
  beforeEach(() => history.replaceState(null, '', '/#/start'));
  it.each(['Just let me play', 'Bitcoin is new to me', 'I know what a hash is'])('starts %s at the top without scrolling on history navigation', async title => {
    localStorage.setItem('proofofwork-panorama-intro', 'hide');
    const scroll = vi.fn();
    vi.stubGlobal('scrollTo', scroll);
    vi.stubGlobal('scrollY', 145);
    render(<App />);
    await choose(title);
    if (title !== 'Just let me play') await findCourse();
    expect(document.activeElement).toBe(main());
    expect(scroll).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
    history.replaceState(null, '', '/#/start');
    fireEvent.popState(window);
    expect(await screen.findByRole('region', { name: 'Where do you want to start?' }, LOAD)).toBeTruthy();
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Start');
  });

  it('asks where to start, without rewriting the address, the ticker or a stored answer', async () => {
    render(<App />);
    expect(await screen.findByRole('region', { name: 'Where do you want to start?' }, LOAD)).toBeTruthy();
    expect(main().getAttribute('aria-label')).toBe('Start');
    expect(location.hash).toBe('#/start');
    expect(screen.queryByTestId('ticker')).toBeNull();
    expect(screen.queryByTestId('workbench')).toBeNull();
    expect(screen.queryByText('current')).toBeNull();
    expect(collapsed()).toBe(true);
    expect(document.activeElement).toBe(document.body);
    expect(localStorage.getItem(START_KEY)).toBeNull();
    // The earlier invitation and its flag are gone.
    expect(screen.queryByRole('region', { name: 'Curious? Try a mission.' })).toBeNull();
    expect(localStorage.getItem(SEEN)).toBeNull();
  });

  it('"Bitcoin is new to me" opens the first scene of the course in plain words', async () => {
    render(<App />);
    await choose('Bitcoin is new to me');
    expect(localStorage.getItem(START_KEY)).toBe('new');
    expect(collapsed()).toBe(false);
    expect(localStorage.getItem(RAIL)).toBe('0');
    await findCourse();
    expect(location.hash).toBe('#/basics');
    expect(main().getAttribute('aria-label')).toBe('Basics');
    expect(startQuestion()).toBeNull();
    expect(screen.queryByTestId('ticker')).toBeNull();
    expect(course.props).toMatchObject({ tone: 'plain', coach: { mission: 'copy-problem', view: 'basics', target: 'basics.copy-photo' } });
    expect(course.props.progress).toMatchObject({ completed: [], skipped: [], step: 0 });
    expect(typeof course.props.onLessonEvent).toBe('function');
    expect(typeof course.props.onContinue).toBe('function');
    expect(stored().skipped).toEqual([]);
    // The rail speaks in the same tone.
    expect(rail().getByText(MISSIONS[0].hint.plain)).toBeTruthy();
  });

  it('"I know what a hash is" skips the fingerprint scenes and keeps the technical texts', async () => {
    render(<App />);
    await choose('I know what a hash is');
    expect(localStorage.getItem(START_KEY)).toBe('hash');
    expect(collapsed()).toBe(false);
    await findCourse();
    expect(location.hash).toBe('#/basics');
    expect(stored().skipped).toEqual(['see-a-fingerprint', 'change-one-letter']);
    expect(course.props.tone).toBe('technical');
    expect(course.props.progress.skipped).toEqual(['see-a-fingerprint', 'change-one-letter']);
    expect(course.props.coach.target).toBe('basics.copy-photo');
    expect(rail().getByText('Mission 2 · skipped')).toBeTruthy();
    expect(rail().getByText('Mission 3 · skipped')).toBeTruthy();
    expect(rail().getByText(MISSIONS[0].hint.technical)).toBeTruthy();
  });

  it('"Just let me play" opens the workbench in free play, its track starting at the first workbench mission', async () => {
    render(<App />);
    await choose('Just let me play');
    expect(localStorage.getItem(START_KEY)).toBe('play');
    expect(location.hash).toBe('#/');
    expect(screen.getByTestId('workbench')).toBeTruthy();
    expect(screen.getByTestId('ticker')).toBeTruthy();
    expect(startQuestion()).toBeNull();
    expect(collapsed()).toBe(true);
    expect(localStorage.getItem(RAIL)).toBeNull();
    expect(stored()).toMatchObject({ completed: [], skipped: BEFORE_WORKBENCH, step: 0 });
    expect(activeMission(stored()).id).toBe('send-first-coin');
    expect(course.props).toBeNull();
  });

  it('remembers the answer after reload', async () => {
    render(<App />);
    await choose('Just let me play');
    cleanup();
    history.replaceState(null, '', '/');
    render(<App />);
    expect(startQuestion()).toBeNull();
    expect(screen.getByTestId('workbench')).toBeTruthy();
  });

  it.each(['#/hash-lab', '#/pool/test-miner', '#/basics'])('opens the deep link %s instead of the question', async hash => {
    history.replaceState(null, '', `/${hash}`);
    render(<App />);
    expect(startQuestion()).toBeNull();
    if (hash === '#/hash-lab') expect(await screen.findByText('Free hash lab', {}, LOAD)).toBeTruthy();
    if (hash === '#/pool/test-miner') expect(await screen.findByText('test-miner', {}, LOAD)).toBeTruthy();
    if (hash === '#/basics') await findCourse();
    expect(location.hash).toBe(hash);
  });
});

describe('returning visitors land on the workbench', () => {
  it('offers the next unfinished scene on a guided return without changing skips', async () => {
    localStorage.setItem(START_KEY, 'new');
    localStorage.setItem(RAIL, '0');
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...initialProgress(), completed: BASICS.slice(0, BASICS.indexOf('change-fingerprint')) }));
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Choose a starting point' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Resume Basics · Guess a fingerprint' }, LOAD));
    expect(counted('start_chosen')).toEqual([{ choice: 'resume' }]);
    await findCourse();
    expect(course.props.coach.mission).toBe('change-fingerprint');
    expect(stored().completed).toEqual(BASICS.slice(0, BASICS.indexOf('change-fingerprint')));
    expect(stored().skipped).toEqual([]);
  });

  it('who saw the earlier invitation', () => {
    localStorage.setItem(SEEN, '1');
    render(<App />);
    expect(startQuestion()).toBeNull();
    expect(screen.getByTestId('workbench')).toBeTruthy();
    expect(screen.getByTestId('ticker')).toBeTruthy();
  });

  it.each([
    ['a completed mission', { completed: ['copy-problem'] }],
    ['a skipped mission', { skipped: ['see-a-fingerprint'] }]
  ])('with %s', (name, change) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...initialProgress(), ...change }));
    render(<App />);
    expect(startQuestion()).toBeNull();
    expect(screen.getByTestId('workbench')).toBeTruthy();
  });

  it.each(['new', 'hash', 'play'])('who answered %s before', choice => {
    localStorage.setItem(START_KEY, choice);
    render(<App />);
    expect(startQuestion()).toBeNull();
    expect(screen.getByTestId('workbench')).toBeTruthy();
  });
});

describe('Choose a starting point', () => {
  it('reopens the question from the menu, marks the current answer and applies a new one', async () => {
    localStorage.setItem(START_KEY, 'play');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Choose a starting point' }));
    expect(await screen.findByRole('region', { name: 'Where do you want to start?' }, LOAD)).toBeTruthy();
    expect(location.hash).toBe('#/start');
    expect(main().getAttribute('aria-label')).toBe('Start');
    expect(screen.queryByTestId('ticker')).toBeNull();
    const current = screen.getByRole('button', { name: /^Just let me play/ });
    expect(within(current).getByText('current')).toBeTruthy();
    expect(screen.getAllByText('current')).toHaveLength(1);
    await choose('Bitcoin is new to me');
    expect(localStorage.getItem(START_KEY)).toBe('new');
    await findCourse();
    expect(course.props.tone).toBe('plain');
    expect(location.hash).toBe('#/basics');
  });

  it('replaces the skips of an earlier answer and keeps completed missions', async () => {
    // A returning learner with one Basics scene done; the scenes before it count as skipped.
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...initialProgress(), completed: ['change-one-letter'] }));
    render(<App />);
    const answer = async title => {
      fireEvent.click(screen.getByRole('button', { name: 'More' }));
      fireEvent.click(screen.getByRole('button', { name: 'Choose a starting point' }));
      await choose(title);
    };
    await answer('Just let me play');
    expect(stored()).toMatchObject({ completed: ['change-one-letter'],
      skipped: BEFORE_WORKBENCH.filter(id => id !== 'change-one-letter') });
    expect(activeMission(stored()).id).toBe('send-first-coin');
    // Hashes are new after all: the course is open again from its first scene.
    await answer('Bitcoin is new to me');
    await findCourse();
    expect(stored()).toMatchObject({ completed: ['change-one-letter'], skipped: [] });
    expect(activeMission(stored()).id).toBe('copy-problem');
    expect(course.props.coach).toMatchObject({ mission: 'copy-problem', target: 'basics.copy-photo' });
    // Knowing hashes skips the fingerprint scenes that are not done yet, and nothing else.
    await answer('I know what a hash is');
    await findCourse();
    expect(stored()).toMatchObject({ completed: ['change-one-letter'], skipped: ['see-a-fingerprint'] });
    await answer('Just let me play');
    expect(activeMission(stored()).id).toBe('send-first-coin');
    expect(stored().completed).toEqual(['change-one-letter']);
  });

  it('is reachable through its address', async () => {
    localStorage.setItem(START_KEY, 'hash');
    history.replaceState(null, '', '/#/start');
    render(<App />);
    expect(await screen.findByRole('region', { name: 'Where do you want to start?' }, LOAD)).toBeTruthy();
    expect(within(screen.getByRole('button', { name: /^I know what a hash is/ })).getByText('current')).toBeTruthy();
  });
});

describe('the Basics view', () => {
  it('opens from the Basics tab and hands the course no guidance while the rail is collapsed', async () => {
    localStorage.setItem(START_KEY, 'play');
    render(<App />);
    fireEvent.click(screen.getByRole('link', { name: 'Basics' }));
    await findCourse();
    expect(location.hash).toBe('#/basics');
    expect(screen.queryByTestId('ticker')).toBeNull();
    expect(course.props.coach).toBeNull();
    expect(course.props.onLessonEvent).toBeUndefined();
    // The course speaks in pictures to everyone but a visitor who said they know hashes.
    expect(course.props.tone).toBe('plain');
    expect(screen.getByText('No coach')).toBeTruthy();
  });

  it('reports lesson evidence into the missions while guided', async () => {
    localStorage.setItem(START_KEY, 'new');
    localStorage.setItem(RAIL, '0');
    history.replaceState(null, '', '/#/basics');
    render(<App />);
    await findCourse();
    act(() => ['photo', 'double-spend', 'rejected'].forEach(kind => course.props.onLessonEvent({ type: 'copy_tried', kind })));
    expect(stored().review).toBe('copy-problem');
    fireEvent.click(await within(document.querySelector('.wb-rail')).findByText('The coin is already spent'));
    expect(stored().completed).toEqual(['copy-problem']);
    expect(course.props.progress.completed).toEqual(['copy-problem']);
    expect(course.props.coach).toMatchObject({ mission: 'see-a-fingerprint', target: 'basics.text' });
  });

  it('continues to the next scene, then to the lab step after the course', async () => {
    localStorage.setItem(START_KEY, 'new');
    localStorage.setItem(RAIL, '0');
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...initialProgress(), completed: BASICS.slice(0, -1) }));
    history.replaceState(null, '', '/#/basics');
    render(<App />);
    await findCourse();
    expect(course.props.coach.mission).toBe('sealed-pages');
    act(() => course.props.onContinue());
    expect(location.hash).toBe('#/basics/sealed-pages');
    cleanup();
    history.replaceState(null, '', '/#/basics');
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...initialProgress(), completed: BASICS }));
    render(<App />);
    await findCourse();
    act(() => course.props.onContinue());
    expect(location.hash).toBe('#/hash-lab');
    expect(await screen.findByText('work', {}, LOAD)).toBeTruthy();
  });

  it('starts the mission after the course at its title, and Show me at its button', async () => {
    localStorage.setItem(START_KEY, 'new');
    localStorage.setItem(RAIL, '0');
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...initialProgress(), completed: BASICS }));
    history.replaceState(null, '', '/#/basics');
    const scrolled = [];
    Element.prototype.scrollIntoView = function () { scrolled.push(this); };
    vi.stubGlobal('scrollY', 900);
    const top = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    try {
      render(<App />);
      await findCourse();
      act(() => course.props.onContinue());
      await screen.findByText('work', {}, LOAD);
      expect(location.hash).toBe('#/hash-lab');
      await waitFor(() => expect(document.activeElement).toBe(main()));
      expect(top).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
      expect(scrolled).toEqual([]);
    } finally { delete Element.prototype.scrollIntoView; }
  });

  it('continues to the workbench when no mission is left', async () => {
    localStorage.setItem(START_KEY, 'new');
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...initialProgress(), completed: MISSIONS.map(mission => mission.id) }));
    history.replaceState(null, '', '/#/basics');
    render(<App />);
    await findCourse();
    act(() => course.props.onContinue());
    expect(location.hash).toBe('#/');
    expect(screen.getByTestId('workbench')).toBeTruthy();
  });
});

describe('opening the missions', () => {
  it('opens the course only when Go to Basics is chosen for a Basics scene', async () => {
    localStorage.setItem(START_KEY, 'play');
    render(<App />);
    fireEvent.click(rail().getByRole('button', { name: 'Missions – expand' }));
    expect(location.hash).toBe('');
    expect(localStorage.getItem(RAIL)).toBeNull();
    fireEvent.click(rail().getByRole('button', { name: 'Go to Basics' }));
    await findCourse();
    expect(location.hash).toBe('#/basics');
    expect(course.props.coach.target).toBe('basics.copy-photo');
  });

  it('stays on the current view once the course is behind the learner', () => {
    localStorage.setItem(START_KEY, 'play');
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...initialProgress(), completed: BASICS }));
    render(<App />);
    fireEvent.click(rail().getByRole('button', { name: 'Missions – expand' }));
    expect(collapsed()).toBe(false);
    expect(location.hash).toBe('');
    expect(screen.getByTestId('workbench')).toBeTruthy();
  });
});

// The two counting events (lib/telemetry.js): one per answer, one per mission completed in
// this visit, nothing for stored, migrated or skipped progress.
describe('counting the start and the missions', () => {
  it.each(['new', 'hash', 'play'])('counts the first answer %s once and no mission for its skips', async choice => {
    history.replaceState(null, '', '/#/start');
    render(<StrictMode><App /></StrictMode>);
    expect(counted('start_chosen')).toEqual([]);
    await choose({ new: 'Bitcoin is new to me', hash: 'I know what a hash is', play: 'Just let me play' }[choice]);
    expect(counted('start_chosen')).toEqual([{ choice }]);
    if (choice !== 'play') await findCourse();
    expect(counted('start_chosen')).toEqual([{ choice }]);
    expect(counted('mission_completed')).toEqual([]);
  });

  it('counts an answer changed through the menu, and nothing for the stored one', async () => {
    localStorage.setItem(START_KEY, 'play');
    render(<App />);
    expect(counted('start_chosen')).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Choose a starting point' }));
    await choose('I know what a hash is');
    expect(counted('start_chosen')).toEqual([{ choice: 'hash' }]);
    await findCourse();
    expect(stored().skipped).toEqual(['see-a-fingerprint', 'change-one-letter']);
    expect(counted('mission_completed')).toEqual([]);
  });

  it('counts a mission completed in the course once, also under StrictMode', async () => {
    localStorage.setItem(START_KEY, 'new');
    localStorage.setItem(RAIL, '0');
    history.replaceState(null, '', '/#/basics');
    render(<StrictMode><App /></StrictMode>);
    await findCourse();
    // A lesson reset before the end completes nothing.
    act(() => course.props.onLessonEvent({ type: 'copy_tried', kind: 'photo' }));
    act(() => course.props.onLessonEvent({ type: 'lesson_reset' }));
    expect(counted('mission_completed')).toEqual([]);
    act(() => ['photo', 'double-spend', 'rejected'].forEach(kind => course.props.onLessonEvent({ type: 'copy_tried', kind })));
    expect(counted('mission_completed')).toEqual([]);
    fireEvent.click(await within(document.querySelector('.wb-rail')).findByText('The coin is already spent'));
    expect(stored().completed).toEqual(['copy-problem']);
    expect(counted('mission_completed')).toEqual([{ mission: 'copy-problem' }]);
    // Further evidence and a reload of the same progress count nothing more.
    act(() => ['photo', 'double-spend', 'rejected'].forEach(kind => course.props.onLessonEvent({ type: 'copy_tried', kind })));
    cleanup();
    render(<StrictMode><App /></StrictMode>);
    await findCourse();
    expect(counted('mission_completed')).toEqual([{ mission: 'copy-problem' }]);
    expect(counted('start_chosen')).toEqual([]);
  });

  it.each([
    ['loaded progress', { ...initialProgress(), completed: BASICS }],
    ['migrated version 1 progress', { version: 1, completed: ['change-fingerprint', 'earn-proof-of-work'] }]
  ])('sends nothing for %s, a simulator reset or a reload', (name, progress) => {
    localStorage.setItem(START_KEY, 'play');
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    render(<StrictMode><App /></StrictMode>);
    expect(stored().completed.length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'More' })).getByRole('button', { name: 'Restart chain' }));
    cleanup();
    render(<StrictMode><App /></StrictMode>);
    expect(counted('mission_completed')).toEqual([]);
    expect(counted('start_chosen')).toEqual([]);
  });
});

describe('the focus after a page change', () => {
  // Browsers move the focus to the new page a frame later. Whoever is quicker has moved on.
  const follow = hash => act(() => { location.hash = hash; globalThis.dispatchEvent(new HashChangeEvent('hashchange')); });
  /** @type {FrameRequestCallback[]} */
  let frames;
  const nextFrame = () => act(() => { for (const frame of frames.splice(0)) frame(0); });
  beforeEach(() => {
    localStorage.setItem('proofofwork-panorama-intro', 'hide');
    localStorage.setItem(START_KEY, 'play');
    frames = [];
    vi.stubGlobal('requestAnimationFrame', callback => frames.push(callback));
    render(<App />);
  });

  it('goes to the content', () => {
    const more = screen.getByRole('button', { name: 'More' });
    act(() => more.focus());
    follow('#/hash-lab');
    nextFrame();
    expect(document.activeElement).toBe(main());
  });

  it('stays with a control that was reached before the frame', () => {
    follow('#/hash-lab');
    const more = screen.getByRole('button', { name: 'More' });
    act(() => more.focus());
    nextFrame();
    expect(document.activeElement).toBe(more);
  });
});
