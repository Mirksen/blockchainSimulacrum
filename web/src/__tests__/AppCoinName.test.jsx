// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import './fixtures/patience';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../App';

// The real App wiring from the miner name to the coin name (lib/coinName.js) and Settings.
const miner = vi.hoisted(() => ({ name: '', generated: false }));
vi.mock('../hooks/useMinerIdentity', () => ({ useMinerIdentity: () => (
  { name: miner.name, signingName: miner.name, generated: miner.generated, valid: true, setName: () => {}, signer: {} }
) }));
const fixtureKeys = vi.hoisted(() => ({ wallet: 0 }));
vi.mock('../lib/wallet', async importOriginal => ({ ...await importOriginal(), deriveWallet: () => {
  const privateKey = new Uint8Array(32);
  privateKey[31] = ++fixtureKeys.wallet % 250 + 1;
  return { privateKey, seedPhrase: 'synthetic wallet fixture' };
} }));
vi.mock('../hooks/useWorkbenchSession', async importOriginal => {
  const actual = await importOriginal();
  const { createTestClock, inlineSearch, memoryStore } = await import('../lib/workbenchSession');
  return { ...actual, useWorkbenchSession: config => {
    const clock = createTestClock();
    return actual.useWorkbenchSession(config, { store: memoryStore(), clock, search: inlineSearch(clock) });
  } };
});
vi.mock('../components/workbench/LeaderboardTicker', () => ({ LeaderboardTicker: () => null }));

const walletsCoin = () => document.querySelector('.wallets-card-aside').textContent;

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  localStorage.clear();
  localStorage.setItem('proofofwork-panorama-intro', 'hide');
  history.replaceState(null, '', '/');
});
afterEach(cleanup);

it('names the coin after a chosen miner name and keeps following it', () => {
  Object.assign(miner, { name: 'Hal-Finney-21', generated: true });
  const { rerender } = render(<App />);
  expect(walletsCoin()).toContain('powfyicoin');
  Object.assign(miner, { name: 'RogerThat', generated: false });
  rerender(<App />);
  expect(walletsCoin()).toContain('RogerThatscoin');
});

it('keeps a coin name set in Settings until the miner coin is typed again', async () => {
  Object.assign(miner, { name: 'RogerThat', generated: false });
  const { rerender } = render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  const field = await screen.findByLabelText('Coin name');
  expect(field.value).toBe('RogerThatscoin');
  fireEvent.change(field, { target: { value: 'labCoin' } });
  miner.name = 'Ada';
  rerender(<App />);
  expect(walletsCoin()).toContain('labCoin');
  fireEvent.change(field, { target: { value: 'Adascoin' } });
  miner.name = 'Grace';
  rerender(<App />);
  expect(walletsCoin()).toContain('Gracescoin');
});
