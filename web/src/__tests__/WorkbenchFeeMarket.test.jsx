// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Workbench } from '../components/workbench/Workbench';
import { candidateHash, createBlockchain } from '../lib/blockchain';
import { createTestClock, createWorkbenchSession, inlineSearch, memoryStore } from '../lib/workbenchSession';
import { arrived } from './arrived';
import { meetsTarget } from '../../../shared/bitcoin-block.mjs';

const fixture = vi.hoisted(() => ({ wallet: 0 }));
vi.mock('../lib/wallet', async original => ({ ...await original(), deriveWallet: () => {
  const privateKey = new Uint8Array(32);
  privateKey[31] = ++fixture.wallet;
  return { privateKey, seedPhrase: 'synthetic wallet fixture' };
} }));
vi.mock('../components/workbench/MinerName', () => ({ MinerName: () => null }));
const sessions = [];
beforeEach(() => { fixture.wallet = 0; vi.spyOn(Date, 'now').mockReturnValue(1767355200000); });
afterEach(() => { cleanup(); for (const session of sessions.splice(0)) session.dispose(); vi.restoreAllMocks(); });

// Each block ten seconds after the previous one: the pace meets the target block time, so
// the chain's retarget at every tenth block keeps difficulty 1 and the nonce search stays short.
function mine(chain) {
  Date.now.mockReturnValue((chain.blockArray.at(-1).time + 10) * 1000);
  const candidate = chain.prepareCandidate(chain.getActiveMiner());
  let nonce = 0;
  while (!meetsTarget(candidateHash(candidate, nonce), candidate.bits)) nonce++;
  expect(chain.acceptBlock(candidate, nonce, candidateHash(candidate, nonce)).status).toBe('accepted');
}
function fundedBatch() {
  const chain = createBlockchain({ participants: ['Miner Fixture', 'Wallet A', 'Wallet B', 'Wallet C'], miners: ['Miner Fixture'], miningDifficulty: 1 });
  mine(chain);
  for (const name of ['Wallet A', 'Wallet B', 'Wallet C']) chain.createTransactionAtRate('Miner Fixture', name, 0.5, 1);
  mine(chain);
  const names = ['Wallet A', 'Wallet B', 'Wallet C'];
  for (let index = 0; index < 8; index++) chain.createTransactionAtRate(names[index % 3], names[(index + 1) % 3], 0.01, [1, 2, 5, 10, 20][index % 5], 'Demo transfer');
  expect(chain.isChainValid()).toBe(true);
  expect(chain.blockTemplate().included).toHaveLength(5);
  expect(chain.blockTemplate().waiting).toHaveLength(3);
  return chain;
}
// A test session over `chain`: an in-memory store and a clock that only the test moves, so
// a race stays at its start until the test lets it run.
function sessionOf(chain) {
  const clock = createTestClock();
  const session = createWorkbenchSession({ chain, clock, store: memoryStore(), search: inlineSearch(clock) });
  sessions.push(session);
  return { session, clock };
}
const props = { coinName: 'FixtureCoin' };
// Step by step waits for the name line, also for this empty one.
async function open(session) {
  render(<Workbench {...props} session={session} />);
  await arrived(() => document.querySelector('.wb-grid'));
}

describe('workbench fee-market counts', () => {
  it('describes only the visible activity tail, and reuses it during mining progress', async () => {
    const chain = createBlockchain({ participants: ['Miner Fixture'], miners: ['Miner Fixture'], miningDifficulty: 1 });
    for (let i = 0; i < 20; i++) mine(chain);
    // Every describer the session takes from the chain reports to one spy.
    const describe = vi.fn();
    const describer = chain.describer.bind(chain);
    chain.describer = () => { const real = describer(); return tx => { describe(tx); return real(tx); }; };
    const genesisTx = chain.blockArray[0].transactions[0];
    const { session, clock } = sessionOf(chain);
    await open(session);
    fireEvent.click(screen.getByRole('button', { name: /^Genesis block 0/ }));
    // A new snapshot of the chain (a raised difficulty) renders the activity again.
    describe.mockClear();
    act(() => { session.actions.setDifficulty(8); });
    // The selected genesis is separate; Activity needs at most its 12 visible payments.
    expect(describe.mock.calls.filter(([tx]) => tx !== genesisTx).length).toBeLessThanOrEqual(12);
    describe.mockClear();
    act(() => { session.actions.mine(); });
    await act(async () => { await clock.tick(); });
    expect(session.getSnapshot().progress.total.iterations).toBeGreaterThan(0);
    expect(describe.mock.calls.filter(([tx]) => tx !== genesisTx)).toHaveLength(0);
  });
  it('shows five candidate payments before and during mining, with eight still pending', async () => {
    const chain = fundedBatch();
    const { session } = sessionOf(chain);
    await open(session);
    expect(screen.getByRole('group', { name: /^Candidate block 3,/ }).getAttribute('aria-label')).toContain('5 transactions');
    expect(document.querySelector('.next-block-meta').textContent).toContain('5 tx selected');
    expect(screen.getByRole('region', { name: 'Mempool' }).textContent).toContain('8 pending');
    act(() => { session.actions.mine(); });
    expect(screen.getByRole('group', { name: /^Candidate block 3,/ }).getAttribute('aria-label')).toContain('5 transactions');
    expect(document.querySelector('.next-block-meta').textContent).toContain('5 tx');
    expect(screen.getByRole('region', { name: 'Mempool' }).textContent).toContain('5 in #3');
    expect(screen.getByRole('region', { name: 'Mempool' }).textContent).toContain('8 pending · 3 waiting');
  });

  it('counts the historical block during repair and re-mining, keeping the mempool separate', async () => {
    const chain = fundedBatch();
    // A broken header leaves the real signed ledger/payments intact, a repairable history fixture.
    chain.blockArray[2].hash = 'f'.repeat(64);
    expect(chain.inspectBlocks()[2].status).not.toBe('valid');
    const { session } = sessionOf(chain);
    await open(session);
    expect(chain.blockArray[2].transactions).toHaveLength(4);
    expect(screen.getByRole('region', { name: 'Next block 2, paused while the chain is invalid' })).toBeTruthy();
    expect(document.querySelector('.next-block-meta').textContent).toContain('3 tx selected');
    act(() => { session.actions.remine(2); });
    expect(screen.getByRole('region', { name: 'Next block 2, being mined' })).toBeTruthy();
    expect(document.querySelector('.next-block-meta').textContent).toContain('3 tx');
    const mempool = screen.getByRole('region', { name: 'Mempool' });
    expect(mempool.textContent).toContain('8 pending');
    expect(mempool.textContent).toContain('waiting during re-mine #2');
    expect(mempool.textContent).not.toContain('being mined into');
  });
});
