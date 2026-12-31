// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import './fixtures/patience';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { INTRO_KEY } from '../lib/introduction';
import { playRecordSound } from '../lib/sound';
import { START_KEY } from '../lib/startChoice';
import { telemetry } from '../lib/telemetry';

// When the introduction runs in the real App, and what waits for its end. What it shows is a stand-in here:
// scripts/introduction.acceptance.mjs walks through the real one.
const hooks = vi.hoisted(() => ({ onBoard: null, onAccepted: null, intro: null, session: null }));
vi.mock('../components/introduction/Introduction', () => ({ default: props => { hooks.intro = props; return <div data-testid="introduction">{props.start}</div>; } }));
vi.mock('../hooks/useMinerIdentity', () => ({ useMinerIdentity: ({ onAccepted }) => {
  hooks.onAccepted = onAccepted;
  return { name: 'test-visitor', signingName: 'test-visitor', valid: true, setName: () => true, signer: null };
} }));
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
    hooks.session = actual.useWorkbenchSession({ ...config, miningDifficulty: 1 }, { store: memoryStore(), clock, search: inlineSearch(clock) });

    return hooks.session;
  } };
});
vi.mock('../components/workbench/LeaderboardTicker', () => ({ LeaderboardTicker: ({ onBoard }) => { hooks.onBoard = onBoard; return <div className="leaderboard-ticker" />; } }));
vi.mock('../lib/sound', () => ({ unlockMiningAudio: vi.fn(async () => true), playMiningSuccessSound: vi.fn(), playRecordSound: vi.fn() }));

const seen = () => localStorage.getItem(INTRO_KEY);
const intro = () => screen.queryByTestId('introduction');
const open = () => { act(() => { render(<App />); }); };
// The welcome loads on demand.
const press = async selector => fireEvent.click(await waitFor(() => { const button = document.querySelector(selector); expect(button).not.toBeNull(); return button; }));
const leave = (reason = 'skip') => act(() => hooks.intro.onEnd(reason, 'miners'));
const rest = () => act(async () => { await vi.dynamicImportSettled(); });
const watchAgain = () => {
  fireEvent.click(screen.getByRole('button', { name: 'More' }));
  fireEvent.click(screen.getByRole('button', { name: 'Follow two blocks' }));
};
const settings = () => hooks.session.session.getSnapshot().settings;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(START_KEY, 'play');
  history.replaceState(null, '', '/');
  hooks.intro = null;
  vi.mocked(playRecordSound).mockClear();
  vi.spyOn(telemetry, 'track');
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('explicit free play on a fresh starting link', () => {
  const choosePlay = async () => {
    localStorage.removeItem(START_KEY);
    history.replaceState(null, '', '/#/start');
    open();
    fireEvent.click(await screen.findByRole('button', { name: /^Just let me play/ }));
    await screen.findByRole('button', { name: 'Go straight to free play' });
  };

  it.each(['.welcome-explore', '.welcome-mine', '.pan-welcome .pan-x'])('skips the automatic introduction after %s', async button => {
    await choosePlay();
    await press(button);
    await rest();
    expect(intro()).toBeNull();
    expect(seen()).toBe('1');
    expect(hooks.session.session.getSnapshot().run.kind !== 'idle').toBe(button === '.welcome-mine');
    expect(telemetry.track).not.toHaveBeenCalledWith('introduction_started', expect.anything());
  });

  it('can still start the explanation from the welcome without mining', async () => {
    await choosePlay();
    await press('.welcome-course');
    await waitFor(() => expect(intro()?.textContent).toBe('look'));
    expect(hooks.session.session.getSnapshot().run.kind).toBe('idle');
    leave();
  });

  it('remembers the explicit skip for this visit even with blocked writes', async () => {
    await choosePlay();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    await press('.welcome-explore');
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open the welcome' }));
    expect(await screen.findByRole('button', { name: 'Explore first' })).toBeTruthy();
    await press('.welcome-explore');
    await rest();
    expect(intro()).toBeNull();
    expect(seen()).toBeNull();
  });
});

describe('the introduction begins by itself', () => {
  it.each([['.welcome-mine', 'mine'], ['.welcome-explore', 'look'], ['.pan-welcome .pan-x', 'look']])('after %s on a new chain', async (button, start) => {
    open();
    await press(button);
    await waitFor(() => expect(intro()?.textContent).toBe(start));
    expect(telemetry.track).toHaveBeenCalledWith('introduction_started', { source: 'auto' });
    leave();
    expect(intro()).toBeNull();
    expect(seen()).toBe('1');
    expect(telemetry.track).toHaveBeenCalledWith('introduction_ended', { reason: 'skip', stop: 'miners' });
  });

  it('only once', async () => {
    localStorage.setItem(INTRO_KEY, '1');
    open();
    await press('.welcome-explore');
    await rest();
    expect(intro()).toBeNull();
  });

  it('only once in a visit where the browser keeps nothing', async () => {
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    open();
    await press('.welcome-explore');
    await waitFor(() => expect(intro()).not.toBeNull());
    leave();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open the welcome' }));
    await press('.welcome-explore');
    await rest();
    expect(intro()).toBeNull();
    expect(write).toHaveBeenCalled();
  });

  it('not over a menu that somebody opened before its code was there', async () => {
    open();
    const close = await waitFor(() => { const button = /** @type {HTMLElement | null} */ (document.querySelector('.welcome-explore')); expect(button).not.toBeNull(); return button; });
    act(() => { close.click(); screen.getByRole('button', { name: 'More' }).click(); });
    await rest();
    expect(intro()).toBeNull();
    expect(screen.getByRole('button', { name: 'Follow two blocks' })).toBeTruthy();
    expect(seen()).toBeNull();
    expect(settings().slowMotion).toBeFalsy();
  });
  it('not for somebody who takes the course', async () => {
    open();
    await press('.welcome-course');
    await rest();
    expect(intro()).toBeNull();
    expect(seen()).toBeNull();
  });
});

describe('while the introduction runs', () => {
  it('a record waits for its end, and then it is celebrated with its sound', async () => {
    open();
    await press('.welcome-explore');
    await waitFor(() => expect(intro()).not.toBeNull());
    act(() => hooks.onBoard({ allTime: [{ name: 'test-top', rank: 1, bestZeros: 9 }] }));
    act(() => hooks.onAccepted());
    act(() => hooks.onBoard({ allTime: [{ name: 'test-top', rank: 1, bestZeros: 9 }, { name: 'test-visitor', rank: 2, bestZeros: 4 }] }));
    await rest();
    expect(document.querySelector('.record-celebration')).toBeNull();
    expect(playRecordSound).not.toHaveBeenCalled();
    leave('done');
    await waitFor(() => expect(document.querySelector('.record-celebration')?.textContent).toContain('You are on the leaderboard!'));
    expect(playRecordSound).toHaveBeenCalledTimes(1);
  });

  it('another view ends it for good, without slow motion', async () => {
    open();
    await press('.welcome-explore');
    await waitFor(() => expect(intro()).not.toBeNull());
    act(() => { location.hash = '#/hash-lab'; window.dispatchEvent(new HashChangeEvent('hashchange')); });
    await waitFor(() => expect(intro()).toBeNull());
    expect(seen()).toBe('1');
    expect(telemetry.track).toHaveBeenCalledWith('introduction_ended', { reason: 'left_view' });
    expect(settings().slowMotion).toBe(false);
  });
});

it('the menu shows it again, also after the first time', async () => {
  localStorage.setItem(INTRO_KEY, '1');
  localStorage.setItem('proofofwork-panorama-intro', 'hide');
  open();
  watchAgain();
  await waitFor(() => expect(intro()?.textContent).toBe('menu'));
  expect(telemetry.track).toHaveBeenCalledWith('introduction_started', { source: 'manual' });
});
