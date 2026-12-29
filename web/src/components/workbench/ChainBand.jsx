import { lazy, Suspense, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { BlockModel } from './BlockModel';
import { locale, t } from '../../i18n.js';
import { CoachMark } from './CoachMark';
import { KeyFigures } from './KeyFigures';
import { editText, epochMark, repairText, triesText, upcomingOf, zeroText } from './keyFigureText';
import {
  brokenBefore, candidateCopy, formatInterval, healthSummary, linkInto, pendingLink,
  shortHash, stateOf, statusLabel
} from './blockView';
import { Age, BandGap, BlockFacts, CandidateStart, CopyButton, DownIcon, HashText, HealthLine, MinerMark } from './blockParts';
import { hint, term } from '../../lib/hints';
import { focusVisible } from '../../lib/focusVisible';
import { onResize } from '../../lib/onResize';
import { scrollBehavior } from './motion';
import { blockSlots, useBlockWindow, useFocusedBlock } from './useBlockWindow';
import './ChainBand.css';

const loadChecks = () => import('./ChainChecks');
const BandChecks = lazy(loadChecks);
const PulseLink = lazy(() => loadChecks().then(module => ({ default: module.PulseLink })));

// Chain band (web/DESIGN.md, "Chain band"): #0 … newest left to right, then the
// open candidate, in one row that scrolls sideways with the touchpad; hairline links,
// full-hash tooltip with Copy, key figures, and the "Chain valid" pill that opens the
// checks. Presentational: data and callbacks in props. `compact` (below 1024 px) draws
// small tiles without tooltips for phones and tablets.

function TileHash({ hash, miss = 0, short }) {
  return (
    <span className="chain-band-tile-hash">
      {/* eslint-disable-next-line pow/one-home -- the wide tile shows the start and the end of the hash on two lines */}
      <HashText hash={short ? shortHash(hash, 10) : hash.slice(0, 18) + '…'}
        miss={short ? Math.min(miss, 10) : miss} zeroClass="chain-band-lz" missClass="chain-band-lz" />
      {!short && <><br />{hash.slice(-19)}</>}
    </span>
  );
}

/* ---------- rule changes on the chain: difficulty and halving marks ---------- */

function EpochMarks({ events }) {
  if (!events?.length) return null;
  return events.map(event => {
    const mark = epochMark(event);
    return <span key={event.kind} className={`chain-band-epoch is-${mark.kind}`} {...term('chain.change', mark)}>{mark.text}</span>;
  });
}

// Each block's time against the target: a thin bar at its foot, 0 … twice the target,
// with a tick at the target; amber when the block alone falls outside the band.
function PaceBar({ seconds, pace }) {
  if (!pace || !Number.isFinite(seconds)) return null;
  const share = Math.min(1, Math.max(0, seconds / (pace.target * 2)));
  const outside = seconds < pace.low || seconds > pace.high;
  return (
    <span className={`chain-band-pace${outside ? ' is-out' : ''}`} aria-hidden="true">
      <i style={{ width: `${share * 100}%` }} />
    </span>
  );
}

/* ---------- tile ---------- */

function tileLabel(view, { newest, selected, repairPosition, events = undefined }) {
  const parts = [view.isGenesis ? t('Genesis block 0') : t('Block {n}', { n: view.index })];
  (events ?? []).forEach(event => parts.push(epochMark(event).title));
  if (newest) parts.push(t('newest'));
  if (selected) parts.push(t('selected'));
  if (view.status !== 'valid') {
    const status = statusLabel(view.status);
    parts.push(locale() === 'de' ? status : status.toLowerCase());
  }
  if (repairPosition) parts.push(repairText(repairPosition));
  if (view.status === 'hash-mismatch') {
    parts.push(t('hash now {hash}, {n} of {total} zeros; as mined {original}',
      { hash: shortHash(view.computedHash), n: Math.min(view.zerosNow, view.difficulty), total: view.difficulty, original: shortHash(view.storedHash) }));
  } else {
    parts.push(t('hash {hash}', { hash: shortHash(view.storedHash) }));
  }
  return parts.join(', ');
}

function TipMeta({ view, views }) {
  const next = views[view.index + 1];
  if (view.isGenesis) return view.anchor
    ? t('built on Bitcoin block #{height}', { height: view.anchor.height })
    : t('first block, no parent');
  switch (view.status) {
    case 'hash-mismatch':
      return <><b className="chain-band-bad">{zeroText(view)}</b> · {next
        ? t('#{n} still stores the hash as mined', { n: next.index })
        : t('the stored hash no longer matches')}</>;
    case 'signature-invalid':
      return <b className="chain-band-bad">{t('a signature no longer matches')}</b>;
    case 'transaction-invalid':
      return <b className="chain-band-bad">{t('a transaction breaks a rule')}</b>;
    case 'link-broken':
      return <b className="chain-band-bad">{t('prev is not the hash of #{n}', { n: view.index - 1 })}</b>;
    case 'built-on-broken':
      return t('built on #{n}, which is broken', { n: brokenBefore(views, view.index) });
    default:
      return null;
  }
}

function FullHash({ hash, miss = 0 }) {
  const first = hash.slice(0, 32);
  const second = hash.slice(32);
  return (
    <span className="chain-band-tip-full">
      <span><HashText hash={first} miss={Math.min(miss, first.length)} missClass="chain-band-bad" /></span>
      <span>{second}</span>
    </span>
  );
}

// Escape closes a tooltip until the pointer comes back or focus returns, wherever the focus is while
// the pointer rests here. A layout shift can slide the block under a resting pointer: that enters (2)
// but only a real move reopens (0).
function useTipDismissal(face = undefined) {
  const [dismissed, setDismissed] = useState(0);
  const [pointed, setPointed] = useState(false);
  useEffect(() => {
    if (!pointed) return;
    const close = event => { if (event.key === 'Escape') setDismissed(1); };
    // First of all: the tooltip under the focus keeps this key to itself.
    document.addEventListener('keydown', close, true);
    return () => document.removeEventListener('keydown', close, true);
  }, [pointed]);
  return /** @type {const} */ ([dismissed, {
    onPointerEnter: () => { setPointed(true); setDismissed(now => now && 2); },
    onPointerLeave: () => setPointed(false),
    onPointerMove: () => setDismissed(now => now === 2 ? 0 : now),
    onFocus: () => setDismissed(0),
    onKeyDown: event => { if (event.key === 'Escape') { event.stopPropagation(); face?.current?.focus(); setDismissed(1); } },
  }]);
}

function Tile({ model, view, views, newest, selected, pinned, repairPosition, shade, onSelect, tipEnd, events, pace, condensed }) {
  const tipId = useId();
  const face = useRef(null);
  const [dismissed, tipEvents] = useTipDismissal(face);
  const state = stateOf(view);
  const mismatch = view.status === 'hash-mismatch';
  const classes = ['chain-band-tile', newest && 'is-newest', selected && (pinned ? 'is-selected' : 'is-current'),
    state === 'broken' && 'is-broken', state === 'dependent' && 'is-dependent'].filter(Boolean).join(' ');
  const tag = view.isGenesis ? t('genesis') : state === 'broken' ? statusLabel(view.status) : null;
  const time = view.isGenesis || condensed ? null : formatInterval(view.seconds);
  const shownHash = mismatch ? view.computedHash : view.storedHash;
  const miss = mismatch ? view.difficulty : 0;
  return (
    <div className={`${classes}${dismissed ? ' is-tip-dismissed' : ''}`} data-h={shade} data-status={view.status}
      {...tipEvents}>
      {repairPosition ? (
        <span className={`chain-band-order${repairPosition === 1 ? ' is-next' : ''}`} aria-hidden="true">{repairPosition}</span>
      ) : null}
      <span className="chain-band-num" aria-hidden="true">#{view.index}{!condensed && <EpochMarks events={events} />}</span>
      <button ref={face} type="button" className="chain-band-tile-face" aria-pressed={selected && pinned} aria-describedby={tipId}
        aria-label={tileLabel(view, { newest, selected, repairPosition, events })} onClick={() => onSelect?.(view.index)}>
        {model}
        <span className="chain-band-tile-top">
          {tag && <span className={`chain-band-tag${state === 'broken' ? ' is-bad' : ''}`}>{tag}</span>}
          {state !== 'broken' && time && <span className="chain-band-time" title={pace
            ? t('How long this block took, with the short pause before it · target {target} s', { target: pace.target })
            : t('How long this block took')}>{t('took {time}', { time })}</span>}
        </span>
        <span className="chain-band-tile-by">
          <MinerMark view={view} />
          <span className="chain-band-who">{view.minerName}</span>
          <span className="chain-band-btx">{t('{n} tx', { n: view.txCount })}</span>
        </span>
        {condensed && state === 'ok' ? null : view.isGenesis ? (
          <span className="chain-band-tile-prev">{view.anchor
            ? <span title={view.anchor.hash}>{t('Bitcoin #')}{view.anchor.height}</span>
            : t('prev none · first block')}</span>
        ) : mismatch ? (
          <span className="chain-band-tile-was">{t('as mined')} <s>{shortHash(view.storedHash)}</s></span>
        ) : state === 'dependent' ? (
          <span className="chain-band-tile-status">{statusLabel(view.status)}</span>
        ) : view.status === 'link-broken' ? (
          <span className="chain-band-tile-was">{t('prev {hash} · not #{n}',
            { hash: <s>{shortHash(view.prevHash)}</s>, n: view.index - 1 })}</span>
        ) : (
          <span className="chain-band-tile-prev">{t('prev')} <span className="chain-band-mono">{shortHash(view.prevHash)}</span> · #{view.index - 1}</span>
        )}
        <span className="chain-band-tile-foot">
          <TileHash hash={shownHash} miss={miss} short={condensed && state === 'ok'} />
          {mismatch ? (
            <span className="chain-band-meets is-bad">{zeroText(view)}</span>
          ) : <Age time={view.time} />}
        </span>
      </button>
      {state !== 'broken' && <PaceBar seconds={view.isGenesis ? null : view.seconds} pace={pace} />}
      {/* No browser scrolls to a button that is only half beyond the edge. A click must not move the row under the pointer. */}
      <div className={`chain-band-tip${tipEnd ? ' is-end' : ''}`} role="group" aria-label={t('Full hash of block {n}', { n: view.index })} id={tipId}
        onFocus={event => { if (focusVisible(event.target)) event.target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }}>
        <div className="chain-band-tip-head">
          {t('Hash')}
          <CopyButton text={shownHash} label={t('Copy full hash of block {n}', { n: view.index })} />
        </div>
        {mismatch ? (
          <>
            <div className="chain-band-tip-row"><span>{t('Now')}</span><FullHash hash={view.computedHash} miss={miss} /></div>
            <div className="chain-band-tip-row"><span>{t('As mined')}</span><s className="chain-band-tip-was"><FullHash hash={view.storedHash} /></s></div>
          </>
        ) : (
          <FullHash hash={view.storedHash} />
        )}
        <BlockFacts view={view} />
        {(view.isGenesis || view.status !== 'valid') && (
          <div className="chain-band-tip-meta"><TipMeta view={view} views={views} /></div>
        )}
        {view.edited && (
          <div className="chain-band-tip-meta">{editText(view.edits)}</div>
        )}
      </div>
    </div>
  );
}

// Compact tile below 1024 px (web/DESIGN.md, "Screen sizes"): number, miner and short
// hash on a small block; a tap selects it like a full tile and the Block card below
// carries the details, so there is no tooltip.
function MiniTile({ model, view, newest, selected, numberRef, pinned, repairPosition, events, shade, onSelect, pace, condensed }) {
  const state = stateOf(view);
  const mismatch = view.status === 'hash-mismatch';
  const classes = ['chain-band-tile', 'is-mini', newest && 'is-newest', selected && (pinned ? 'is-selected' : 'is-current'),
    state === 'broken' && 'is-broken', state === 'dependent' && 'is-dependent'].filter(Boolean).join(' ');
  const time = view.isGenesis || condensed ? null : formatInterval(view.seconds);
  const shownHash = mismatch ? view.computedHash : view.storedHash;
  return (
    <div className={classes} data-h={shade} data-status={view.status}>
      {repairPosition ? (
        <span className={`chain-band-order${repairPosition === 1 ? ' is-next' : ''}`} aria-hidden="true">{repairPosition}</span>
      ) : null}
      <button type="button" className="chain-band-tile-face" aria-pressed={selected && pinned}
        aria-label={tileLabel(view, { newest, selected, repairPosition, events })} onClick={() => onSelect?.(view.index)}>
        {model}
        <span className="chain-band-tile-top">
          <b ref={numberRef} className="chain-band-mini-num">#{view.index}</b>
          {state === 'broken'
            ? <span className="chain-band-tag is-bad">{statusLabel(view.status)}</span>
            : view.isGenesis ? <span className="chain-band-time">{t('genesis')}</span> : time && <span className="chain-band-time">{t('took {time}', { time })}</span>}
        </span>
        <span className="chain-band-tile-by">
          <MinerMark view={view} />
          <span className="chain-band-who">{view.isGenesis ? t('Genesis') : view.minerName}</span>
        </span>
        <TileHash hash={shownHash} miss={mismatch ? view.difficulty : 0} short />
        {!condensed && !view.isGenesis && <span className="chain-band-tile-prev">{t('prev')} <span className="chain-band-mono">{shortHash(view.prevHash)}</span></span>}
        {state === 'ok' && <Age time={view.time} />}
      </button>
      {state !== 'broken' && <PaceBar seconds={view.isGenesis ? null : view.seconds} pace={pace} />}
    </div>
  );
}

function MiniCandidate({ candidate }) {
  const copy = candidateCopy(candidate);
  const state = candidate.state ?? 'idle';
  return (
    <div className={`chain-band-cand is-mini is-${state}`} role="group" aria-label={copy.label} aria-busy={state === 'mining' || undefined}>
      <BlockModel showPlay difficulty={candidate.difficulty} mining={state === 'mining'} tries={candidate.attempts} />
      <span className="chain-band-tile-top">
        <b className="chain-band-mini-num">#{candidate.index}</b>{copy.tag && <span className="chain-band-tag">{copy.tag}</span>}
      </span>
      <span className="chain-band-tile-by">{copy.tries ? <span><b>{copy.tries}</b> {t('tries')}</span> : <span>{copy.brief ?? copy.what.replace(' tx waiting', ' queued')}</span>}</span>
      <span className="chain-band-time">{copy.action ?? copy.time}</span>
      <CandidateStart candidate={candidate} />
    </div>
  );
}

// The compact row has no tooltips, so its links are read but are no tab stop.
function Link({ link, epoch = false, compact }) {
  const [dismissed, tipEvents] = useTipDismissal();
  return (
    <span className={`chain-band-link is-${link.state}${epoch ? ' is-epoch' : ''}${dismissed ? ' is-tip-dismissed' : ''}`} aria-label={link.label}
      role={compact ? 'img' : 'group'} tabIndex={compact ? undefined : 0} {...tipEvents}>
      <span className="chain-band-link-dot" aria-hidden="true" />
      {!compact && <span className="chain-band-ltip" role="tooltip"><b>{link.title}</b> · {link.text}</span>}
    </span>
  );
}

function Candidate({ candidate, upcoming = [], condensed }) {
  const copy = candidateCopy(candidate);
  const state = candidate.state ?? 'idle';
  const ahead = state === 'idle' || state === 'mining' ? upcoming : [];
  return (
    <div className={`chain-band-cand is-${state}`} role="group" aria-label={[copy.label, ...ahead.map(mark => mark.title)].join('; ')}
      aria-busy={state === 'mining' || undefined} {...hint('chain.candidate')}>
      <BlockModel showPlay difficulty={candidate.difficulty} mining={state === 'mining'} tries={candidate.attempts} />
      <span className="chain-band-num" aria-hidden="true">#{candidate.index}</span>
      {copy.tag && <span className="chain-band-tile-top">
        <span className="chain-band-tag">{copy.tag}</span><span className="chain-band-time">{copy.time}</span>
      </span>}
      <span className="chain-band-tile-by">
        {copy.tries ? <span>{copy.what} · {triesText(candidate.attempts, <b>{copy.tries}</b>)}</span> : copy.what}
      </span>
      {ahead.length > 0 && (
        <span className="chain-band-ahead" aria-hidden="true">
          {ahead.map(mark => <span key={mark.key} className={`chain-band-epoch is-${mark.kind}`} {...term('chain.change', mark)}>{mark.text}</span>)}
        </span>
      )}
      {!condensed && <span className="chain-band-tile-prev">
        {candidate.prevHash ? <>{t('prev')} <span className="chain-band-mono">{shortHash(candidate.prevHash)}</span> · #{candidate.index - 1}</>
          : t('on #{n}', { n: candidate.index - 1 })}
      </span>}
      <span className="chain-band-tile-foot">
        <span className="chain-band-down">{copy.action ?? <>{copy.down}<DownIcon /></>}</span>
      </span>
      <CandidateStart candidate={candidate} />
    </div>
  );
}

/* ---------- band ---------- */

// The blocks in view, from a tile in the row (all but Genesis are equally wide, with their link).
function tilesInView(scroller) {
  const item = scroller.querySelector('.chain-band-item[data-index]:not(.is-first)');
  const size = item?.getBoundingClientRect().width;
  if (!size) return null;
  const at = x => Number(item.dataset.index) + (x - item.offsetLeft) / size;
  return [at(scroller.scrollLeft), at(scroller.scrollLeft + scroller.clientWidth), size];
}

// How close to the right edge still counts as following the newest block.
const END_SLACK = 48;

export function ChainBand({
  checks = /** @type {import('./blockView').Checks} */ ({}), evidence, views = [],
  candidate = /** @type {import('./blockView').Candidate} */ ({ index: 1, txCount: 0, state: 'idle' }), selectedIndex = null, pinned = true, onSelect,
  keyFigures, events = {}, healthOpen = false, onToggleHealth, coach = null, repairOrder = [], compact = false,
  viewSwitch = null, foundHash = null, title = null, details = null, numberRef
}) {
  const condensed = details && !details.open;
  const stripId = useId();
  const scrollRef = useRef(null);
  const { range, follow } = useBlockWindow(scrollRef, tilesInView);
  const [focused, focusEvents] = useFocusedBlock();
  const pace = !condensed && keyFigures?.pace ? { low: keyFigures.pace.low, high: keyFigures.pace.high, target: keyFigures.targetSeconds } : null;
  // The row follows the newest block while it is scrolled to its end; scrolling left stops that.
  const atEnd = useRef(true);
  // True while the row scrolls itself to the newest end: its own scroll events say nothing
  // about the learner, until the learner takes over with wheel, touch, pointer or keys.
  const following = useRef(false);
  const count = views.length;
  const newestIndex = count - 1;
  const summary = healthSummary(views);
  const invalid = !summary.valid;
  const slots = blockSlots(count, { range, newestLast: true, keep: [selectedIndex, focused, checks.index].filter(index => index != null) });
  const cand = { ...candidate, prevHash: candidate.prevHash ?? views[newestIndex]?.storedHash };
  const checking = healthOpen && checks.index != null;

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - END_SLACK;
    if (end) following.current = false;
    if (end || !following.current) atEnd.current = end;
    follow();
  };
  const takeOver = () => { following.current = false; };
  const toEnd = smooth => {
    const el = scrollRef.current;
    if (!el || typeof el.scrollTo !== 'function') return;
    atEnd.current = true;
    following.current = true;
    el.scrollTo({ left: el.scrollWidth, behavior: scrollBehavior(smooth) });
  };
  const mounted = useRef(false);
  // A new block, or letting go of a held one, brings the newest end into view.
  useLayoutEffect(() => {
    if (!pinned && !checking && atEnd.current) toEnd(mounted.current);
    mounted.current = true;
  }, [count]); // eslint-disable-line react-hooks/exhaustive-deps -- `pinned` has its own effect below
  useLayoutEffect(() => { if (!pinned && !checking) toEnd(true); }, [pinned]); // eslint-disable-line react-hooks/exhaustive-deps -- closing a check must not move the row
  // A resize moves the row's end; a row that was following stays on the newest block.
  useEffect(() => {
    const el = scrollRef.current;
    if (pinned || checking || !el) return undefined;
    // A turn while styles load can report a zero-sized row in WebKit.
    let width = el.clientWidth;
    return onResize([el], () => {
      const next = el.clientWidth;
      if (!next || next === width) return; // opening checks changes only the height
      width = next;
      if (atEnd.current) toEnd(false);
    });
  }, [pinned, checking]);
  // A held or repaired block that sits outside the view scrolls in.
  useLayoutEffect(() => {
    if (checking || (!pinned && !repairOrder.length)) return;
    const el = scrollRef.current;
    const tile = el?.querySelector(`[data-index="${selectedIndex}"]`);
    if (!el || !tile || typeof el.scrollTo !== 'function') return;
    const left = tile.offsetLeft;
    const right = left + tile.offsetWidth;
    const behavior = scrollBehavior();
    if (left < el.scrollLeft) el.scrollTo({ left: left - END_SLACK, behavior });
    else if (right > el.scrollLeft + el.clientWidth) el.scrollTo({ left: right - el.clientWidth + END_SLACK, behavior });
  }, [selectedIndex, pinned, repairOrder.length, checking]);

  // Opening the checks widens the touch targets on phones. Preserve the
  // reader's location, or show the newest pair instead of half a candidate.
  const stride = useRef(null);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const size = tilesInView(el)?.[2];
    if (compact && !checking && size && stride.current && size !== stride.current) {
      following.current = false;
      if (atEnd.current) el.scrollLeft = el.scrollWidth - el.clientWidth - (healthOpen ? size : 0);
      else el.scrollLeft *= size / stride.current;
    }
    stride.current = size;
  }, [compact, healthOpen, checking]);

  const shadeOf = view => {
    if (view.isGenesis) return 0;
    const age = newestIndex - view.index;
    return Math.max(1, 4 - age);
  };

  return (
    <section className={`chain-band${healthOpen ? ' is-checking' : ''}${invalid ? ' is-invalid' : ''}${compact ? ' is-compact' : ''}${condensed ? ' is-condensed' : ''}`} aria-label={t('Chain')}>
      <div className="chain-band-inner">
        <div className={`chain-band-header chain-band-health${healthOpen ? ' is-open' : ''}${invalid ? ' is-invalid' : ''}`}>
          {title ?? <h2 {...term('chain.title')}>{t('Chain')}</h2>}
          <HealthLine summary={summary} checks={checks} healthOpen={healthOpen} onToggleHealth={onToggleHealth} stripId={stripId} />
          {!details && !(compact && healthOpen) && <KeyFigures keyFigures={keyFigures} className="chain-band-stats" short={compact} />}
          {viewSwitch}
        </div>
        {details?.panel}

        <CoachMark target="workbench.chain" coach={coach}>
          {/* eslint-disable-next-line jsx-a11y-x/no-static-element-interactions -- touching the band only stops it from following the newest block */}
          <div className="chain-band-scroll" ref={scrollRef} onScroll={onScroll}
            {...focusEvents} onWheel={takeOver} onTouchStart={takeOver} onPointerDown={takeOver} onKeyDown={takeOver}>
            <div className="chain-band-row" style={{ '--blocks': count }}>
              {slots.map(slot => {
                if (typeof slot !== 'number') return <BandGap key={`gap-${slot.at}`} slot={slot} />;
                const view = views[slot];
                const position = repairOrder.indexOf(view.index) + 1;
                const newest = view.index === newestIndex;
                const found = !view.isGenesis && view.storedHash === foundHash;
                const model = <BlockModel hash={view.storedHash} height={view.index} difficulty={view.difficulty}
                  halved={events[view.index]?.some(event => event.kind === 'halving')} winner={found ? view.minerName : null}
                  previousMiner={!newest && stateOf(view) === 'ok' ? view.minerName : null} />;
                const tile = { view, model, newest, events: events[view.index], selected: selectedIndex === view.index, pinned,
                  repairPosition: position || null, shade: shadeOf(view), onSelect, condensed, pace };
                return (
                  <div key={view.index} className={`chain-band-item${view.isGenesis ? ' is-first' : ''}${found ? ' is-found' : ''}`} data-index={view.index}
                    data-pair={checking && (view.index === checks.index || view.index === checks.index - 1) || undefined}>
                    {!view.isGenesis && (healthOpen ? <Suspense fallback={<span data-loading className="chain-band-link" />}>
                      <PulseLink view={view} previous={views[view.index - 1]} checks={checks} epoch={!condensed && Boolean(events[view.index]?.length)} />
                    </Suspense> : <Link compact={compact} link={linkInto(view, views[view.index - 1])} epoch={!condensed && Boolean(events[view.index]?.length)} />)}
                    {compact
                      ? <MiniTile {...tile} numberRef={tile.selected ? numberRef : null} />
                      : <Tile {...tile} views={views} tipEnd={view.index === newestIndex && count > 1} />}
                  </div>
                );
              })}
              <div className="chain-band-item is-cand">
                {count > 0 && <Link compact={compact} link={pendingLink(cand.index, cand.state)} epoch={!condensed && Boolean(events[cand.index]?.length)} />}
                {compact ? <MiniCandidate candidate={cand} /> : <Candidate candidate={cand} condensed={condensed} upcoming={details ? [] : upcomingOf(keyFigures, events[cand.index])} />}
                <span className="chain-band-depth" aria-hidden="true" />
              </div>
            </div>
            {/* The room of the strip: its row of 32 px, in the compact band 30 px, 8 px padding and 6 px gap (ChainChecks.css). */}
            {healthOpen && <Suspense fallback={<div data-loading style={{ height: compact ? 44 : 46 }} />}>
              <BandChecks id={stripId} views={views} slots={slots} candidate={cand} checks={checks} />
            </Suspense>}
          </div>
        </CoachMark>
        {evidence}
      </div>
    </section>
  );
}

export default ChainBand;
