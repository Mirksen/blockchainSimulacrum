// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NAME_SETTLE_MS, OFFER_MAX_AGE_MS, OFFLINE_RETRY_MS, useMinerIdentity } from '../hooks/useMinerIdentity';
import { getChallenge, submitProof } from '../lib/poolApi';
import { RESEND_DELAYS_MS } from '../lib/blockOutbox';
import { createBlockchain } from '../lib/blockchain';
import { GENESIS, proofPrefix, signatureOf } from '../lib/poolProof';
import { isGeneratedName } from '../../../shared/miner-names.mjs';

vi.mock('../lib/poolApi', async importOriginal => ({ ...(await importOriginal()), getChallenge: vi.fn(), submitProof: vi.fn() }));

const ROUND = { height: 900001, hash: `0000${'ab'.repeat(30)}` };
const offerFor = name => ({ name, round: ROUND, windowStart: ROUND.height - 143, minZeros: 1, genesisHash: GENESIS.hash,
  prefix: proofPrefix(GENESIS.hash, ROUND, name) });
const httpError = (status, code) => Object.assign(new Error(`Synthetic HTTP ${status}.`), { status, code });
const settle = () => act(() => vi.advanceTimersByTimeAsync(NAME_SETTLE_MS));
const typed = async (hook, name) => {
  act(() => hook.result.current.setName(name));
  await settle();
};
// A real block of the simulator, signed by `signature`.
function minedBlock(signature) {
  const chain = createBlockchain({ miningDifficulty: 1 });
  const candidate = chain.prepareCandidate(chain.getActiveMiners()[0], { signature });
  return { block: { header: () => ({ version: 1, previousHash: candidate.previousHash, merkleRoot: candidate.txRoot, time: candidate.time,
    bits: candidate.bits, nonce: 0 }), transactions: candidate.transactions, hash: `000f${'1'.repeat(60)}` } };
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  vi.mocked(getChallenge).mockImplementation(async name => offerFor(name));
  vi.mocked(submitProof).mockResolvedValue({ accepted: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.mocked(getChallenge).mockReset();
  vi.mocked(submitProof).mockReset();
});

describe('useMinerIdentity', () => {
  it('aborts an open pool request on unmount and ignores its late answer', async () => {
    let resolve;
    let signal;
    vi.mocked(getChallenge).mockImplementation((name, options) => {
      signal = options?.signal;
      return new Promise(done => { resolve = () => done(offerFor(name)); });
    });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const hook = renderHook(() => useMinerIdentity());
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(getChallenge).toHaveBeenCalledTimes(1);
    expect(signal.aborted).toBe(false);
    hook.unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => { resolve(); await Promise.resolve(); });
    expect(errors).not.toHaveBeenCalled();
  });

  it('starts every visit with a generated name, keeps it and asks the pool at once', async () => {
    const first = renderHook(() => useMinerIdentity());
    const { name, signingName } = first.result.current;
    expect(isGeneratedName(name)).toBe(true);
    expect(signingName).toBe(name);
    expect(first.result.current).toMatchObject({ generated: true, fallback: name });
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(getChallenge).toHaveBeenCalledWith(name, expect.anything());
    expect(first.result.current.signer.current()).toEqual(signatureOf(offerFor(name)));
    first.unmount();
    expect(renderHook(() => useMinerIdentity()).result.current.name).toBe(name);
  });

  it('asks the pool once when the typing ends and signs from then on', async () => {
    const hook = renderHook(() => useMinerIdentity());
    await act(() => vi.advanceTimersByTimeAsync(0));
    vi.mocked(getChallenge).mockClear();
    for (const name of ['Mir', 'Mirk', 'Mirko']) {
      act(() => hook.result.current.setName(name));
      await act(() => vi.advanceTimersByTimeAsync(NAME_SETTLE_MS - 1));
    }
    expect(hook.result.current.pool).toBe('connecting');
    expect(getChallenge).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(getChallenge).toHaveBeenCalledTimes(1);
    expect(getChallenge).toHaveBeenCalledWith('Mirko', expect.anything());
    expect(hook.result.current).toMatchObject({ pool: 'ready', generated: false });
    expect(hook.result.current.signer.current()).toEqual(signatureOf(offerFor('Mirko')));
    expect(localStorage.getItem('proofofwork-pool-name')).toBe('Mirko');
  });

  it('keeps signing as the generated name while the field is empty', async () => {
    const hook = renderHook(() => useMinerIdentity());
    const { fallback } = hook.result.current;
    await typed(hook, 'Mirko');
    await typed(hook, '');
    expect(hook.result.current).toMatchObject({ name: '', signingName: fallback, generated: true, valid: true, pool: 'ready' });
    expect(hook.result.current.signer.current().name).toBe(fallback);
  });

  it('starts with a remembered name, and survives blocked storage', async () => {
    localStorage.setItem('proofofwork-pool-name', 'stored-miner');
    const first = renderHook(() => useMinerIdentity());
    expect(first.result.current).toMatchObject({ name: 'stored-miner', generated: false });
    expect(isGeneratedName(first.result.current.fallback)).toBe(true);
    first.unmount();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const hook = renderHook(() => useMinerIdentity());
    expect(isGeneratedName(hook.result.current.signingName)).toBe(true);
    await typed(hook, 'Mirko');
    expect(hook.result.current.pool).toBe('ready');
  });

  it('never asks the pool about an invalid name and never signs with it', async () => {
    localStorage.setItem('proofofwork-pool-name', 'stored-miner');
    const hook = renderHook(() => useMinerIdentity());
    await settle();
    vi.mocked(getChallenge).mockClear();
    await typed(hook, 'no');
    expect(hook.result.current).toMatchObject({ valid: false, pool: 'idle' });
    expect(hook.result.current.signer.current()).toBeNull();
    expect(getChallenge).not.toHaveBeenCalled();
    expect(localStorage.getItem('proofofwork-pool-name')).toBe('stored-miner');
  });

  it('replaces a refused generated name by itself', async () => {
    vi.mocked(getChallenge).mockRejectedValueOnce(httpError(400, 'name-unavailable'));
    const hook = renderHook(() => useMinerIdentity());
    const { name } = hook.result.current;
    await settle();
    expect(hook.result.current.name).not.toBe(name);
    expect(isGeneratedName(hook.result.current.name)).toBe(true);
    await settle();
    expect(hook.result.current).toMatchObject({ pool: 'ready', fallback: hook.result.current.name });
  });

  it('leaves blocks unsigned for a refused name and asks again for a new one', async () => {
    const hook = renderHook(() => useMinerIdentity());
    await settle();
    vi.mocked(getChallenge).mockRejectedValueOnce(httpError(400, 'name-unavailable'));
    await typed(hook, 'refused-name');
    expect(hook.result.current.pool).toBe('refused');
    expect(hook.result.current.signer.current()).toBeNull();
    await typed(hook, 'other-name');
    expect(hook.result.current.pool).toBe('ready');
  });

  it('asks an unreachable pool again beside a later block, without waiting for it', async () => {
    const hook = renderHook(() => useMinerIdentity());
    await settle();
    vi.mocked(getChallenge).mockClear();
    vi.mocked(getChallenge).mockRejectedValueOnce(httpError(503));
    await typed(hook, 'Mirko');
    expect(hook.result.current.pool).toBe('offline');
    expect(hook.result.current.signer.current()).toBeNull();
    expect(getChallenge).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(OFFLINE_RETRY_MS + 1));
    let signature;
    await act(async () => { signature = hook.result.current.signer.current(); });
    expect(signature).toBeNull();
    expect(getChallenge).toHaveBeenCalledTimes(2);
    expect(hook.result.current.pool).toBe('ready');
    expect(hook.result.current.signer.current()).not.toBeNull();
  });

  it('renews an old round beside the next block and keeps signing meanwhile', async () => {
    const hook = renderHook(() => useMinerIdentity());
    await settle();
    await typed(hook, 'Mirko');
    vi.mocked(getChallenge).mockClear();
    await act(() => vi.advanceTimersByTimeAsync(OFFER_MAX_AGE_MS + 1));
    let signature;
    await act(async () => { signature = hook.result.current.signer.current(); });
    expect(signature).not.toBeNull();
    expect(getChallenge).toHaveBeenCalledTimes(1);
  });

  it('keeps a slow renewal in flight while signing, then switches to the new round', async () => {
    const hook = renderHook(() => useMinerIdentity());
    await settle();
    const next = { ...ROUND, height: ROUND.height + 1 };
    vi.mocked(getChallenge).mockClear().mockImplementationOnce(name =>
      new Promise(resolve => setTimeout(() => resolve({ ...offerFor(name), round: next }), 4500)));
    await act(() => vi.advanceTimersByTimeAsync(OFFER_MAX_AGE_MS + 1));
    for (let read = 0; read < 3; read++) {
      expect(hook.result.current.signer.current().round).toEqual(ROUND);
      await act(() => vi.advanceTimersByTimeAsync(2000));
    }
    expect(getChallenge).toHaveBeenCalledTimes(1);
    expect(vi.mocked(getChallenge).mock.calls[0][1].signal.aborted).toBe(false);
    expect(hook.result.current.signer.current().round).toEqual(next);
  });

  it('allows another attempt after a timed-out renewal and the offline interval', async () => {
    const hook = renderHook(() => useMinerIdentity());
    await settle();
    vi.mocked(getChallenge).mockClear().mockRejectedValueOnce(httpError(0, 'timeout'));
    await act(() => vi.advanceTimersByTimeAsync(OFFER_MAX_AGE_MS + 1));
    await act(async () => { expect(hook.result.current.signer.current().round).toEqual(ROUND); });
    expect(hook.result.current.pool).toBe('offline');
    expect(hook.result.current.signer.current()).toBeNull();
    expect(getChallenge).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(OFFLINE_RETRY_MS + 1));
    await act(async () => { expect(hook.result.current.signer.current()).toBeNull(); });
    expect(getChallenge).toHaveBeenCalledTimes(2);
    expect(hook.result.current.pool).toBe('ready');
  });

  it('respects the typing delay and drops a cancelled answer even after the next request has started', async () => {
    const hook = renderHook(() => useMinerIdentity());
    await settle();
    const first = hook.result.current.signer;
    const pending = [];
    vi.mocked(getChallenge).mockImplementation((name, { signal }) => new Promise(resolve => {
      pending.push({ signal, finish: () => resolve(offerFor(name)) });
    }));
    await act(() => vi.advanceTimersByTimeAsync(OFFER_MAX_AGE_MS + 1));
    first.current();
    act(() => hook.result.current.setName('next-rig'));
    expect(pending[0].signal.aborted).toBe(true);
    expect(hook.result.current.signer.current()).toBeNull();
    await settle();
    expect(pending).toHaveLength(2);
    await act(async () => pending[0].finish());
    await act(() => vi.advanceTimersByTimeAsync(OFFLINE_RETRY_MS + 1));
    expect(first.current()).toBeNull();
    expect(hook.result.current.signer.current()).toBeNull();
    expect(pending).toHaveLength(2);
    expect(pending[1].signal.aborted).toBe(false);
    await act(async () => pending[1].finish());
    expect(hook.result.current.signer.current().name).toBe('next-rig');
  });

  it('does not renew during the typing delay after a long idle period', async () => {
    const hook = renderHook(() => useMinerIdentity());
    await settle();
    await act(() => vi.advanceTimersByTimeAsync(OFFLINE_RETRY_MS + 1));
    vi.mocked(getChallenge).mockClear();
    act(() => hook.result.current.setName('fresh-rig'));
    expect(hook.result.current.signer.current()).toBeNull();
    expect(getChallenge).not.toHaveBeenCalled();
    await settle();
    expect(getChallenge).toHaveBeenCalledTimes(1);
    expect(hook.result.current.signer.current().name).toBe('fresh-rig');
  });

  it('sends a mined block, reports it and tells the app to refresh the board', async () => {
    const onAccepted = vi.fn();
    const hook = renderHook(() => useMinerIdentity({ onAccepted }));
    await typed(hook, 'Mirko');
    const signature = hook.result.current.signer.current();
    const { block } = minedBlock(signature);
    await act(() => hook.result.current.signer.submit(block, signature, 7));
    const [sentFor, proof] = vi.mocked(submitProof).mock.calls[0];
    expect(sentFor).toBe(signature);
    expect(proof.coinbase).toContain(signature.commitment);
    expect(proof.branch).toEqual([]);
    expect(hook.result.current.entry).toEqual({ height: 7, zeros: 3, state: 'accepted' });
    expect(onAccepted).toHaveBeenCalledTimes(1);
  });

  it('reports a refused block, drops a finished round and forgets the entry with the name', async () => {
    vi.mocked(submitProof).mockRejectedValueOnce(httpError(410));
    const onAccepted = vi.fn();
    const hook = renderHook(() => useMinerIdentity({ onAccepted }));
    await typed(hook, 'Mirko');
    const signature = hook.result.current.signer.current();
    await act(() => hook.result.current.signer.submit(minedBlock(signature).block, signature, 7));
    expect(hook.result.current.entry).toMatchObject({ height: 7, state: 'failed', message: 'Synthetic HTTP 410.' });
    expect(onAccepted).not.toHaveBeenCalled();
    let next;
    await act(async () => { next = hook.result.current.signer.current(); });
    expect(next).toBeNull();
    await typed(hook, 'other-name');
    expect(hook.result.current.entry).toBeNull();
  });

  it('keeps a find without a signature local, never sends it, and forgets it with the name', async () => {
    const hook = renderHook(() => useMinerIdentity());
    await typed(hook, 'Mirko');
    act(() => hook.result.current.signer.keep({ hash: `00${'ab'.repeat(31)}` }, 1));
    expect(hook.result.current.entry).toEqual({ height: 1, zeros: 2, state: 'local' });
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(submitProof).not.toHaveBeenCalled();
    await typed(hook, 'other-name');
    expect(hook.result.current.entry).toBeNull();
  });

  it('shows the last find, whatever a late answer says about the one before', async () => {
    const answers = [];
    vi.mocked(submitProof).mockImplementation(() => new Promise((resolve, reject) => answers.push({ resolve, reject })));
    const hook = renderHook(() => useMinerIdentity());
    await typed(hook, 'Mirko');
    const signature = hook.result.current.signer.current();
    const { block } = minedBlock(signature);
    act(() => { void hook.result.current.signer.submit(block, signature, 1); });
    act(() => { void hook.result.current.signer.submit(block, signature, 2); });
    await act(async () => answers[0].reject(httpError(500)));
    expect(hook.result.current.entry).toMatchObject({ height: 2, state: 'sending' });
    act(() => hook.result.current.signer.keep(block, 3));
    await act(async () => answers[1].resolve({}));
    expect(hook.result.current.entry).toMatchObject({ height: 3, state: 'local' });
  });

  it.each([['no connection', httpError(0, 'network')], ['too many requests', httpError(429)], ['a server fault', httpError(503)]])(
    'sends a block again after %s, and the board follows once it counts', async (_label, failure) => {
      vi.mocked(submitProof).mockRejectedValueOnce(failure);
      const onAccepted = vi.fn();
      const hook = renderHook(() => useMinerIdentity({ onAccepted }));
      await typed(hook, 'Mirko');
      const signature = hook.result.current.signer.current();
      await act(() => hook.result.current.signer.submit(minedBlock(signature).block, signature, 7));
      expect(hook.result.current.entry).toMatchObject({ height: 7, state: 'failed' });
      expect(onAccepted).not.toHaveBeenCalled();
      await act(() => vi.advanceTimersByTimeAsync(Math.min(...RESEND_DELAYS_MS)));
      const [first, second] = vi.mocked(submitProof).mock.calls;
      expect(second).toEqual(first);
      expect(hook.result.current.entry).toEqual({ height: 7, zeros: 3, state: 'accepted' });
      expect(onAccepted).toHaveBeenCalledTimes(1);
    });

  it('a late answer about an older block leaves the line about the newest one alone', async () => {
    vi.mocked(submitProof).mockRejectedValueOnce(httpError(503));
    const hook = renderHook(() => useMinerIdentity());
    await typed(hook, 'Mirko');
    const signature = hook.result.current.signer.current();
    await act(() => hook.result.current.signer.submit(minedBlock(signature).block, signature, 7));
    // The next one gets through, so the waiting one goes out at once; the server had counted it.
    vi.mocked(submitProof).mockResolvedValueOnce({ accepted: true }).mockRejectedValueOnce(httpError(409));
    await act(() => hook.result.current.signer.submit(minedBlock(signature).block, signature, 8));
    expect(submitProof).toHaveBeenCalledTimes(3);
    expect(hook.result.current.entry).toMatchObject({ height: 8, state: 'accepted' });
    await act(() => vi.advanceTimersByTimeAsync(10 * 60_000));
    expect(submitProof).toHaveBeenCalledTimes(3);
  });

  it('a refused block is not sent again, and nothing is sent after the page is gone', async () => {
    const hook = renderHook(() => useMinerIdentity());
    await typed(hook, 'Mirko');
    const signature = hook.result.current.signer.current();
    vi.mocked(submitProof).mockRejectedValueOnce(httpError(422)).mockRejectedValueOnce(httpError(503));
    await act(() => hook.result.current.signer.submit(minedBlock(signature).block, signature, 7));
    await act(() => vi.advanceTimersByTimeAsync(10 * 60_000));
    expect(submitProof).toHaveBeenCalledTimes(1);
    await act(() => hook.result.current.signer.submit(minedBlock(signature).block, signature, 8));
    hook.unmount();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(submitProof).toHaveBeenCalledTimes(2);
  });

  it('keeps the new round when the refusal of an old one arrives', async () => {
    const hook = renderHook(() => useMinerIdentity());
    await settle();
    const name = hook.result.current.signingName;
    const round = { height: ROUND.height + 150, hash: `0000${'cd'.repeat(30)}` };
    vi.mocked(getChallenge).mockResolvedValueOnce({ ...offerFor(name), round, windowStart: round.height - 143, prefix: proofPrefix(GENESIS.hash, round, name) });
    // A tab that comes back after a day still signs for the old round while it asks for the new one.
    await act(() => vi.advanceTimersByTimeAsync(25 * 60 * 60_000));
    let old;
    await act(async () => { old = hook.result.current.signer.current(); });
    expect(old.round).toEqual(ROUND);
    vi.mocked(submitProof).mockRejectedValueOnce(httpError(410));
    await act(() => hook.result.current.signer.submit(minedBlock(old).block, old, 7));
    const next = hook.result.current.signer.current();
    expect(next?.round).toEqual(round);
    await act(() => hook.result.current.signer.submit(minedBlock(next).block, next, 8));
    expect(hook.result.current.entry).toMatchObject({ height: 8, state: 'accepted' });
  });
});
