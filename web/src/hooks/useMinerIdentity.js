import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createBlockOutbox } from '../lib/blockOutbox';
import { getChallenge, isUnavailable, isValidPoolName, submitProof } from '../lib/poolApi';
import { leadingZeros, proofOfBlock, signatureOf } from '../lib/poolProof';
import { generateMinerName, isGeneratedName } from '../../../shared/miner-names.mjs';

const NAME_KEY = 'proofofwork-pool-name';
// Waits for the end of typing, so the rate-limited pool sees one name, not every letter.
export const NAME_SETTLE_MS = 400;
// A round stays minable for about a day; this keeps new blocks well inside its window.
export const OFFER_MAX_AGE_MS = 10 * 60_000;
// How long an unreachable pool is left alone before a new block asks it again.
export const OFFLINE_RETRY_MS = 60_000;

function readName() {
  try {
    const stored = globalThis.localStorage?.getItem(NAME_KEY);
    return isValidPoolName(stored) ? stored : '';
  } catch { return ''; }
}
function storeName(/** @type {string} */ name) {
  try { globalThis.localStorage?.setItem(NAME_KEY, name); } catch { /* Storage may be blocked; the name still works. */ }
}

// The visitor's miner name and what the leaderboard knows about it: the round offered for
// that name (`pool`: idle, connecting, ready, refused or offline) and the last block found
// (`entry`: state sending, accepted or failed; local for one without a signature, which is never sent). Every visitor starts with a generated name, so
// every first block reaches the board; the simulator mines without any of it. `name` is the
// field's text; an empty field keeps signing as `fallback`.
/**
 * @import { Challenge } from '../lib/poolApi'
 * @import { Signer } from '../lib/workbenchSession'
 * @import { Signature } from '../lib/poolProof'
 * @import { BlockProof } from '../../../shared/pool-proof.mjs'
 * @typedef {'idle' | 'connecting' | 'ready' | 'refused' | 'offline'} PoolState
 * @typedef {{ height: number, zeros: number, state: 'sending' | 'accepted' | 'failed' | 'local', message?: string }} Entry
 * @typedef {ReturnType<typeof useMinerIdentity>} MinerIdentity
 */
export function useMinerIdentity(/** @type {{ onAccepted?: () => void }} */ { onAccepted = undefined } = {}) {
  const [typed, setName] = useState(() => readName() || generateMinerName());
  const [fallback, setFallback] = useState(() => (isGeneratedName(typed) ? typed : generateMinerName()));
  const name = typed === '' ? fallback : typed;
  const firstName = useRef(name);
  // Both answers remember the name they belong to; a new name starts from nothing.
  const [answered, setAnswered] = useState(/** @type {{ name: string | null, pool: PoolState }} */ ({ name: null, pool: 'connecting' }));
  const [sent, setSent] = useState(/** @type {{ name: string | null, entry: Entry | null }} */ ({ name: null, entry: null }));
  // Counts the finds: a late answer about an older one never replaces what the last one shows.
  const finds = useRef(0);
  const offer = useRef(/** @type {{ answer: Challenge, at: number } | null} */ (null));
  // Null while the name settles. Keep the start time for offline retries after the request finishes.
  const attempt = useRef(/** @type {{ name: string, at: number, controller: AbortController | null } | null} */ (null));
  // An answer that arrives after unmount changes nothing: the request is aborted and late
  // results are dropped, so no state is set on a component (or test page) that is gone.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; attempt.current?.controller?.abort(); };
  }, []);
  const [outbox] = useState(() => createBlockOutbox(submitProof));
  useEffect(() => outbox.listen(onAccepted), [onAccepted, outbox]);
  useEffect(() => () => outbox.clear(), [outbox]);
  const sendLater = useCallback((/** @type {Signature} */ signature, /** @type {BlockProof} */ proof) => outbox.add({ signature, proof }), [outbox]);
  const valid = isValidPoolName(name);
  const pool = !valid ? 'idle' : answered.name === name ? answered.pool : 'connecting';
  const entry = sent.name === name ? sent.entry : null;

  const ask = useCallback(async (/** @type {string} */ minerName) => {
    if (attempt.current?.controller) return;
    const controller = new AbortController();
    attempt.current = { name: minerName, at: Date.now(), controller };
    try {
      const answer = await getChallenge(minerName, { signal: controller.signal });
      if (controller.signal.aborted || !alive.current) return;
      offer.current = { answer, at: Date.now() };
      setAnswered({ name: minerName, pool: 'ready' });
    } catch (error) {
      if (error?.name === 'AbortError' || controller.signal.aborted || !alive.current) return;
      offer.current = null;
      const refused = error?.code === 'name-unavailable';
      // Digits read as letters can turn a generated name into a blocked word. The server
      // decides; a refused generated name just makes way for another one.
      if (refused && isGeneratedName(minerName)) {
        const next = generateMinerName();
        setFallback(next);
        setName(next);
        return;
      }
      setAnswered({ name: minerName, pool: refused ? 'refused' : 'offline' });
    } finally {
      if (attempt.current?.controller === controller) attempt.current.controller = null;
    }
  }, []);

  useEffect(() => {
    offer.current = null;
    attempt.current?.controller?.abort();
    attempt.current = null;
    if (!valid) return undefined;
    storeName(name);
    // The name a visit starts with is asked about at once: the first block must not miss it.
    const timer = setTimeout(() => void ask(name), name === firstName.current ? 0 : NAME_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [ask, name, valid]);

  // The signer the simulator calls: it never waits for the network, so a slow or absent
  // pool only leaves blocks unsigned. Asking again happens beside the next block.
  const signer = useMemo(/** @type {() => Signer} */ (() => ({
    current() {
      if (!valid || !alive.current || attempt.current?.name !== name) return null;
      const age = offer.current ? Date.now() - offer.current.at : Infinity;
      if (offer.current ? age > OFFER_MAX_AGE_MS : Date.now() - attempt.current.at > OFFLINE_RETRY_MS) void ask(name);
      return offer.current ? signatureOf(offer.current.answer) : null;
    },
    keep(block, height) {
      finds.current++;
      if (alive.current) setSent({ name, entry: { height, zeros: leadingZeros(block.hash), state: 'local' } });
    },
    async submit(block, signature, height) {
      const shown = { height, zeros: leadingZeros(block.hash) };
      const find = ++finds.current;
      const show = (/** @type {Pick<Entry, 'state' | 'message'>} */ state) => {
        const entry = { ...shown, ...state };
        if (alive.current && find === finds.current) setSent({ name: signature.name, entry });
        return entry;
      };
      show({ state: 'sending' });
      const proof = proofOfBlock(block);
      try {
        await submitProof(signature, proof);
      } catch (error) {
        if (isUnavailable(error)) {
          const failed = show({ state: 'failed', message: error?.message });
          // A late answer changes only the line about this block, never the one about a newer block.
          if (alive.current) outbox.add({ signature, proof, onAnswer: refusal => setSent(current => (current.entry !== failed ? current
            : { ...current, entry: { ...shown, ...(refusal ? { state: 'failed', message: refusal.message } : { state: 'accepted' }) } })) });
          return;
        }
        // The answer may be about an old round, and a new one may have arrived since.
        if (error?.status === 410 && offer.current?.answer.round.hash === signature.round.hash) offer.current = null;
        show({ state: 'failed', message: error?.message });
        return;
      }
      show({ state: 'accepted' });
      if (!alive.current) return;
      onAccepted?.();
      void outbox.resend();
    },
  })), [ask, name, onAccepted, outbox, valid]);

  return { name: typed, signingName: name, fallback, generated: isGeneratedName(name), setName, valid, pool, entry, signer, sendLater };
}
