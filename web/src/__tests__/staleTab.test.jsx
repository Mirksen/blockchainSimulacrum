// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import './fixtures/patience';
import { AppErrorBoundary } from '../components/AppErrorBoundary';
import { setLanguage } from '../i18n';
import { isLostPart, reloadIfOutdated, watchLostParts } from '../lib/staleTab';
import { installErrorTracking, telemetry } from '../lib/telemetry';

const OLD = '/assets/index-old00000.js', NEW = '/assets/index-new00000.js';
const page = entry => ({ ok: true, text: async () => `<script type="module" crossorigin src="${entry}"></script>` });
const memory = () => { const map = new Map(); return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }; };
const loseA = error => window.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload: error }));

let unwatch;
beforeEach(() => { unwatch = watchLostParts(); });
afterEach(() => { cleanup(); unwatch(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('a tab that is older than the released version', () => {
  const check = (answer, storage = memory()) => {
    const reload = vi.fn();
    return { reload, run: () => reloadIfOutdated({ entry: () => OLD, storage: () => storage, request: answer, reload }) };
  };

  it('reloads once for a new version', async () => {
    const { reload, run } = check(async () => page(NEW));
    expect(await run()).toBe(true);
    expect(await run()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the version is unchanged', async () => page(OLD)],
    ['there is no connection', async () => { throw new TypeError('Failed to fetch'); }],
    ['the server fails', async () => ({ ...page(NEW), ok: false })],
    ['the answer is another page', async () => ({ ok: true, text: async () => '<p>Sign in</p>' })],
  ])('stays when %s', async (_, answer) => {
    const { reload, run } = check(answer);
    expect(await run()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('stays when the browser blocks storage, so it can never reload in a loop', async () => {
    const { reload, run } = check(async () => page(NEW), { getItem() { throw new Error('blocked'); } });
    expect(await run()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('an error that stops the app', () => {
  const Broken = ({ error }) => { throw error; };
  const show = error => { vi.spyOn(console, 'error').mockImplementation(() => {}); render(<AppErrorBoundary><Broken error={error} /></AppErrorBoundary>); };

  it('shows and reports a lost part when no new version explains it', async () => {
    const report = vi.spyOn(telemetry, 'reportError').mockResolvedValue(true);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const error = new Error('part');
    loseA(error);
    show(error);
    await screen.findByText('The simulator stopped unexpectedly');
    expect(report).toHaveBeenCalledExactlyOnceWith(error, 'react', true);
  });

  it('says that it looks for a new version, but not when the answer comes at once', async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(telemetry, 'reportError').mockResolvedValue(true);
      let answer;
      const request = vi.fn(() => new Promise(resolve => { answer = resolve; }));
      vi.stubGlobal('fetch', request);
      await setLanguage('de', false);
      const error = new Error('part');
      loseA(error);
      show(error);
      await act(() => vi.advanceTimersByTimeAsync(300));
      const status = screen.getByRole('status');
      expect(status.textContent).toBe('');
      await act(() => vi.advanceTimersByTimeAsync(200));
      expect(status.textContent).toBe('Es wird geprüft, ob es eine neue Version gibt…');
      await act(async () => answer({ ok: false }));
      expect(screen.queryByText(/neue Version/)).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Der Simulator wurde unerwartet beendet' }));
      expect(request).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); await setLanguage('en', false); }
  });

  it('leaves the focus alone once the failure is explained', async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(telemetry, 'reportError').mockResolvedValue(true);
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
      const error = new Error('part');
      loseA(error);
      show(error);
      await act(() => vi.advanceTimersByTimeAsync(0));
      const button = screen.getByRole('button', { name: 'Reload simulation' });
      button.focus();
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(document.activeElement).toBe(button);
    } finally { vi.useRealTimers(); }
  });

  it('never asks the server about any other error', async () => {
    const report = vi.spyOn(telemetry, 'reportError').mockResolvedValue(true);
    const request = vi.fn(); vi.stubGlobal('fetch', request);
    const error = new Error('bug');
    expect(isLostPart(error)).toBe(false);
    show(error);
    expect(screen.getByText('The simulator stopped unexpectedly')).toBeTruthy();
    await waitFor(() => expect(report).toHaveBeenCalledTimes(1));
    expect(request).not.toHaveBeenCalled();
  });
});

it('reports a lost part outside the page once when no new version explains it', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
  const client = { reportError: vi.fn(), synchronize: vi.fn() }, stop = installErrorTracking(window, client);
  const error = new Error('part');
  loseA(error);
  window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: error }));
  await waitFor(() => expect(client.reportError).toHaveBeenCalledExactlyOnceWith(error, 'promise'));
  stop();
});
