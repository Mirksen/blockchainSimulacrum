import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { locale, t } from '../../i18n.js';
import { CoachMark } from './CoachMark';
import { CreateNameForm } from './CreateNameForm';
import { RepeatToggle } from './RepeatToggle';
import { TargetPicker } from './TargetPicker';
import { usePeakHold } from '../../hooks/usePeakHold';
import { MIN_DIFFICULTY, MAX_DIFFICULTY } from '../../lib/difficulty';
import './cardKit.css';
import './NextBlockCard.css';
import { formatAmount, issueText, shortHash } from './blockView';
import { Avatar as Initial } from './blockParts';
import { fixed, minerColor } from './minerDetailsModel';
import { SLOW_MS } from '../../lib/powSearch';
import { useMiningShortcut } from '../../lib/miningShortcut';
import { hint, term } from '../../lib/hints';

const MinerPopover = lazy(() => import('./MinerDetails').then(module => ({ default: module.MinerPopover })));
const StreamWall = lazy(() => import('./MinerDetails').then(module => ({ default: module.StreamWall })));

// Next block card (web/DESIGN.md, "Card grid" and "Interaction patterns").
// One filled primary per mode:
//   fresh   "Start demo"            idle   "Mining"
//   mining  "Pause" (replaces Play, also between the blocks of a repeating run; repeat stays beside it)
// Auto-mine is a setting: it never starts or stops a search. `repeating` says that a run
// started with Play continues with the next block.
//   repair  "Re-mine block #K"      paused "Mining" (a new search)
//
// miners:    [{ name, hashpower?, color? }]  (color: any CSS color, defaults to var(--<name>));
//            the odds follow hashpower, the nonces a miner tries per turn
// race:      { perMiner: { [name]: { nonce, hash, zeros, iterations } }, attempts, elapsedMs, targetSeconds, winner }
// lastRound: { index, winner, nonce, attempts, elapsedMs, difficulty?, perMiner: { [name]: { nonce, zeros } } }
// repair:    { next, order, undoOnly?, stuck?, reason? }  order = the re-mine path in order, `next` the block to re-mine now
//            (with undoOnly the edited block; `stuck` and `reason` name the block and the rule re-mining cannot fix);
//            blocks before `next` in `order` count as done
// onCreateMiner(name) returns { ok, error }; the header action stays mounted across rounds.
// A click on a miner opens its popover (MinerDetails.jsx), between races and during one:
// onShare(name, percent) sets its share of the hashpower, which is its chance to find the next
// block; onOpenMiner(name) opens the miner drawer. Between races the popover also renames it:
// onRenameMiner(name, next) -> { ok, error } for this session. perMiner: { [name]: progress }
// of the running or the last race, with each miner's newest attempts (`stream`).
// During a race "All streams" shows every miner's attempts side by side.
// suggestion: { title, onOpen } or null. In free play a quiet line below the race names the next
// mission; its button (never filled) opens the missions.

// The "M" key presses the button that announces it (aria-keyshortcuts="M"): Mining between
// races, "Re-mine block #K" during a repair. It stays off while the learner types, with a
// modifier held, on key repeat and while a dialog is open.
function isTyping(target) {
  return Boolean(target?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]'));
}
function useMineKey(action) {
  const enabled = useMiningShortcut();
  const latest = useRef(action);
  useEffect(() => { latest.current = enabled ? action : null; });
  useEffect(() => {
    const onKeyDown = event => {
      if (event.key !== 'm' && event.key !== 'M') return;
      if (event.repeat || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target) || document.querySelector('dialog[open]')) return;
      if (!latest.current) return;
      event.preventDefault();
      latest.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
  return enabled;
}

const count = value => Number(value ?? 0).toLocaleString(locale());
// From six boxes on the hash needs the full row, so the lanes stack in a wider card already.
const lanesClass = difficulty => `next-block-lanes${difficulty > 5 ? ' is-long' : ''}`;
const seconds = ms => `${fixed(Math.max(0, Number(ms) || 0) / 1000)} s`;
const zeroCount = (n, goal) => goal === 1
  ? t('{n}/1 zero', { n })
  : t('{n}/{goal} zeros', { n, goal });

const BoltIcon = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 1.5L3 9h4.5l-1 5.5L13 7H8.5z" fill="currentColor" /></svg>
);
const PauseIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="3" y="2.5" width="2" height="7" rx=".6" fill="currentColor" /><rect x="7" y="2.5" width="2" height="7" rx=".6" fill="currentColor" /></svg>
);
const PlayIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3l8 5-8 5z" fill="currentColor" /></svg>
);
const UndoIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6h6a3.5 3.5 0 0 1 0 7H6M4 6l3-3M4 6l3 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
const MinusIcon = () => <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 5h7" stroke="currentColor" strokeWidth="1.5" /></svg>;
const PlusIcon = () => <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 5h7M5 1.5v7" stroke="currentColor" strokeWidth="1.5" /></svg>;
const CheckIcon = () => (
  <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.3l2.3 2.3 4.7-5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

// A miner's initial: a miner always has a color, without its own the third text color.
function Avatar({ miner }) {
  return <Initial name={miner.name} color={miner.color} colorKey={miner.colorKey} fallback="var(--text-3)" />;
}

function Track({ zeros, difficulty, label, hintProps = null }) {
  const reached = Math.max(0, Math.min(zeros ?? 0, difficulty));
  const pct = difficulty > 0 ? (reached / difficulty) * 100 : 0;
  const ticks = Array.from({ length: Math.max(0, difficulty - 1) }, (_, i) => ((i + 1) / difficulty) * 100);
  return (
    <div className="next-block-track" data-peak={reached} role="img" aria-label={label} {...hintProps}>
      <span className="next-block-track-rail" />
      <span className="next-block-track-fill" style={{ width: `${pct}%` }} />
      {ticks.map(left => <span key={left} className="next-block-track-cp" style={{ left: `${left}%` }} />)}
      <span className="next-block-track-cp is-goal" style={{ left: 'calc(100% - 1px)' }} />
      <span className="next-block-track-runner" style={{ left: `clamp(6px, ${pct}%, calc(100% - 6px))` }} />
    </div>
  );
}

// Current hash with its first `difficulty` characters checked against the target.
function CheckedHash({ hash, difficulty }) {
  // Before the first attempt the same boxes wait empty, so the lane keeps its shape.
  if (!hash) return (
    <span className="next-block-hx" style={{ '--d': difficulty }} role="img" aria-label={t('no hash yet')}>
      {Array.from({ length: difficulty }, (_, i) => <span key={i} className="next-block-hx-c is-empty" />)}
    </span>
  );
  const head = hash.slice(0, difficulty).split('');
  const hits = head.filter(c => c === '0').length;
  const rest = hash.slice(difficulty);
  const label = t('Current hash {hash}, {checks}', {
    hash: shortHash(hash, Math.max(8, difficulty)), checks: head.map(c => c === '0' ? t('{c} meets the target', { c }) : t('{c} does not', { c })).join(', ')
  });
  return (
    <span className="next-block-hx" style={{ '--d': difficulty }} aria-label={label} data-hits={hits}>
      {head.map((c, i) => <span key={i} className={`next-block-hx-c${c === '0' ? ' is-hit' : ''}`}>{c}</span>)}
      <span className="next-block-hx-rest">{rest.slice(0, -4)}</span><span>{rest.slice(-4)}</span>
    </span>
  );
}

export function NextBlockCard({
  nextBlock, onResume, panorama = false, detailsOpen = false, mode = 'idle', index, txCount = 0, reward, difficulty = 2, onDifficulty, autoMine = false, onAutoMine, repeating = false,
  onStartDemo, onMine, onPause, onRemine, repair = null, miners = [], race = null, lastRound = null, payment = null,
  backedMiner = null, onBack, coach = null, signature = null, onCreateMiner, minersFull = false, onRenameMiner, onShare, onOpenMiner, perMiner = {},
  slowMotion = false, onSlowMotion, loweringStartsNewChain = false, suggestion = null
}) {
  const isMining = mode === 'mining';
  const isRepair = mode === 'repair';
  const isFresh = mode === 'fresh';
  const isPaused = mode === 'paused';
  const settingsLocked = isMining || isRepair;
  const target = '0'.repeat(difficulty);
  const [liveOpen, setLiveOpen] = useState(null);
  const [wall, setWall] = useState(false);

  const meta = isFresh ? t('· Genesis only')
    : (isMining ? t('· {txCount} tx', { txCount }) : t('· {txCount} tx selected', { txCount }))
      + (reward != null ? t(' · reward {reward}', { reward: formatAmount(reward) }) : '');
  let headStatus = null;
  if (isMining) headStatus = slowMotion ? (
    <span className="next-block-slow" role="status">
      <span className="card-kit-pill is-pending"><i aria-hidden="true" />{t('Slow motion · {rate} tries/s', { rate: Math.round(1000 / SLOW_MS) })}</span>
      {onSlowMotion && <button type="button" className="card-kit-btn is-sm" {...hint('next.normal-speed')} onClick={() => onSlowMotion(false)}>{t('Normal speed')}</button>}
    </span>
  ) : <span className="card-kit-pill is-live"><i aria-hidden="true" />{t('Mining block #{index}…', { index })}</span>;
  if (isPaused) headStatus = <span className="card-kit-pill is-none"><PauseIcon />{t('Paused')}</span>;
  const headAside = isRepair
    ? <span className="next-block-paused" role="status"><PauseIcon />{t('Paused while the chain is invalid')}</span>
    : null;

  const repeatToggle = (
    <RepeatToggle name={t('Auto-mine')} pressed={autoMine} onToggle={onAutoMine} disabled={isRepair} hint={hint('next.auto-mine', autoMine)} />
  );
  const stepper = (
    <CoachMark target="workbench.difficulty" coach={coach} className="next-block-coach-inline">
      <span className={`next-block-stepper${settingsLocked ? ' is-locked' : ''}`}>
        <span {...term('next.difficulty', isMining ? 'mining' : isRepair ? 'repair' : null)}>{t('Difficulty')}</span>
        <span className="next-block-stepper-box">
          <button type="button" aria-label={t('Lower difficulty')} disabled={settingsLocked || difficulty <= MIN_DIFFICULTY}
            {...hint('next.lower', loweringStartsNewChain)} onClick={() => onDifficulty?.(difficulty - 1)}><MinusIcon /></button>
          <output aria-label={t('Difficulty')}>{difficulty}</output>
          <button type="button" aria-label={t('Raise difficulty')} disabled={settingsLocked || difficulty >= MAX_DIFFICULTY}
            {...hint('next.raise')} onClick={() => onDifficulty?.(difficulty + 1)}><PlusIcon /></button>
        </span>
      </span>
    </CoachMark>
  );

  const running = isMining || (repeating && !isRepair);
  const [creating, setCreating] = useState(false);
  const createDisabled = running || isRepair || minersFull;
  if (creating && createDisabled) setCreating(false);
  const startsDemo = isFresh;
  const repairNext = repair?.next ?? repair?.order?.[0];
  const shortcut = useMineKey(isRepair
    ? (repair && !repair.undoOnly && repairNext !== undefined ? () => onRemine?.(repairNext) : null)
    : (!running && !startsDemo ? () => onMine?.() : null));
  // Keep the same button mounted so keyboard focus follows Play → Pause → Play.
  const actionTarget = running || isRepair ? undefined : startsDemo ? 'workbench.start-demo' : 'workbench.mine';
  const action = (
    <CoachMark target={actionTarget} coach={actionTarget ? coach : null} className="next-block-coach-inline">
      <button type="button" className={isRepair ? 'card-kit-btn is-lg' : 'btn-primary'}
        disabled={isRepair} {...hint(isRepair ? 'next.mine-locked' : running ? 'next.pause' : startsDemo ? 'next.start-demo' : 'next.mine', shortcut)}
        aria-keyshortcuts={shortcut && !running && !startsDemo && !isRepair ? 'M' : undefined}
        onClick={event => running ? onPause?.() : startsDemo ? onStartDemo?.(event.currentTarget) : onMine?.()}>
        {running ? <PauseIcon /> : <PlayIcon />}
        {running ? t('Pause') : startsDemo ? t('Start demo') : t('Mine block')}
      </button>
    </CoachMark>
  );

  return (
    <section className={`next-block is-${mode}`} aria-label={isMining ? t('Next block {index}, being mined', { index })
      : isRepair ? t('Next block {index}, paused while the chain is invalid', { index })
        : t('Next block {index}', { index })}
      aria-busy={isMining ? 'true' : undefined}>
      <div className="next-block-head">
        <h2 className="next-block-title" {...term('next.title')}>{t('Next block #{index}', { index })}</h2>
        <span className="next-block-meta">{meta}</span>
        {panorama && <TargetPicker nextBlock={nextBlock} locked={settingsLocked || repeating} onDifficulty={onDifficulty} onResume={onResume} />}
        {onCreateMiner && (
          <span className="hint-wrap next-block-create-wrap" {...hint('next.create-miner', minersFull)}>
            <button type="button" className={`btn-tinted ${creating ? 'is-open' : 'is-quiet'}`}
              aria-label={t('Create miner')} aria-expanded={creating} disabled={createDisabled}
              onClick={() => setCreating(open => !open)}><PlusIcon />{t('Miner')}</button>
          </span>
        )}
        {headStatus}
        {headAside}
      </div>
      {signature}
      <div className="next-block-actions">
        {!panorama && stepper}
        <div className="next-block-action" role="group" aria-label={t('Mining controls')}>
          {action}
          {repeatToggle}
        </div>
      </div>
      {isRepair
        ? <RepairBody repair={repair} difficulty={difficulty} target={target} onRemine={onRemine} coach={coach} />
        : isMining
          ? <LiveRace showDetails={!panorama || detailsOpen} miners={miners} race={race} index={index} difficulty={difficulty} bits={nextBlock?.bits} target={target} backedMiner={backedMiner} coach={coach}
            onShare={onShare} onOpenMiner={onOpenMiner} open={liveOpen} setOpen={setLiveOpen} wall={wall} setWall={setWall} />
          : <LastRound panorama={panorama} payment={payment} miners={miners} lastRound={lastRound} race={isPaused ? race : null} difficulty={difficulty} bits={nextBlock?.bits}
            backedMiner={backedMiner} onBack={onBack} coach={coach} isFresh={isFresh}
            onRenameMiner={onRenameMiner} onShare={onShare} onOpenMiner={onOpenMiner} perMiner={perMiner} />}
      {creating && onCreateMiner && (
        <div className="next-block-create">
          <CreateNameForm noun="miner" label={t('New miner name')} placeholder={t('New miner, e.g. Hal')}
            hint={t('Joins the next race with an equal share of the hashpower and no coins. Use 2–16 letters or digits.')}
            onCreate={onCreateMiner} onCancel={() => setCreating(false)} />
        </div>
      )}
      {suggestion && <div className="next-block-suggestion">
        <span>{t('Want a goal? Next mission: {title}.', { title: suggestion.title })}</span>
        <button type="button" className="card-kit-btn is-sm" {...hint('next.start-mission', suggestion.title)} onClick={suggestion.onOpen}>{t('Start mission')}</button>
      </div>}
    </section>
  );
}

// Translate session errors on render, not when a rename is refused.
function renameError(message) {
  const taken = /^A wallet named (.+) already exists\.$/.exec(message);
  if (taken) return t('A wallet named {name} already exists.', { name: taken[1] });
  const missing = /^(.+) does not exist\.$/.exec(message);
  if (missing) return t('{name} does not exist.', { name: missing[1] });
  switch (message) {
    case 'This miner cannot be renamed.': return t('This miner cannot be renamed.');
    case 'This name is not available.': return t('This name is not available.');
    case 'Wait until the current block is found.': return t('Wait until the current block is found.');
    case 'Use 2–16 letters or digits for the miner name.': return t('Use 2–16 letters or digits for the miner name.');
    default: return message;
  }
}

// The name field of a miner's popover between races: a display name for this session.
function MinerNameField({ miner, onRename, onDone }) {
  const id = useId();
  const [draft, setDraft] = useState(miner.name);
  const [error, setError] = useState('');
  const commit = () => {
    const next = draft.trim();
    if (next === miner.name) return true;
    const result = onRename?.(miner.name, next) ?? { ok: false, error: 'This miner cannot be renamed.' };
    if (!result.ok) { setError(result.error || 'This name is not available.'); return false; }
    setError('');
    return true;
  };
  return (
    <div className="next-block-editor-field">
      <label htmlFor={`${id}-name`}>{t('Name')}</label>
      <input id={`${id}-name`} className="card-kit-input" value={draft} maxLength={16} autoComplete="off" spellCheck={false}
        aria-invalid={error ? 'true' : 'false'} aria-describedby={error ? `${id}-error` : undefined}
        onChange={event => { setDraft(event.target.value); setError(''); }} onBlur={commit}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (commit()) onDone(); } }} />
      {error && <p className="card-kit-error next-block-editor-error" role="alert" id={`${id}-error`}>{renameError(error)}</p>}
    </div>
  );
}

function LastRound({ panorama, payment, miners, lastRound, race, difficulty, bits, backedMiner, onBack, coach, isFresh, onRenameMiner, onShare, onOpenMiner, perMiner }) {
  // The miner whose editor is open, by its position: a rename keeps the editor on it.
  const [editing, setEditing] = useState(null);
  const editable = Boolean(onRenameMiner || onShare || onOpenMiner);
  const d = lastRound?.difficulty ?? difficulty;
  const coached = coach?.target === 'workbench.back-miner';
  let summary;
  if (race) {
    summary = race.attempts === 1 ? t('Paused after one attempt · {time}. Mining again starts a fresh search.', { time: <b>{seconds(race.elapsedMs)}</b> })
      : t('Paused after {attempts} attempts · {time}. Mining again starts a fresh search.', {
      attempts: <b>{count(race.attempts)}</b>, time: <b>{seconds(race.elapsedMs)}</b>
    });
  } else if (lastRound) {
    summary = t('Last round #{index}: {winner} won at nonce {nonce} · {tries} · {time}', {
      index: lastRound.index,
      winner: <span className="next-block-winner" style={{ color: minerColor(miners.find(m => m.name === lastRound.winner) ?? { name: lastRound.winner }) }}>{lastRound.winner}</span>,
      nonce: <b>{count(lastRound.nonce)}</b>, tries: lastRound.attempts === 1 ? t('1 try') : t('{n} tries', { n: <b>{count(lastRound.attempts)}</b> }), time: <b>{seconds(lastRound.elapsedMs)}</b>
    });
  } else {
    summary = isFresh
      ? t('Start demo mines block #1 and shares its reward with the other wallets; the transfers wait for #2.')
      : t('No round yet. Mine a block to watch the miners race.');
  }
  return (
    <div className="next-block-body" data-round="last">
      <CoachMark target="workbench.back-miner" coach={coach} className="next-block-coach-block">
        <div className={lanesClass(difficulty)}>
          {miners.map((miner, index) => {
            const result = race?.perMiner?.[miner.name] ?? lastRound?.perMiner?.[miner.name] ?? null;
            const isWinner = !race && lastRound?.winner === miner.name;
            const backed = backedMiner === miner.name;
            const zeros = result ? Math.min(result.zeros ?? 0, d) : 0;
            const open = editing === index;
            // In free play the boxes and the track already show the zeros, or that there was no round.
            const note = result
              ? <>{t('nonce {nonce}', { nonce: count(result.nonce) })}{!panorama && <> · {isWinner ? <em className="is-win">{zeroCount(zeros, d)}</em> : zeroCount(zeros, d)}</>}</>
              : panorama ? null : t('no round yet');
            const who = <><Avatar miner={miner} /><span className="next-block-nm"><b>{miner.name}</b>
              {(note || backed) && <small>{note}{backed && <>{note && ' · '}<em className="is-backed">{t('backed')}</em></>}</small>}</span></>;
            return (
              <div key={index} className="next-block-lane-wrap">
              <div className={`next-block-lane${isWinner ? ' is-winner' : ''}${backed ? ' is-backed' : ''}${open ? ' is-editing' : ''}`}
                style={{ '--miner-color': minerColor(miner) }} data-miner={miner.name}>
                {editable ? (
                  <button type="button" className="next-block-who is-button" aria-expanded={open} {...hint('next.miner', miner.name)}
                    aria-label={t('{name}: hashpower, attempts and name', { name: miner.name })} onClick={() => setEditing(open ? null : index)}>{who}</button>
                ) : <div className="next-block-who">{who}</div>}
                {panorama ? <div className="next-block-live">
                  <CheckedHash hash={result?.hash} difficulty={d} />
                  <Track zeros={zeros} difficulty={d} label={t('{p0} reached {p1} of {p2} leading zeros', { p0: miner.name, p1: zeros, p2: d })} />
                </div> : <Track zeros={zeros} difficulty={d} hintProps={hint('next.progress')}
                  label={result ? t('{p0} reached {p1} of {p2} leading zeros', { p0: miner.name, p1: zeros, p2: d }) : t('{p0} has not raced yet', { p0: miner.name })} />}
                <div className="next-block-lane-end">
                  <button type="button" className={`card-kit-btn is-sm${backed ? ' is-pressed' : coached ? '' : ' is-ghost'}`}
                    aria-pressed={backed ? 'true' : 'false'} {...hint('next.back', miner.name, backed)} onClick={() => onBack?.(backed ? null : miner.name)}>
                    {backed && <CheckIcon />}{t('Back {name}', { name: miner.name })}
                  </button>
                </div>
              </div>
              {open && (
                <Suspense fallback={null}><MinerPopover miner={miner} miners={miners} progress={perMiner?.[miner.name]} difficulty={d} bits={bits} onShare={onShare}
                  onOpenDetails={onOpenMiner} onClose={() => setEditing(null)}>
                  {onRenameMiner && <MinerNameField key={miner.name} miner={miner} onRename={onRenameMiner} onDone={() => setEditing(null)} />}
                </MinerPopover></Suspense>
              )}
              </div>
            );
          })}
        </div>
      </CoachMark>
      {/* Under the lanes: a text that comes and goes with a round must not move them. */}
      <div className="next-block-summary">{summary}</div>
      {payment && !race && <div className="next-block-payment" role="status">
        <span>{payment.blockIndex === null
          ? t('Your payment to {to} is still waiting in the mempool.', { to: payment.to })
          : t('Your payment to {to} is in block #{index}.', { to: payment.to, index: payment.blockIndex })}</span>
        {payment.open && <button type="button" className="card-kit-link" {...hint('next.payment')} onClick={payment.open}>{t('View transaction')}</button>}
      </div>}
    </div>
  );
}

function LiveMinerLane({ miner, p, difficulty, isWinner, backed, open = false, onOpen }) {
  const zeros = Math.min(p?.zeros ?? 0, difficulty);
  const peak = usePeakHold(Math.min(p?.peakZeros ?? zeros, difficulty), p?.iterations ?? -1);
  const who = <><Avatar miner={miner} /><span className="next-block-nm"><b>{miner.name}</b>
    <small>{t('nonce {nonce}', { nonce: p ? count(p.nonce) : '–' })}{backed && <> · <em className="is-backed">{t('backed')}</em></>}</small></span></>;
  return (
    <div className={`next-block-lane is-live${isWinner ? ' is-winner' : ''}${backed ? ' is-backed' : ''}${open ? ' is-editing' : ''}`}
      style={{ '--miner-color': minerColor(miner) }} data-miner={miner.name}>
      {onOpen ? (
        <button type="button" className="next-block-who is-button" aria-expanded={open} {...hint('next.miner', miner.name)}
          aria-label={t('{name}: hashpower and attempts', { name: miner.name })} onClick={onOpen}>{who}</button>
      ) : <div className="next-block-who">{who}</div>}
      <div className="next-block-live" {...hint('next.live-progress')}>
        <CheckedHash hash={p?.hash} difficulty={difficulty} />
        <Track zeros={peak} difficulty={difficulty} label={t('{name} recent peak {peak} of {difficulty} leading zeros', { name: miner.name, peak, difficulty })} />
      </div>
      <div className="next-block-lane-end">
        <span className={`card-kit-pill ${isWinner ? 'is-ok' : 'is-none'}`}>
          {isWinner ? zeroCount(zeros, difficulty) : t('Peak {peak}/{difficulty}', { peak, difficulty })}
        </span>
      </div>
    </div>
  );
}

// `open` (the miner whose popover is open) and `wall` live in the card, so they stay through
// the blocks of an Auto-mine run, when each new race mounts LiveRace again.
function LiveRace({ showDetails, miners, race, index, difficulty, bits, target, backedMiner, coach, onShare, onOpenMiner, open, setOpen, wall, setWall }) {
  const targetSeconds = race?.targetSeconds;
  const elapsed = race?.elapsedMs ?? 0;
  const goal = locale() === 'de' ? String(targetSeconds).replace('.', ',') : targetSeconds;
  const timePct = targetSeconds ? Math.min(100, (elapsed / 1000 / targetSeconds) * 100) : 0;
  return (
    <div className="next-block-body" data-round="live">
      {/* While a race runs, the "watch the race" step points at the lanes, not at the disabled button. */}
      <CoachMark target="workbench.mine" coach={coach} className="next-block-coach-block">
      <CoachMark target="workbench.back-miner" coach={coach} className="next-block-coach-block">
        <div className={lanesClass(difficulty)}>
          {miners.map(miner => (
            <div key={miner.name} className="next-block-lane-wrap">
              <LiveMinerLane miner={miner} p={race?.perMiner?.[miner.name]} difficulty={difficulty} isWinner={race?.winner === miner.name}
                backed={backedMiner === miner.name} open={open === miner.name}
                onOpen={onShare || onOpenMiner ? () => setOpen(current => (current === miner.name ? null : miner.name)) : undefined} />
              {open === miner.name && (
                <Suspense fallback={null}><MinerPopover miner={miner} miners={miners} progress={race?.perMiner?.[miner.name]} difficulty={difficulty} bits={bits}
                  onShare={onShare} onOpenDetails={onOpenMiner} onClose={() => setOpen(null)} /></Suspense>
              )}
            </div>
          ))}
        </div>
      </CoachMark>
      </CoachMark>
      {showDetails && <div className="next-block-summary">{t('Live round #{index}: the first hash not above the target wins. It starts with at least {target} · every try is a new nonce', { index, target: <span className="next-block-tgt">{target}</span> })}</div>}
      {showDetails && <div className="next-block-foot">
        <span>{race?.attempts === 1 ? t('1 attempt · {time}', { time: <b>{seconds(elapsed)}</b> })
          : t('{attempts} attempts · {time}', { attempts: <b>{count(race?.attempts)}</b>, time: <b>{seconds(elapsed)}</b> })}{targetSeconds ? t(' of the {goal} s target', { goal }) : null}</span>
        {targetSeconds ? <span className="next-block-timebar" role="img" aria-label={t('{elapsed} of {goal} seconds', { elapsed: fixed(elapsed / 1000), goal })}><i style={{ width: `${timePct}%` }} /></span> : null}
        <button type="button" className="next-block-new" aria-pressed={wall} onClick={() => setWall(on => !on)}
          {...hint('next.all-streams', wall)}>{wall ? t('Hide streams') : t('All streams')}</button>
      </div>}
      {showDetails && wall && <Suspense fallback={null}><StreamWall miners={miners} perMiner={race?.perMiner} difficulty={difficulty} onShare={onShare} onOpenDetails={onOpenMiner} /></Suspense>}
    </div>
  );
}

function RepairBody({ repair, difficulty, target, onRemine, coach }) {
  const shortcut = useMiningShortcut();
  const order = repair?.order ?? [];
  const next = repair?.next ?? order[0];
  const done = Math.max(0, order.indexOf(next));
  const rest = order.slice(done + 1);
  const then = rest.length ? t(' Then {blocks}.', { blocks: rest.map(i => `#${i}`).join(t(', then ')) }) : '';
  return (
    <div className="next-block-body" data-round="repair">
      <div className="next-block-repair-head"><span><b>{t('Chain invalid')}</b> · {repair?.undoOnly ? t('undo the edit') : t('re-mine in order')}</span>
        {order.length > 0 && !repair.undoOnly && (
          <span className="next-block-order" aria-label={t('Re-mine order, {done} of {total} done', { done, total: order.length })} {...hint('next.repair-order')}>
            {order.map((blockIndex, i) => (
              <span key={blockIndex} className="next-block-order-item">
                {i > 0 && <span className="next-block-order-ar" aria-hidden="true">→</span>}
                <span className={`next-block-ob${blockIndex === next ? ' is-next' : ''}${i < done ? ' is-done' : ''}`}>
                  <i>{i < done ? <CheckIcon /> : i + 1}</i>#{blockIndex}
                </span>
              </span>
            ))}
            <span className="card-kit-t3">{t('{done} of {total}', { done, total: order.length })}</span>
          </span>
        )}
      </div>
      {repair?.undoOnly
        // A broken transaction rule survives every re-mine; only undoing the edit repairs it.
        ? <div className="next-block-repair-row">
          <button type="button" className="btn-primary" {...hint('next.undo-edit')} onClick={() => repair.onUndo?.(next)}><UndoIcon />{t('Undo edit in block #{next}', { next })}</button>
          <small>{issueText(repair.reason ?? 'signature', repair.stuck ?? next)} {t('Re-mining leaves transactions unchanged, so it cannot fix this.')}</small>
          {repair.signatureTest != null && <CoachMark target="workbench.signature-test" coach={coach}>
            <button type="button" className="card-kit-btn is-ghost" {...hint('next.signature-test')} onClick={() => onRemine?.(repair.signatureTest)}>{t('Test proof of work anyway')}</button>
          </CoachMark>}
        </div>
        : <CoachMark target="workbench.remine" coach={coach} className="next-block-coach-block">
          <div className="next-block-repair-row">
            <button type="button" className="btn-primary" aria-keyshortcuts={shortcut ? 'M' : undefined} {...hint('next.remine', next, target, shortcut)} onClick={() => onRemine?.(next)}><BoltIcon />{t('Re-mine block #{next}', { next })}</button>
            <small>{t('Finds a new nonce so the hash of #{next} starts with {target} again.', { next, target })}{then}</small>
          </div>
        </CoachMark>}
      {!repair?.undoOnly && <div className="next-block-foot">
        <span>{t('Each re-mine is a full race at difficulty {difficulty}.', { difficulty })}</span>
      </div>}
    </div>
  );
}
