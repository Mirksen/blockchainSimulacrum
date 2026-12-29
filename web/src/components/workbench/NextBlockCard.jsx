import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { locale, t } from '../../i18n.js';
import { CoachMark } from './CoachMark';
import { canMove } from './motion';
import { useCreation } from './creationMotion';
import { CreateNameForm } from './CreateNameForm';
import { RepeatToggle } from './RepeatToggle';
import { TargetInspector } from './TargetInspector';
import { usePeakHold } from '../../hooks/usePeakHold';
import { MIN_DIFFICULTY, MAX_DIFFICULTY } from '../../lib/difficulty';
import './cardKit.css';
import './NextBlockCard.css';
import { formatAmount, issueText, personName, shortHash } from './blockView';
import { Avatar as Initial } from './blockParts';
import { fixed, minerColor } from './minerDetailsModel';
import { SLOW_MS } from '../../lib/powSearch';
import { useMiningShortcut } from '../../lib/miningShortcut';
import { focusIsFree } from '../../lib/keepFocus';
import { hint, term } from '../../lib/hints';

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
// race:      { perMiner: { [name]: { nonce, hash, zeros, iterations } }, attempts, elapsedMs, targetSeconds, winner };
//            between the blocks of a repeating run the last round with `over`
// lastRound: { index, winner, nonce, attempts, elapsedMs, difficulty?, perMiner: { [name]: { nonce, zeros } } }
// repair:    { next, order, undoOnly?, stuck?, reason? }  order = the re-mine path in order, `next` the block to re-mine now
//            (with undoOnly the edited block; `stuck` and `reason` name the block and the rule re-mining cannot fix);
//            blocks before `next` in `order` count as done
// onCreateMiner(name) returns { ok, error }; the header action stays mounted across rounds.
// A miner opens its full drawer directly, between races and during one.
// During a race "All streams" shows every miner's attempts side by side.
// Between the blocks of a repeating run the lanes keep the result of the last one: nothing
// comes, goes or moves in the moment before the next search.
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
      if (isTyping(event.target) || document.querySelector('dialog[open], .top-bar-menu, .hint-help-banner')) return;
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
const seconds = ms => `${fixed(Math.max(0, Number(ms) || 0) / 1000)}\u00a0s`;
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
  <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true"><path pathLength="1" d="M2.5 6.3l2.3 2.3 4.7-5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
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
    <span className="next-block-hx" style={{ '--d': difficulty }} role="img" aria-label={label} data-hits={hits}>
      {head.map((c, i) => <span key={i} className={`next-block-hx-c${c === '0' ? ' is-hit' : ''}`}>{c}</span>)}
      <span className="next-block-hx-rest">{rest.slice(0, -4)}</span><span>{rest.slice(-4)}</span>
    </span>
  );
}

export function NextBlockCard({
  nextBlock, panorama = false, detailsOpen = false, mode = 'idle', index, txCount = 0, reward, difficulty = 2, onDifficulty, autoMine = false, onAutoMine, repeating = false,
  onStartDemo, onMine, onPause, onRemine, repair = null, miners = [], race = null, lastRound = null, payment = null,
  backedMiner = null, onBack, coach = null, signature = null, onCreateMiner, minersFull = false, onShare, onOpenMiner, openMinerName, participants = miners, restarts = 0,
  slowMotion = false, onSlowMotion, loweringStartsNewChain = false, suggestion = null
}) {
  const isMining = mode === 'mining';
  const isRepair = mode === 'repair';
  const isFresh = mode === 'fresh';
  const isPaused = mode === 'paused';
  const settingsLocked = isMining || isRepair;
  const target = '0'.repeat(difficulty);
  const [wall, setWall] = useState(false);
  const showDetails = !panorama || detailsOpen;

  const meta = isFresh ? t('Genesis only')
    : (isMining ? t('{txCount} tx', { txCount }) : t('{txCount} tx selected', { txCount }))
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
  const createDisabled = running || isRepair || minersFull;
  const createButton = useRef(null);
  const mineButton = useRef(null);
  const [creating, setCreating, close] = useCreation(createDisabled ? mineButton : createButton);
  // A name begun before a run waits, switched off, until the run is over. A restart of the chain
  // (`restarts` counts them) and a full race drop it.
  const [draft, setDraft] = useState('');
  const [chain, setChain] = useState(restarts);
  if (chain !== restarts) {
    setChain(restarts);
    setDraft('');
    setCreating(false);
  } else if (minersFull && draft) setDraft('');
  else if (creating && createDisabled && !draft) setCreating(false);
  const startsDemo = isFresh;
  const repairNext = repair?.next ?? repair?.order?.[0];
  const shortcut = useMineKey(isRepair
    ? (repair && !repair.undoOnly && repairNext !== undefined ? () => onRemine?.(repairNext) : null)
    : (!running && !startsDemo ? () => onMine?.() : null));
  // A repair button gives way to the race, and the next one comes after it: the keyboard goes along.
  const repairButton = useRef(null);
  const repairing = useRef(false);
  const goOn = act => { repairing.current = true; act(); };
  useEffect(() => {
    if (!repairing.current) return;
    if (!isMining && !isRepair) repairing.current = false;
    if (focusIsFree() || document.activeElement === mineButton.current) (isRepair ? repairButton : mineButton).current?.focus({ preventScroll: true });
  }, [isMining, isRepair, repairNext]);
  // Keep the same button mounted so keyboard focus follows Play → Pause → Play.
  const actionTarget = running || isRepair ? undefined : startsDemo ? 'workbench.start-demo' : 'workbench.mine';
  const action = (
    <CoachMark target={actionTarget} coach={actionTarget ? coach : null} className="next-block-coach-inline">
      <button ref={mineButton} type="button" className={isRepair ? 'card-kit-btn is-lg' : 'btn-primary'}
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
        {panorama && <TargetInspector nextBlock={nextBlock} />}
        {onCreateMiner && (
          <span className="hint-wrap next-block-end" {...hint('next.create-miner', minersFull)}>
            <button ref={createButton} type="button" className={`btn-tinted ${creating ? 'is-open' : 'is-quiet'}`}
              aria-label={t('Create miner')} aria-expanded={creating} disabled={createDisabled}
              onClick={() => { setDraft(''); setCreating(open => !open); }}><PlusIcon />{t('Miner')}</button>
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
        ? <RepairBody repair={repair} difficulty={difficulty} target={target} button={repairButton} goOn={goOn} onRemine={onRemine} coach={coach} />
        : isMining || race?.over
          ? <LiveRace showDetails={showDetails} payment={payment} miners={miners} race={race} index={race?.index ?? index} difficulty={race?.difficulty ?? difficulty} target={target} backedMiner={backedMiner} coach={coach}
            onShare={onShare} onOpenMiner={onOpenMiner} openMinerName={openMinerName} wall={wall} setWall={setWall} />
          : <LastRound panorama={panorama} showDetails={showDetails} payment={payment} miners={miners} lastRound={lastRound} race={isPaused ? race : null} difficulty={difficulty}
            backedMiner={backedMiner} onBack={onBack} coach={coach} isFresh={isFresh}
            onOpenMiner={onOpenMiner} openMinerName={openMinerName} />}
      {creating && onCreateMiner && (
        <div className="next-block-create">
          <CreateNameForm noun="miner" label={t('New miner name')} draft={draft} onDraft={next => setDraft(next.draft)} locked={createDisabled} example="Mira" people={participants}
            hint={t('Joins the next race with an equal share of the hashpower and no coins. Use 2–16 letters or digits.')}
            onCreate={onCreateMiner} onClose={close} />
        </div>
      )}
      {suggestion && <div className="next-block-suggestion">
        <span>{t('Want a goal? Next mission: {title}.', { title: suggestion.title })}</span>
        <button type="button" className="card-kit-btn is-sm" {...hint('next.start-mission', suggestion.title)} onClick={suggestion.onOpen}>{t('Start mission')}</button>
      </div>}
    </section>
  );
}

function LastRound({ panorama, showDetails, payment, miners, lastRound, race, difficulty, backedMiner, onBack, coach, isFresh, onOpenMiner, openMinerName }) {
  // Draw only a fresh choice, never the existing check when a race ends.
  const choice = useRef(null);
  useLayoutEffect(() => {
    const path = choice.current?.querySelector('path');
    choice.current = null;
    if (canMove(path)) path.animate([
      { strokeDasharray: '1', strokeDashoffset: 1 }, { strokeDasharray: '1', strokeDashoffset: 0 }
    ], { duration: 190, delay: 24, fill: 'backwards', easing: 'ease-out' });
  }, [backedMiner]);
  const d = lastRound?.difficulty ?? difficulty;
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
            const open = openMinerName === miner.name;
            // In free play the boxes and the track already show the zeros, or that there was no round.
            const note = result
              ? <>{t('nonce {nonce}', { nonce: count(result.nonce) })}{!panorama && <> · {isWinner ? <em className="is-win">{zeroCount(zeros, d)}</em> : zeroCount(zeros, d)}</>}</>
              : panorama ? null : t('no round yet');
            const who = <><Avatar miner={miner} /><span className="next-block-nm"><b>{miner.name}</b>
              {(note || backed) && <small>{note}{backed && <>{note && ' · '}<em className="is-backed">{t('backed')}</em></>}</small>}</span></>;
            return (
              <div key={index} className="next-block-lane-wrap">
              <div className={`next-block-lane${isWinner ? ' is-winner' : ''}${backed ? ' is-backed' : ''}${open ? ' is-selected' : ''}`}
                style={{ '--miner-color': minerColor(miner) }} data-miner={miner.name}>
                {onOpenMiner ? (
                  <button type="button" className="next-block-who is-button" aria-expanded={open} {...hint('next.miner', miner.name)}
                    aria-label={t('{name}: hashpower, attempts and name', { name: miner.name })} onClick={() => onOpenMiner(open ? null : miner.name)}>{who}</button>
                ) : <div className="next-block-who">{who}</div>}
                {/* The same two rows as in a live lane: the card keeps its height when a search starts and ends. */}
                <div className="next-block-live">
                  <CheckedHash hash={result?.hash} difficulty={d} />
                  <Track zeros={zeros} difficulty={d} hintProps={panorama ? undefined : hint('next.progress')}
                    label={result ? t('{p0} reached {p1} of {p2} leading zeros', { p0: miner.name, p1: zeros, p2: d }) : t('{p0} has not raced yet', { p0: miner.name })} />
                </div>
                <div className="next-block-lane-end">
                  <button type="button" className="card-kit-btn"
                    aria-pressed={backed ? 'true' : 'false'} {...hint('next.back', miner.name, backed)} onClick={event => {
                      choice.current = event.currentTarget;
                      onBack?.(backed ? null : miner.name);
                    }}>
                    {backed && <CheckIcon />}{t('Back {name}', { name: miner.name })}
                  </button>
                </div>
              </div>
              </div>
            );
          })}
        </div>
      </CoachMark>
      {/* Under the lanes: a text that comes and goes with a round must not move them. */}
      <div className="next-block-summary">{summary}</div>
      {showDetails && <RoundFoot />}
      {payment && !race && <PaymentNote payment={payment} />}
    </div>
  );
}

const PaymentNote = ({ payment }) => (
  <div className="next-block-payment" role="status">
    <span>{payment.blockIndex === null
      ? t('Your payment to {to} is still waiting in the mempool.', { to: personName(payment.to) })
      : t('Your payment to {to} is in block #{index}.', { to: personName(payment.to), index: payment.blockIndex })}</span>
    {payment.open && <button type="button" className="card-kit-link" {...hint('next.payment')} onClick={payment.open}>{t('View transaction')}</button>}
  </div>
);

// The line under a round. It stays between two searches, so the card keeps its height; its
// button waits for the next one (web/DESIGN.md: switched off, not removed).
function RoundFoot({ race = null, wall = false, setWall = null }) {
  const targetSeconds = race?.targetSeconds;
  const elapsed = race?.elapsedMs ?? 0;
  const goal = locale() === 'de' ? String(targetSeconds).replace('.', ',') : targetSeconds;
  const timePct = targetSeconds ? Math.min(100, (elapsed / 1000 / targetSeconds) * 100) : 0;
  return (
    <div className="next-block-foot">
      {race && <span className="next-block-count"><span>{race.attempts === 1 ? t('1 attempt · {time}', { time: <b>{seconds(elapsed)}</b> })
        : t('{attempts} attempts · {time}', { attempts: <b>{count(race.attempts)}</b>, time: <b>{seconds(elapsed)}</b> })}</span>{targetSeconds ? <span className="next-block-goal">{t(' of the {goal} target', { goal: `${goal}\u00a0s` })}</span> : null}</span>}
      {race && targetSeconds ? <span className="next-block-timebar" role="img" aria-label={t('{elapsed} of {goal} seconds', { elapsed: fixed(elapsed / 1000), goal })}><i style={{ width: `${timePct}%` }} /></span> : null}
      <span className="hint-wrap next-block-end" {...hint('next.all-streams', wall)}>
        <button type="button" className="next-block-new" aria-pressed={wall} disabled={!setWall} onClick={() => setWall(on => !on)}>{wall ? t('Hide streams') : t('All streams')}</button>
      </span>
    </div>
  );
}

function LiveMinerLane({ miner, p, difficulty, isWinner, backed, open = false, onOpen }) {
  const zeros = Math.min(p?.zeros ?? 0, difficulty);
  const peak = usePeakHold(Math.min(p?.peakZeros ?? zeros, difficulty), p?.iterations ?? -1);
  const who = <><Avatar miner={miner} /><span className="next-block-nm"><b>{miner.name}</b>
    <small>{t('nonce {nonce}', { nonce: p ? count(p.nonce) : '–' })}{backed && <> · <em className="is-backed">{t('backed')}</em></>}</small></span></>;
  return (
    <div className={`next-block-lane is-live${isWinner ? ' is-winner' : ''}${backed ? ' is-backed' : ''}${open ? ' is-selected' : ''}`}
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

// Keep the stream wall open across automatic rounds.
function LiveRace({ showDetails, payment, miners, race, index, difficulty, target, backedMiner, coach, onShare, onOpenMiner, openMinerName, wall, setWall }) {
  return (
    <div className="next-block-body" data-round={race?.over ? 'last' : 'live'}>
      {/* While a race runs, the "watch the race" step points at the lanes, not at the disabled button. */}
      <CoachMark target="workbench.mine" coach={coach} className="next-block-coach-block">
      <CoachMark target="workbench.back-miner" coach={coach} className="next-block-coach-block">
        <div className={lanesClass(difficulty)}>
          {miners.map(miner => (
            <div key={miner.name} className="next-block-lane-wrap">
              <LiveMinerLane miner={miner} p={race?.perMiner?.[miner.name]} difficulty={difficulty} isWinner={race?.winner === miner.name}
                backed={backedMiner === miner.name} open={openMinerName === miner.name}
                onOpen={onOpenMiner && (() => onOpenMiner(openMinerName === miner.name ? null : miner.name))} />
            </div>
          ))}
        </div>
      </CoachMark>
      </CoachMark>
      {showDetails && <div className="next-block-summary">{t('Live round #{index}: the first hash not above the target wins. It starts with at least {target} · every try is a new nonce', { index, target: <span className="next-block-tgt">{target}</span> })}</div>}
      {showDetails && <RoundFoot race={race} wall={wall} setWall={setWall} />}
      {showDetails && wall && <Suspense fallback={null}><StreamWall miners={miners} perMiner={race?.perMiner} difficulty={difficulty} onShare={onShare} onOpenDetails={onOpenMiner} /></Suspense>}
      {payment && race?.over && <PaymentNote payment={payment} />}
    </div>
  );
}

// A long chain can need many blocks: the card names the last two and the next ones.
const REPAIR_BEHIND = 2, REPAIR_AHEAD = 6;

function RepairBody({ repair, difficulty, target, button, goOn, onRemine, coach }) {
  const shortcut = useMiningShortcut();
  const order = repair?.order ?? [];
  const next = repair?.next ?? order[0];
  const done = Math.max(0, order.indexOf(next));
  const from = Math.max(0, done - REPAIR_BEHIND), to = done + REPAIR_AHEAD + 1;
  const cut = to < order.length;
  const rest = order.slice(done + 1, to);
  const then = rest.length ? t(' Then {blocks}.', { blocks: rest.map(i => `#${i}`).join(t(', then ')) + (cut ? ' …' : '') }) : '';
  return (
    <div className="next-block-body" data-round="repair">
      <div className="next-block-repair-head"><span><b>{t('Chain invalid')}</b> · {repair?.undoOnly ? t('undo the edit') : t('re-mine in order')} {repair?.explain && <button type="button" className="card-kit-link" onClick={repair.explain}>{t('Why?')}</button>}</span>
        {order.length > 0 && !repair.undoOnly && (
          <span className="next-block-order" role="group" aria-label={t('Re-mine order, {done} of {total} done', { done, total: order.length })} {...hint('next.repair-order')}>
            {order.slice(from, to).map((blockIndex, at) => [blockIndex, from + at]).map(([blockIndex, i]) => (
              <span key={blockIndex} className="next-block-order-item">
                {i > from && <span className="next-block-order-ar" aria-hidden="true">→</span>}
                <span className={`next-block-ob${blockIndex === next ? ' is-next' : ''}${i < done ? ' is-done' : ''}`}>
                  <i>{i < done ? <CheckIcon /> : i + 1}</i>#{blockIndex}
                </span>
              </span>
            ))}
            {cut && <span className="next-block-order-ar" aria-hidden="true">…</span>}
            <span className="card-kit-t3">{t('{done} of {total}', { done, total: order.length })}</span>
          </span>
        )}
      </div>
      {repair?.undoOnly
        // A broken transaction rule survives every re-mine; only undoing the edit repairs it.
        ? <div className="next-block-repair-row">
          <button ref={button} type="button" className="btn-primary" {...hint('next.undo-edit')} onClick={() => goOn(() => repair.onUndo?.(next))}><UndoIcon />{t('Undo edit in block #{next}', { next })}</button>
          <small>{issueText(repair.reason ?? 'signature', repair.stuck ?? next)} {t('Re-mining leaves transactions unchanged, so it cannot fix this.')}</small>
          {repair.signatureTest != null && <CoachMark target="workbench.signature-test" coach={coach}>
            <button type="button" className="card-kit-btn is-ghost" {...hint('next.signature-test')} onClick={() => onRemine?.(repair.signatureTest)}>{t('Test proof of work anyway')}</button>
          </CoachMark>}
        </div>
        : <CoachMark target="workbench.remine" coach={coach} className="next-block-coach-block">
          <div className="next-block-repair-row">
            <button ref={button} type="button" className="btn-primary" aria-keyshortcuts={shortcut ? 'M' : undefined} {...hint('next.remine', next, target, shortcut)} onClick={() => goOn(() => onRemine?.(next))}><BoltIcon />{t('Re-mine block #{next}', { next })}</button>
            <small>{t('Finds a new nonce so the hash of #{next} starts with {target} again.', { next, target })}{then}</small>
          </div>
        </CoachMark>}
      {!repair?.undoOnly && <div className="next-block-foot is-note">
        <span>{t('Each re-mine is a full race at difficulty {difficulty}.', { difficulty })}</span>
      </div>}
    </div>
  );
}
