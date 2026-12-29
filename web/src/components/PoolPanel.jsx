import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { le } from '../../../shared/bitcoin-block.mjs';
import { ROUND_WINDOW } from '../../../shared/pool-proof.mjs';
import { locale, t } from '../i18n.js';
import { shortHash } from '../lib/shortHash';
import { MAX_NONCE } from '../lib/blockHeader';
import { getChallenge, getLeaderboard, isUnavailable, isValidPoolName, minerProfileHash, nameRule, submitProof } from '../lib/poolApi';
import { GENESIS, leadingZeros, poolCandidate, proofScore, signatureOf, verifyRow } from '../lib/poolProof';
import { formatFindDifficulty } from '../lib/shareFind';
import { runSearch } from '../lib/powSearch';
import { hint, term } from '../lib/hints/pool';
import { MinerProfile } from './MinerProfile';
import { RoundHistory } from './RoundHistory';
import SealDisc from './SealDisc';
import { StageHead } from './Stage';
import { measureBoards, moveBoards } from './poolMotion';
import { useFold } from './workbench/useFold';
import './PoolPanel.css';

// How long one search runs before the panel asks the pool again whether its round is still in the window.
export const ROUND_CHECK_MS = 60_000;
// The first hash this page looks for; each accepted one raises the goal by a zero.
export const FIRST_GOAL_ZEROS = 5;
const formatNumber = value => Number(value).toLocaleString(locale() === 'de' ? 'de-DE' : 'en-US');
const blockLink = height => `https://mempool.space/block/${height}`;

const isAbort = error => error?.name === 'AbortError';
// A plain click stays in this page; a modified click opens the link as the browser does.
const plainClick = event => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
const randomStartNonce = () => Math.floor(Math.random() * 2 ** 32);
const emptyStats = { attempts: 0, rate: 0, accepted: 0, bestHash: null };

function miningErrorMessage(error) {
  if (locale() === 'en') return error.message;
  if (error.code === 'unknown-name') return t('No blocks for this name yet.');
  switch (error.status) {
    case 400: return t('The leaderboard did not accept this request.');
    case 409: return t('This block was already counted.');
    case 410: return t('This round is over: its Bitcoin block left the window.');
    case 413: return t('The block was too large to send.');
    case 422: return t('The leaderboard did not accept this block.');
    default: return t('The leaderboard answered with an unexpected error.');
  }
}

function BoardHash({ hash, full = false }) {
  const zeros = leadingZeros(hash);
  return <code title={full ? undefined : hash}><span className="pool-panel-zero">{hash.slice(0, zeros)}</span>{(full ? hash : shortHash(hash, Math.max(12, zeros))).slice(zeros)}</code>;
}

function BoardName({ name, onOpenProfile }) {
  if (!onOpenProfile) return name;
  return <a href={minerProfileHash(name)} {...hint('pool.profile-link', name)} onClick={event => {
    if (!plainClick(event)) return;
    event.preventDefault();
    onOpenProfile(name);
  }}>{name}</a>;
}

/**
 * The board and how fresh it is: `recent` and `allTime` keep the last answer while a new one fails.
 * @import { Leaderboard } from '../../../shared/pool-proof.mjs'
 * @typedef {'loading' | 'ready' | 'unavailable' | 'retrying'} LoadState
 * @typedef {Leaderboard & { state: LoadState }} Board
 * What the stage says instead of the record. After a failure it always offers to try again.
 * @typedef {{ title: string, text: string }} Message
 * @typedef {Message & { retry: string }} Failure
 * @typedef {{ empty: () => Message } & Record<Exclude<LoadState, 'loading' | 'ready'>, () => Failure>} Messages
 */

/** @type {Board} */
const loadingBoard = { state: 'loading', recent: null, allTime: [] };

const failure = (/** @type {string} */ retry) => ({ title: t('Leaderboard unavailable'), text: t('You can keep mining locally in Panorama.'), retry });
/** @type {Messages} */
const MESSAGES = {
  empty: () => ({ title: t('No entries yet'), text: t('Mine the first block. Every accepted block counts.') }),
  unavailable: () => failure(t('Reload leaderboard')),
  retrying: () => failure(t('Loading the leaderboard…'))
};

/** @param {{ board: Board, onOpenProfile?: (name: string) => void, onRetry: () => void, joined: boolean }} props */
function AllTimeRecord({ board, onOpenProfile, onRetry, joined }) {
  const row = board.allTime[0];
  const state = board.state === 'ready' && !row ? 'empty' : board.state;
  if (state === 'loading') return <div className="pool-panel-record" aria-hidden="true"><span className="pool-panel-record-seal is-empty" /></div>;
  if (state !== 'ready') {
    const { title, text, retry = '' } = /** @type {Message & Partial<Failure>} only a failure has a retry */ (MESSAGES[state]());
    const blocked = state === 'retrying' || joined;
    return <div className="pool-panel-message">
      <h3>{title}</h3>
      <p>{text}</p>
      {retry && <button type="button" className="btn btn-default" aria-disabled={blocked}
        onClick={() => { if (!blocked) onRetry(); }}>{retry}</button>}
    </div>;
  }
  return <section className="pool-panel-record" aria-labelledby="pool-panel-record-title">
    <SealDisc hash={row.bestHash} className="pool-panel-record-seal" />
    <div className="pool-panel-record-facts">
      <h3 id="pool-panel-record-title"><span {...term('pool.rank-all-time')}>{t('Rank #1 of all time')}</span></h3>
      <p className="pool-panel-record-name"><BoardName name={row.name} onOpenProfile={onOpenProfile} /></p>
      <p className="pool-panel-record-zeros"><span {...term('pool.zeros')}>
        {row.bestZeros === 1 ? t('{n} leading zero', { n: <strong>1</strong> })
          : t('{n} leading zeros', { n: <strong>{row.bestZeros}</strong> })}
      </span></p>
      <BoardHash hash={row.bestHash} full />
    </div>
  </section>;
}

// One row's proof, recomputed in this browser from the public fields.
const zerosLabel = count => count === 1 ? t('1 zero') : t('{count} zeros', { count });
function Verification({ row }) {
  const check = verifyRow(row);
  return <div className="pool-panel-verify" role="status">
    <p className={check.matches ? 'pool-panel-verify-ok' : 'pool-panel-error'}>
      {check.matches ? t('Matches the listed hash: {p0}, recorded for {p1} in round {p2}.', { p0: zerosLabel(leadingZeros(check.hash)), p1: row.name, p2: row.round.height })
        : t('Check failed. The hash is different, or the block is not tied to this name and round.')}</p>
    <details>
      <summary {...hint('pool.inspect')}>{t('Inspect proof data')}</summary>
      <p {...term('pool.header-check')}>{t('80-byte block header')}</p>
      <code className="pool-panel-preimage">{check.header}</code>
      <p>{t('Recomputed hash')} <code className="pool-panel-preimage">{check.hash}</code></p>
      <p {...term('pool.commitment')}>{t('Fingerprint of site, chain, round and name in the coinbase (commitment)')} <code className="pool-panel-preimage">{check.commitment}</code></p>
    </details>
  </div>;
}

function ProofRow({ row, still }) {
  return <tr className="pool-panel-verify-row" role="row" ref={useFold(still)}>
    <td role="cell" colSpan={7}><Verification row={row} /></td>
  </tr>;
}

function BoardMetric({ className, label, hintKey, children }) {
  return <td className={className} role="cell">
    <span className="pool-panel-cell-label" aria-hidden="true" {...term(hintKey)}>{label}</span>
    {children}
  </td>;
}

// A board opens with its first ten rows.
const FIRST_ROWS = 10;
function BoardTable({ id, label, rows, ownName, open, onToggle, onOpenProfile }) {
  const [all, setAll] = useState(false);
  // A proof that was open before a look at a profile is simply there again.
  const [wasOpen, setWasOpen] = useState(open);
  const shown = all ? rows : rows.slice(0, FIRST_ROWS);
  return <><div className="pool-panel-table pool-panel-standings" tabIndex={0} role="region" aria-label={label}>
    <table role="table">
      <thead role="rowgroup"><tr role="row">
        <th role="columnheader" scope="col" {...term('pool.rank')}>{t('Rank')}</th>
        <th role="columnheader" scope="col" {...term('pool.miner-name')}>{t('Name')}</th>
        <th role="columnheader" scope="col" {...term('pool.best-hash')}>{t('Best hash')}</th>
        <th role="columnheader" scope="col" {...term('pool.zeros')}>{t('Zeros')}</th>
        <th role="columnheader" scope="col" {...term('pool.difficulty')}>{t('Rarity')}</th>
        <th role="columnheader" scope="col" {...term('pool.blocks')}>{t('Blocks')}</th>
        <th role="columnheader" scope="col"><span className="pool-panel-sr">{t('Check')}</span></th>
      </tr></thead>
      <tbody role="rowgroup">{shown.map((row, index) => {
        // The row belongs to the name, so it can move. An opened proof belongs to one hash and closes with it.
        const proof = `${id}:${row.name}-${row.bestHash}`;
        const isOpen = open === proof;
        return <Fragment key={row.name}>
          <tr className="pool-panel-entry" role="row" data-own={row.name === ownName || undefined}>
            <td className="pool-panel-cell-rank" role="cell">{index + 1}</td>
            <td className="pool-panel-cell-name" role="cell"><BoardName name={row.name} onOpenProfile={onOpenProfile} /></td>
            <BoardMetric className="pool-panel-cell-hash" label={t('Best hash')} hintKey="pool.best-hash"><BoardHash hash={row.bestHash} /></BoardMetric>
            <BoardMetric className="pool-panel-cell-zeros" label={t('Zeros')} hintKey="pool.zeros">{row.bestZeros}</BoardMetric>
            <BoardMetric className="pool-panel-cell-difficulty" label={t('Rarity')} hintKey="pool.difficulty">{formatFindDifficulty(row.difficulty)}</BoardMetric>
            <BoardMetric className="pool-panel-cell-blocks" label={t('Blocks')} hintKey="pool.blocks">{formatNumber(row.proofs)}</BoardMetric>
            <td className="pool-panel-cell-check" role="cell"><button type="button" className="btn btn-transparent pool-panel-verify-btn" aria-expanded={isOpen} {...hint('pool.verify')}
              aria-label={t('Verify the proof of {p0}', { p0: row.name })} onClick={() => { setWasOpen(null); onToggle(isOpen ? null : proof); }}>{t('Verify')}</button></td>
          </tr>
          {isOpen && <ProofRow row={row} still={wasOpen === proof} />}
        </Fragment>;
      })}</tbody>
    </table>
  </div>
  {!all && rows.length > FIRST_ROWS && <button type="button" className="btn btn-default pool-panel-more" {...hint('pool.more')}
    onClick={() => setAll(true)}>{t('Show all {n}', { n: rows.length })}</button>}</>;
}

// `profile` is the miner name whose profile replaces the two lists (from the URL, `#/pool/<name>`);
// a name on the board calls onOpenProfile, the profile's back link onCloseProfile.
export function PoolPanel({ name, onNameChange, onAccepted, onUnsent, onBoard, refreshKey = 0, refreshMs = 0, firstGoalZeros = FIRST_GOAL_ZEROS,
  profile = null, onOpenProfile, onCloseProfile }) {
  const [triedJoin, setTriedJoin] = useState(false);
  const [phase, setPhase] = useState(/** @type {'idle' | 'connecting' | 'searching' | 'submitting' | 'stopped' | 'unavailable' | 'error'} */ ('idle'));
  const [round, setRound] = useState(null);
  const [miningError, setMiningError] = useState(null);
  // The last name the server refused; its message stays until the name changes.
  const [refusedName, setRefusedName] = useState('');
  const [stats, setStats] = useState(emptyStats);
  const [board, setBoard] = useState(loadingBoard);
  const [openRow, setOpenRow] = useState(null);
  const [retry, setRetry] = useState(0);
  const record = useRef(null);
  const boards = useRef(null);
  const places = useRef(/** @type {import('./poolMotion').Before | null} */ (null));
  const rules = useRef(null);
  function jump(id) {
    const heading = document.getElementById(id);
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start' });
  }
  const run = useRef(null);
  const joined = phase === 'connecting' || phase === 'searching' || phase === 'submitting';
  // The profile URL and the active identity stay put while a new name is being typed.
  const [draft, setDraft] = useState(null);
  const nameField = useRef(null);
  if (draft !== null && !joined && profile !== name) setDraft(null);
  const runName = draft ?? name;
  const nameValid = isValidPoolName(runName);
  const showNameError = !nameValid && (triedJoin || runName !== '');
  const nameRefused = nameValid && runName === refusedName;
  function cancelEdit() {
    setDraft(null);
    nameField.current.focus();
  }

  const reading = useRef(null);
  // A search can outlive the switch between the table and a profile.
  const tableVisible = profile === null;
  const needsProofs = useRef(tableVisible);
  const markUnavailable = useCallback(() => {
    reading.current?.controller.abort();
    run.current?.abort();
    run.current = null;
    setPhase('unavailable');
    setBoard(current => ({ ...current, state: 'unavailable' }));
    onBoard?.(null);
  }, [onBoard]);

  // A read after a write always starts afresh. Stopping a search still lets its last
  // accepted block reach the board, but a newer read supersedes both success and failure.
  const refreshLeaderboard = useCallback(async (background = false) => {
    reading.current?.controller.abort();
    const controller = new AbortController();
    const request = { controller, full: needsProofs.current };
    reading.current = request;
    const { signal } = controller;
    try {
      if (request.full) {
        const next = await getLeaderboard({ signal });
        if (signal.aborted) return;
        if (record.current?.querySelector('button:focus')) record.current.focus({ preventScroll: true });
        places.current = measureBoards(boards.current);
        setBoard({ state: 'ready', ...next });
        onBoard?.(next);
      } else {
        const summary = await getLeaderboard({ signal, ticker: true });
        if (signal.aborted) return;
        // A summary supersedes the last full answer but can never back a Verify button.
        setBoard(loadingBoard);
        onBoard?.(summary);
      }
      setPhase(current => current === 'unavailable' ? 'idle' : current);
    } catch (error) {
      // A missed periodic update keeps the last shared answer and the search running.
      if (!background && !signal.aborted && !isAbort(error)) markUnavailable();
    } finally {
      if (reading.current === request) reading.current = null;
    }
  }, [markUnavailable, onBoard]);

  useLayoutEffect(() => {
    moveBoards(places.current);
    places.current = null;
  }, [board]);

  useEffect(() => {
    const returning = tableVisible && !needsProofs.current;
    needsProofs.current = tableVisible;
    // A quick look at a profile can reuse the table until a newer summary is requested.
    const missing = reading.current ? !reading.current.full : board.state === 'loading';
    if (returning && missing) void refreshLeaderboard();
  }, [tableVisible, board.state, refreshLeaderboard]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- State changes only once the server has answered.
    void refreshLeaderboard();
    return () => reading.current?.controller.abort();
  }, [refreshKey, retry, refreshLeaderboard]);

  useEffect(() => {
    const profileSummary = !tableVisible && board.state === 'loading';
    if (!refreshMs || !(board.state === 'ready' || profileSummary)) return;
    const timer = setInterval(() => {
      if (!reading.current) void refreshLeaderboard(true);
    }, refreshMs);
    return () => clearInterval(timer);
  }, [board, tableVisible, refreshMs, refreshLeaderboard]);
  useEffect(() => () => { run.current?.abort(); run.current = null; }, []);

  async function mine(minerName, controller) {
    const { signal } = controller;
    const current = () => run.current === controller && !signal.aborted;
    let pendingChange = minerName !== name;
    let active = null;
    let nonce = 0;
    let extraNonce = 0;
    let best = null;
    // Attempts of this round across its searches; each search counts from zero.
    let roundAttempts = 0;
    while (current()) {
      setPhase('connecting');
      const offer = await getChallenge(minerName, { signal });
      if (!current()) return;
      // Only a confirmed start with an accepted name replaces the previous identity.
      if (pendingChange) {
        pendingChange = false;
        onNameChange(minerName);
        setDraft(null);
      }
      // A round stays minable while its Bitcoin block is in the window (the last ROUND_WINDOW
      // blocks, about a day); then the newest block starts a new round with fresh nonces.
      if (!active || active.round.height < offer.windowStart) {
        active = offer;
        nonce = randomStartNonce();
        extraNonce = 0;
        best = null;
        roundAttempts = 0;
        setRound(offer.round);
        setStats(previous => ({ ...previous, attempts: 0, rate: 0, bestHash: null }));
        await refreshLeaderboard();
        if (!current()) return;
      }
      setPhase('searching');
      // Each search runs until a proof, Stop, or the next round check.
      const search = new AbortController();
      const abortSearch = () => search.abort();
      signal.addEventListener('abort', abortSearch, { once: true });
      const recheck = setTimeout(abortSearch, ROUND_CHECK_MS);
      const challenge = active;
      const signature = signatureOf(challenge);
      const candidate = poolCandidate(signature, { time: Math.floor(Date.now() / 1000), extraNonce,
        zeros: best ? leadingZeros(best) + 1 : Math.max(challenge.minZeros, firstGoalZeros) });
      const started = performance.now();
      const rateAt = attempts => {
        const seconds = (performance.now() - started) / 1000;
        return seconds > 0 ? Math.round(attempts / seconds) : 0;
      };
      let result;
      try {
        result = await runSearch({
          entrants: [{ id: 'you', weight: 1, header: candidate.header, startNonce: nonce }],
          bits: candidate.bits,
          signal: search.signal,
          onProgress: progress => {
            if (current()) setStats(previous => ({ ...previous, attempts: roundAttempts + progress.attempts, rate: rateAt(progress.attempts) }));
          },
        }, { mode: 'auto' });
      } finally {
        clearTimeout(recheck);
        signal.removeEventListener('abort', abortSearch);
      }
      if (!current()) return;
      roundAttempts += result.attempts;
      setStats(previous => ({ ...previous, attempts: roundAttempts, rate: rateAt(result.attempts) }));
      // Every 2^32 nonces of this header tried: the next extraNonce opens a fresh header.
      if (result.status === 'exhausted') {
        extraNonce += 1;
        nonce = 0;
        continue;
      }
      if (result.status !== 'found') {
        nonce = Math.min(MAX_NONCE, nonce + result.attempts);
        continue;
      }
      nonce = Math.min(MAX_NONCE, result.nonce + 1);
      setPhase('submitting');
      const proof = { header: candidate.header + le(result.nonce, 4), coinbase: candidate.coinbase, branch: [] };
      try {
        await submitProof(signature, proof, { signal });
      } catch (error) {
        // Mining here ends without an answer, or with Stop; the block found is sent again beside it.
        if (isUnavailable(error)) onUnsent?.(signature, proof);
        if (!isAbort(error) && error.status === 410) { active = null; continue; }
        if (!isAbort(error) && error.status === 409) continue;
        throw error;
      }
      if (!current()) return;
      best = result.hash;
      setStats(previous => ({ ...previous, accepted: previous.accepted + 1, bestHash: result.hash }));
      onAccepted?.();
      await refreshLeaderboard();
    }
  }

  function reconnect() {
    if (board.state !== 'unavailable') return;
    setBoard(current => ({ ...current, state: 'retrying' }));
    setRetry(n => n + 1);
  }

  function join() {
    if (phase === 'unavailable') return reconnect();
    setTriedJoin(true);
    if (!nameValid || nameRefused || joined) return;
    run.current?.abort();
    const controller = new AbortController();
    run.current = controller;
    setMiningError(null);
    mine(runName, controller).catch(error => {
      if (run.current !== controller || isAbort(error)) return;
      if (error?.code === 'name-unavailable') {
        // The server decides; show its answer next to the name and stop without retrying.
        run.current = null;
        setRefusedName(runName);
        setPhase('idle');
        return;
      }
      if (isUnavailable(error)) return markUnavailable();
      run.current = null;
      setMiningError(error);
      setPhase('error');
    });
  }

  function stop() {
    run.current?.abort();
    run.current = null;
    setPhase('stopped');
  }

  const unavailable = t('The leaderboard server is unavailable right now. The simulator keeps working.');
  const nameHint = nameRule();
  let status = t('Choose the public name for your blocks, then start mining.');
  if (phase === 'connecting') status = t('Loading the current mining round…');
  if (phase === 'searching') status = t('Trying new nonces in round {round}.', { round: round?.height });
  if (phase === 'submitting') status = t('Hash found. Sending the block for verification…');
  if (phase === 'stopped') status = t('Stopped. Accepted blocks stay on the leaderboard.');
  if (phase === 'unavailable') status = board.state === 'retrying' ? t('Loading the leaderboard…') : unavailable;
  if (phase === 'error' && miningError) status = t('{error} Mining stopped. Start mining to try again.', { error: miningErrorMessage(miningError) });

  const recent = board.recent;
  const ready = board.state === 'ready';
  const ownRank = nameValid ? board.allTime.findIndex(row => row.name === name) + 1 : 0;
  // The mining card sits under the board and your own profile, and stays while this page mines.
  const mining = (profile === null || profile === name || joined) && <section className="stage-card pool-panel-mine" aria-labelledby="pool-panel-mine-title">
    <div className="pool-panel-mine-act">
      <h3 id="pool-panel-mine-title"><span {...term('pool.mine-title')}>{t('Keep mining for a better hash')}</span></h3>
      <div className="pool-panel-join">
        <div className="pool-panel-name" {...hint('pool.name')}>
          <label className="stage-label" htmlFor="pool-panel-name">{t('Name on the leaderboard')}</label>
          <input id="pool-panel-name" ref={nameField} value={runName} maxLength={20} autoComplete="nickname" spellCheck={false} disabled={joined}
            onChange={event => profile === null ? onNameChange(event.target.value) : setDraft(event.target.value === name ? null : event.target.value)}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === 'Enter') join();
              if (event.key === 'Escape' && draft !== null) cancelEdit();
            }}
            aria-invalid={showNameError || nameRefused}
            aria-describedby={showNameError || nameRefused ? 'pool-panel-name-error' : 'pool-panel-name-help'} />
        </div>
        {joined ? <button className="btn btn-negative" {...hint('pool.stop')} onClick={stop}>{t('Stop')}</button>
          : <button className="btn btn-emphasized" {...(phase !== 'unavailable' && hint('pool.join'))}
              aria-disabled={board.state === 'retrying'} onClick={join}>
              {phase === 'unavailable' ? t('Check connection') : t('Start mining')}
            </button>}
      </div>
      {showNameError || nameRefused
        ? <p id="pool-panel-name-error" className="pool-panel-error" role="alert">{nameRefused ? t('This name is not available. Please choose another.') : nameHint}</p>
        : <p id="pool-panel-name-help" className="pool-panel-help">{draft !== null && nameValid
          ? t('Start mining to use {name} for your next blocks. This profile stays with {profile}.', { name: runName, profile: name })
          : nameHint} {t('Your name appears on every block you submit. Anyone using the same name shares your ranking.')}</p>}
      {draft !== null && !joined && <div><button type="button" className="btn btn-transparent" onClick={cancelEdit}>{t('Cancel')}</button></div>}
    </div>
    <div className="pool-panel-mine-run">
      <p className={`pool-panel-status${phase === 'unavailable' || phase === 'error' ? ' pool-panel-status-problem' : ''}`} role="status">{status}</p>
      <dl className="pool-panel-stats">
        <div><dt><span {...term('pool.round')}>{t('Round')}</span></dt><dd>{round ? <a href={blockLink(round.height)} target="_blank" rel="noreferrer"
          {...hint('pool.bitcoin-block', round.height)}>#{round.height}</a> : '—'}</dd></div>
        <div><dt><span {...term('pool.attempts')}>{t('Attempts this round')}</span></dt><dd>{formatNumber(stats.attempts)}</dd></div>
        <div><dt><span {...term('pool.rate')}>{t('Hashes per second')}</span></dt><dd>{formatNumber(stats.rate)}</dd></div>
        <div><dt><span {...term('pool.accepted')}>{t('Accepted blocks')}</span></dt><dd>{formatNumber(stats.accepted)}</dd></div>
        <div><dt><span {...term('pool.best')}>{t('Your best this round')}</span></dt><dd>{stats.bestHash
          ? `${leadingZeros(stats.bestHash)} · ${formatFindDifficulty(proofScore(stats.bestHash))}` : '—'}</dd></div>
      </dl>
      <p className="pool-panel-help">{t('Blocks you find in Panorama are sent here automatically. On this page your browser searches for smaller hashes until you stop. After each accepted block, it looks for one more leading zero.')}</p>
    </div>
  </section>;

  if (profile !== null) return <section className="pool-panel stage-view" aria-labelledby="miner-profile-title">
    <MinerProfile key={profile} name={profile} ownName={name} refreshKey={refreshKey + stats.accepted} onBack={onCloseProfile} />
    {mining}
  </section>;

  return <section className="pool-panel stage-view" aria-labelledby="pool-panel-title">
    <div className="stage">
      <StageHead id="pool-panel-title" title={t('Leaderboard')}
        lead={t('The smallest hash takes first place. Small hashes are rare, so they take many tries or luck. These are simulator blocks, not Bitcoin blocks, and earn no bitcoin.')} />
      <nav className="pool-shortcuts" aria-label={t('Leaderboard sections')}>
        {ready && <>
          <button type="button" onClick={() => jump('pool-panel-round-title')}>{t('Last {n}', { n: ROUND_WINDOW })}</button>
          <button type="button" onClick={() => jump('pool-panel-board-title')}>{t('All time')}</button>
        </>}
        <button type="button" className="pool-jump-rounds" onClick={() => jump('finished-rounds-title')}>{t('Rounds')}</button>
        <button type="button" onClick={() => { rules.current.open = true; jump('pool-rules-title'); }}>{t('Rules')}</button>
      </nav>
      <div className="stage-body" ref={record} tabIndex={-1} aria-live="polite">
        <AllTimeRecord board={board} onOpenProfile={onOpenProfile} joined={joined} onRetry={reconnect} />
      </div>
      {nameValid && <p className="pool-panel-personal"><a className="btn btn-default" href={minerProfileHash(name)} {...hint('pool.own-profile')} onClick={event => {
        if (!onOpenProfile || !plainClick(event)) return;
        event.preventDefault(); onOpenProfile(name);
      }}>{t('Your personal bests · {name}', { name })}</a>{ready && ownRank > 0 && <span className="stage-pill">{t('Rank #')}{ownRank}</span>}</p>}
    </div>

    {mining}

    <div className="stage-cards pool-panel-boards" ref={boards}>
      <section className="stage-card pool-panel-board" aria-labelledby="pool-panel-round-title">
        <h3 id="pool-panel-round-title" tabIndex={-1}><span {...term('pool.recent')}>{t('Last {n} Bitcoin blocks', { n: ROUND_WINDOW })}</span>{recent ? <> {t('· #')}{recent.from}–<a href={blockLink(recent.to)} target="_blank" rel="noreferrer"
          {...hint('pool.bitcoin-block', recent.to)}>#{recent.to}</a></> : ''}</h3>
        {board.state === 'loading' && <p>{t('Loading the leaderboard…')}</p>}
        {board.state === 'unavailable' && <p className="pool-panel-board-note">{unavailable}</p>}
        {ready && (!recent || recent.rows.length === 0) &&
          <p>{t('No entries in this window yet. Mine a block to take first place.')}</p>}
        {ready && recent?.rows.length > 0 &&
          <BoardTable id="pool-panel-round-title" label={t('Results · Last {n} Bitcoin blocks', { n: ROUND_WINDOW })} rows={recent.rows} ownName={name} open={openRow} onToggle={setOpenRow} onOpenProfile={onOpenProfile} />}
      </section>

      <section className="stage-card pool-panel-board" aria-labelledby="pool-panel-board-title">
        <h3 id="pool-panel-board-title" tabIndex={-1}><span {...term('pool.all-time')}>{t('All time · top 20')}</span></h3>
        {ready && board.allTime.length === 0 && <p>{t('No blocks yet.')}</p>}
        {ready && board.allTime.length > 0 &&
          <BoardTable id="pool-panel-board-title" label={t('Results · All time')} rows={board.allTime} ownName={name} open={openRow} onToggle={setOpenRow} onOpenProfile={onOpenProfile} />}
        <p className="pool-panel-help pool-panel-genesis" {...term('pool.genesis')}>
          {t('Genesis {hash}, points to Bitcoin block {height}.',
            { hash: <code>{shortHash(GENESIS.hash, 16)}</code>, height: GENESIS.anchor.height })}</p>
      </section>
      <RoundHistory refreshKey={refreshKey + stats.accepted} />
    </div>

    <details className="stage-notes pool-panel-explainer" ref={rules}>
      <summary id="pool-rules-title" {...hint('pool.rules')}>{t('How the leaderboard counts')}</summary>
      <ul>
        <li>{t('Most leading zeros wins. With equal zeros, the smaller hash is ahead.')} {t('The number of blocks does not count.')}</li>
        <li>{t('Your name goes into the first transaction (coinbase) of every block you mine, with a fingerprint of {fields}. In Panorama, blocks of all simulated miners count for you, because your browser did the work.',
          { fields: <code>{t('genesis | round | your name')}</code> })}</li>
        <li>{t('The genesis hash is the fingerprint of the simulator’s first block. It ties your work to this site. The round is a recent real Bitcoin block. Nobody knows its hash in advance, and it counts only while it is one of the last {n} (about a day). So nobody can stockpile blocks.', { n: ROUND_WINDOW })}</li>
        <li>{t('The server checks every block again, and Verify does the same in your browser. The board stores your name, the block and the time. The name is generated unless you choose one. There is no account.')}</li>
      </ul>
    </details>
  </section>;
}
