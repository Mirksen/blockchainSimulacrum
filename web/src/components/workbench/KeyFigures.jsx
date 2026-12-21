import { useEffect, useRef, useState } from 'react';
import { workOf } from '../../lib/miningTarget';
import { locale, t } from '../../i18n.js';
import { formatSeconds } from './blockView';
import { CHECK_EVERY } from '../../lib/difficulty';
import { forecastOf, formatReward, whole } from './keyFigureText';
import { term } from '../../lib/hints';
import './KeyFigures.css';

// Key figures (web/DESIGN.md, "Key figures"): the rules the chain follows, with what
// they will do next. The pace is the average the next difficulty check measures, set
// against the band that keeps the difficulty; the reward names its next halving.
// Shared by the chain band header, the phone timeline and the sticky bar.

// Where the measured pace sits: a track from 0 to twice the target, the band that keeps
// the difficulty, a tick at the target and a marker for the average (amber outside the band).
export function PaceMeter({ figures, className = '' }) {
  const { pace, targetSeconds } = figures;
  const span = targetSeconds * 2;
  const at = value => `${Math.min(100, Math.max(0, (value / span) * 100))}%`;
  const outside = pace.seconds !== null && (pace.seconds < pace.low || pace.seconds > pace.high);
  return (
    <span className={`kf-meter ${className}`.trim()} aria-hidden="true">
      <span className="kf-meter-band" style={{ left: at(pace.low), width: `calc(${at(pace.high)} - ${at(pace.low)})` }} />
      <span className="kf-meter-tick" style={{ left: at(targetSeconds) }} />
      {pace.seconds !== null && <span className={`kf-meter-mark${outside ? ' is-out' : ''}`} style={{ left: at(pace.seconds) }} />}
    </span>
  );
}

function paceText(figures, short) {
  const { pace, targetSeconds, check } = figures;
  const target = whole(targetSeconds);
  if (pace.seconds === null) {
    if (short) return t('no pace yet · target {target}', { target });
    return check.at > CHECK_EVERY
      ? t('no block timed since #{since} · target {target}', { since: check.at - CHECK_EVERY, target })
      : t('no block timed yet · target {target}', { target });
  }
  return short
    ? <><b>{formatSeconds(pace.seconds)}</b> / {target}</>
    : t('last {blocks} avg {time} / target {target}',
      { blocks: pace.blocks, time: <b>{formatSeconds(pace.seconds)}</b>, target });
}

function checkText(figures, short) {
  const { difficulty, check, pace } = figures;
  const forecast = forecastOf(figures);
  const head = <>{short ? t('diff') : t('difficulty')} <b>{difficulty}</b></>;
  const at = check.at;
  if (pace.seconds === null) return short
    ? t('{head} · check at #{at}', { head, at })
    : t('{head} · check after #{at}', { head, at });
  if (forecast === 'stays') return short
    ? t('{head} stays at #{at}', { head, at })
    : t('{head} → stays after #{at}', { head, at });
  const next = <b className={`kf-${forecast}`}>{check.next}</b>;
  return short ? t('{head} → {next} at #{at}', { head, next, at })
    : t('{head} → {next} after #{at}', { head, next, at });
}

function rewardText(figures, short) {
  const { reward, halving } = figures;
  if (short) return halving.in === 1 ? t('½ next block') : t('½ in {n}', { n: halving.in });
  const when = halving.in === 1 ? t('next block') : t('in {n} blocks', { n: halving.in });
  return t('reward {reward} → {next} {when}',
    { reward: <b>{formatReward(reward)}</b>, next: formatReward(halving.reward), when });
}

function checkForecast(figures) {
  const { pace, check, difficulty } = figures;
  const at = check.at;
  if (pace.seconds === null) return t('The next check is after #{at}.', { at });
  const time = formatSeconds(pace.seconds);
  const forecast = forecastOf(figures);
  if (forecast === 'stays') return t('At {time} per block the check after #{at} keeps difficulty {difficulty}.', { time, at, difficulty });
  return forecast === 'up'
    ? t('At {time} per block the check after #{at} raises it to {next}.', { time, at, next: check.next })
    : t('At {time} per block the check after #{at} lowers it to {next}.', { time, at, next: check.next });
}

export function KeyFigures({ keyFigures, className = '', short = false, label = t('Key figures') }) {
  if (!keyFigures?.pace) return null;
  const { pace, targetSeconds, halving, halvingInterval } = keyFigures;
  const { mining } = keyFigures;
  if (mining) return <span className={`kf ${className}`.trim()} aria-label={label}>
    <span>{mining.challenge ? t('Challenge · {n} zeros', { n: mining.difficulty }) : <>{t('target')} <b>{whole(targetSeconds)}</b></>}</span>
    {mining.average != null && <span>{t('Average block time: {time}', { time: formatSeconds(mining.average) })}</span>}
    {!short && <span>{t('Average attempts per block: {count}', { count: Math.round(workOf(mining.bits)).toLocaleString(locale()) })}</span>}
    {!mining.challenge && <span>{t('Adjustment after #{n}', { n: mining.check.at })}</span>}
    <span>{rewardText(keyFigures, short)}</span>
  </span>;
  const paceHint = { blocks: pace.blocks, seconds: formatSeconds(pace.seconds), target: whole(targetSeconds), low: whole(pace.low), high: whole(pace.high) };
  const checkHint = { low: whole(pace.low), high: whole(pace.high), forecast: checkForecast(keyFigures) };
  const rewardHint = { every: halvingInterval, at: halving.at, reward: formatReward(halving.reward) };
  const parts = [
    <span key="pace" className="kf-pace" {...term('chain.block-time', paceHint)}><PaceMeter figures={keyFigures} />{paceText(keyFigures, short)}</span>,
    <span key="check" {...term('chain.check', checkHint)}>{checkText(keyFigures, short)}</span>,
    <span key="reward" {...term('chain.reward', rewardHint)}>{rewardText(keyFigures, short)}</span>
  ];
  return (
    <span className={`kf ${className}`.trim()} aria-label={label}>
      {parts.flatMap((part, i) => (i === 0 ? [part] : [<span key={`s${i}`} className="kf-sep" aria-hidden="true">·</span>, part]))}
    </span>
  );
}

/* ---------- what changed: 30 seconds per note, paused while reading ---------- */

function ChainEventNote({ note, onDismiss }) {
  const remaining = useRef(30_000);
  const dismiss = useRef(onDismiss);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  useEffect(() => { dismiss.current = onDismiss; }, [onDismiss]);
  const paused = hovered || focused;
  useEffect(() => {
    if (paused) return undefined;
    const started = Date.now();
    const timer = setTimeout(() => dismiss.current?.(note.key), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (Date.now() - started));
    };
  }, [paused, note.key]);

  return (
    <div className={`kf-note is-${note.kind}${note.motion ? ' is-live' : ''}`} role="status"
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
      <span className="kf-note-icon" aria-hidden="true">
        {note.kind === 'halving' ? <span className="kf-coin"><i /><i /></span> : <span className="kf-arrow">{note.icon}</span>}
        <span className="kf-sparks">{Array.from({ length: 4 }, (_, i) => <i key={i} />)}</span>
      </span>
      <span className="kf-note-body">
        {note.change?.kind === 'difficulty' && <span className="kf-zero-change" aria-hidden="true">
          <span>{'0'.repeat(Math.min(note.change.from, note.change.to))}</span>
          <b className={note.kind === 'down' ? 'is-removed' : ''}>0</b>
        </span>}
        <b>{note.title}</b>{note.lead}
        <span className="kf-note-text">{note.text}</span>
      </span>
      {onDismiss && <button type="button" className="kf-note-ok" onClick={() => onDismiss(note.key)}>{t('Got it')}</button>}
    </div>
  );
}

export function ChainEventNotes({ notes = [], onDismiss }) {
  if (!notes.length) return null;
  return (
    <div className="kf-notes">
      {notes.map(note => <ChainEventNote key={note.key} note={note} onDismiss={onDismiss} />)}
    </div>
  );
}

/* ---------- sticky bar: the key figures stay in view while the page scrolls ---------- */

// A slim bar at the top of the main column, shown once the chain's own key figures
// have scrolled out of view. `sentinel` marks the top of the chain.
export function KeyFigureBar({ keyFigures, height }) {
  const sentinel = useRef(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver !== 'function') return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      setShown(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    }, { threshold: 0 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <div ref={sentinel} className="kf-sentinel" aria-hidden="true" />
      <div className="kf-bar-anchor">
        <div className={`kf-bar${shown ? ' is-shown' : ''}`} aria-hidden={!shown} inert={!shown || undefined}>
          <span className="kf-bar-title">{t('Chain')} <b>#{height}</b></span>
          <KeyFigures keyFigures={keyFigures} className="kf-bar-figs" label={t('Key figures, kept in view')} />
          <KeyFigures keyFigures={keyFigures} className="kf-bar-figs is-short" short label={t('Key figures, kept in view')} />
        </div>
      </div>
    </>
  );
}
