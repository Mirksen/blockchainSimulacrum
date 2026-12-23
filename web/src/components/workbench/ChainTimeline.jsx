import { useId, useRef, useState } from 'react';
import { BlockModel } from './BlockModel';
import { locale, t } from '../../i18n.js';
import { term } from '../../lib/hints';
import { CoachMark } from './CoachMark';
import {
  Age, BlockFacts, CandidateStart, ChevronIcon, CopyButton, DownIcon, HashText, HealthLine, MinerMark, ShortHash
} from './blockParts';
import { CandidateCell, HealthCell } from './ChainChecks';
import { KeyFigures } from './KeyFigures';
import { editText, repairText, triesText, zeroText } from './keyFigureText';
import {
  brokenBefore, candidateCopy, formatInterval, healthSummary, linkInto, pendingLink, shortHash, stateOf, statusLabel
} from './blockView';
import { blockSlots, useBlockWindow, useFocusedBlock } from './useBlockWindow';
import './ChainTimeline.css';

// Chain as a vertical list below 1024 px, the alternative to the compact band's row
// (web/DESIGN.md, "Screen sizes"): newest on top, the candidate row first, a tap opens
// the full hash with Copy and "Open in Chain lab". Same props as ChainBand plus
// onOpenChainLab(index); `viewSwitch` goes into the heading line.

function rowLabel(view, { newest, selected, link, repairPosition }) {
  const parts = [view.isGenesis ? t('Block 0, Genesis') : t('Block {n}', { n: view.index })];
  if (newest) parts.push(t('newest'));
  if (selected) parts.push(t('selected'));
  if (view.status !== 'valid') {
    const status = statusLabel(view.status);
    parts.push(locale() === 'de' ? status : status.toLowerCase());
  }
  if (repairPosition) parts.push(repairText(repairPosition));
  if (!view.isGenesis) parts.push(view.minerName);
  parts.push(t('{n} tx', { n: view.txCount }));
  const time = formatInterval(view.seconds);
  if (time) parts.push(time);
  parts.push(t('hash {hash}', { hash: shortHash(view.status === 'hash-mismatch' ? view.computedHash : view.storedHash) }));
  if (link) parts.push(t('link to block {n} {state}', { n: view.index - 1, state: link.word }));
  return parts.join(', ');
}

function FullHashLines({ hash, miss = 0 }) {
  return (
    <span className="chain-timeline-full">
      <span><HashText hash={hash.slice(0, 32)} miss={Math.min(miss, 32)} missClass="chain-band-bad" /></span>
      <span>{hash.slice(32)}</span>
    </span>
  );
}

function Details({ view, views, id, onOpenChainLab }) {
  const mismatch = view.status === 'hash-mismatch';
  // The status by its one name, in bold, then what that means for this block.
  const status = <b className={view.status === 'built-on-broken' ? 'is-dep' : 'chain-band-bad'}>{statusLabel(view.status)}</b>;
  let foot;
  if (view.isGenesis) foot = view.anchor
    ? t('Built on Bitcoin block #{height}', { height: view.anchor.height })
    : t('First block, no parent');
  else if (mismatch) foot = <><b className="chain-band-bad">{zeroText(view)}</b> · {t('stored hash no longer matches')}</>;
  else if (view.status === 'built-on-broken') foot = <>{status} · {t('sits on #{n}', { n: brokenBefore(views, view.index) })}</>;
  else if (view.status === 'signature-invalid' || view.status === 'transaction-invalid') foot = <>{status} · {t('hash and link intact')}</>;
  else if (view.status === 'link-broken') foot = <>{status} · {t('prev is not the hash of #{n}', { n: view.index - 1 })}</>;
  return (
    <div className="chain-timeline-det" id={id}>
      <div className="chain-timeline-det-head">
        {t('Hash')}
        <CopyButton text={mismatch ? view.computedHash : view.storedHash} label={t('Copy full hash of block {n}', { n: view.index })} />
      </div>
      {mismatch ? (
        <>
          <div className="chain-timeline-det-row"><span>{t('Now')}</span><FullHashLines hash={view.computedHash} miss={view.difficulty} /></div>
          <div className="chain-timeline-det-row"><span>{t('As mined')}</span><s><FullHashLines hash={view.storedHash} /></s></div>
        </>
      ) : (
        <FullHashLines hash={view.storedHash} />
      )}
      <BlockFacts view={view} />
      {view.edited && (
        <div className="chain-timeline-det-edit">{editText(view.edits)}</div>
      )}
      <div className="chain-timeline-det-foot">
        {foot && <span className="chain-timeline-det-check">{foot}</span>}
        {onOpenChainLab && (
          <button type="button" className="chain-timeline-lab" onClick={() => onOpenChainLab(view.index)}>{t('Open in Chain lab')}</button>
        )}
      </div>
    </div>
  );
}

function Row({ view, views, newest, selected, pinned, open, onTap, repairPosition, onOpenChainLab, foundHash, details }) {
  const detId = useId();
  const state = stateOf(view);
  const link = view.isGenesis ? null : linkInto(view, views[view.index - 1]);
  const mismatch = view.status === 'hash-mismatch';
  const found = !view.isGenesis && view.storedHash === foundHash;
  const marker = repairPosition
    ? <span className={`chain-timeline-order${repairPosition === 1 ? ' is-next' : ''}`} aria-hidden="true">{repairPosition}</span> : null;
  const classes = ['chain-timeline-row', found && 'is-found', selected && 'is-selected', state !== 'ok' && `is-${state}`,
    link && link.state !== 'ok' && `is-link-${link.state}`].filter(Boolean).join(' ');
  return (
    <li className={classes} data-index={view.index}>
      <span className="chain-timeline-mark" aria-hidden="true"><BlockModel hash={view.storedHash} showPlay={found} /></span>
      {link && <span className={`chain-timeline-link is-${link.state}`} title={`${link.title} · ${link.text}`} aria-hidden="true" />}
      <button type="button" className="chain-timeline-sum" aria-expanded={open} aria-controls={open ? detId : undefined}
        aria-pressed={selected && pinned} aria-label={rowLabel(view, { newest, selected, link, repairPosition })} onClick={() => onTap(view.index)}>
        <span className="chain-timeline-n">#{view.index}</span>
        {state === 'ok' ? (
          <>
            <span className="chain-timeline-who">
              <MinerMark view={view} />
              <span className="chain-timeline-name">{view.minerName}</span>
              {marker}
            </span>
            <span className="chain-timeline-tx">{t('{n} tx', { n: view.txCount })}</span>
            {details ? <Age time={view.time} className="chain-timeline-age" />
              : <span className="chain-timeline-t">{view.isGenesis ? t('start') : formatInterval(view.seconds)}</span>}
          </>
        ) : (
          <span className={`chain-timeline-status is-${state}`}>{marker}<span className="chain-timeline-status-text">{statusLabel(view.status)}</span></span>
        )}
        <span className={`chain-timeline-h${mismatch ? ' is-bad' : ''}`}>
          <ShortHash hash={mismatch ? view.computedHash : view.storedHash} miss={mismatch ? Math.min(view.difficulty, 6) : 0} zeroClass="chain-band-zero" missClass="chain-band-bad" />
        </span>
        {!view.isGenesis && (!details || details.open) && (
          <span className={details ? 'chain-timeline-extra' : 'chain-timeline-prev'}>
            {t('prev')} <span className="chain-band-mono">{shortHash(view.prevHash)}</span> · #{view.index - 1}
            {details && view.seconds != null && <> · {t('took {time}', { time: formatInterval(view.seconds) })}</>}
          </span>
        )}
        <ChevronIcon className="chain-timeline-chev" />
      </button>
      {open && <Details view={view} views={views} id={detId} onOpenChainLab={onOpenChainLab} />}
    </li>
  );
}

// The list and its checks keep at least the height of all their blocks (minHeight), so Safari
// does not cut the scroll position while rows and spacers change places. ROW is
// --chain-timeline-row-h, until the rows are measured; CHECK_GAP the space between rows of checks.
const ROW = 32;
const CHECK_GAP = 6;

// The rows in view, counted from the newest block, which is always in the list. An open row is
// taller; the rows kept ready on either side cover that.
function rowsInView(list) {
  const [first, second] = list.querySelectorAll('.chain-timeline-row[data-index]');
  const size = (second ?? first)?.querySelector('.chain-timeline-sum').getBoundingClientRect().height;
  if (!size) return null;
  const { top } = first.getBoundingClientRect();
  return [-top / size, (innerHeight - top) / size, size];
}
// The checks in view: a grid of two or three columns that starts with the candidate.
function checksInView(strip) {
  const { height } = strip.firstElementChild.getBoundingClientRect();
  const style = getComputedStyle(strip);
  if (!height) return null;
  const size = (height + parseFloat(style.rowGap)) / style.gridTemplateColumns.split(' ').length;
  const { top } = strip.getBoundingClientRect();
  return [-top / size, (innerHeight - top) / size, size];
}

function Checks({ id, views, candidate, twoLine }) {
  const ref = useRef(null);
  const { range, size } = useBlockWindow(ref, checksInView, { page: true });
  return (
    <div ref={ref} className="chain-timeline-strip" style={{ minHeight: (views.length + 1) * size - CHECK_GAP }} id={id} role="list" aria-label={t('Checks per block')}>
      {blockSlots(views.length + 1, { range }).map(slot => {
        if (typeof slot !== 'number') return <div key={`gap-${slot.at}`} className="chain-timeline-gap" style={{ height: slot.skip * size - CHECK_GAP }} aria-hidden="true" />;
        if (slot === 0) return <CandidateCell key="candidate" candidate={candidate} twoLine={twoLine} />;
        const view = views[views.length - slot];
        return <HealthCell key={view.index} view={view} views={views} twoLine={twoLine} />;
      })}
    </div>
  );
}

export function ChainTimeline({
  views = [], candidate = { index: 1, txCount: 0, state: 'idle' }, selectedIndex = null, pinned = true, onSelect, onOpenChainLab,
  keyFigures, foundHash = null, healthOpen = false, onToggleHealth, coach = null, repairOrder = [], viewSwitch = null, details = null
}) {
  const stripId = useId();
  const [openIndex, setOpenIndex] = useState(null);
  const listRef = useRef(null);
  const { range, size } = useBlockWindow(listRef, rowsInView, { page: true });
  const [focused, focusEvents] = useFocusedBlock();
  const count = views.length;
  const newestIndex = count - 1;
  const summary = healthSummary(views);
  const invalid = !summary.valid;
  const copy = candidateCopy(candidate, { short: true });
  const state = candidate.state ?? 'idle';
  const pending = count > 0 ? pendingLink(candidate.index, state) : null;
  const slots = blockSlots(count, { range, keep: [openIndex, selectedIndex, focused].filter(index => index !== null).map(index => newestIndex - index) });
  const blocks = count === 1 ? t('1 block') : t('{count} blocks', { count });

  const tap = index => {
    setOpenIndex(current => (current === index ? null : index));
    onSelect?.(index);
  };

  return (
    <section className={`chain-timeline${invalid ? ' is-invalid' : ''}`} aria-label={t('Chain, {blocks}, newest on top', { blocks })}>
      <div className="chain-timeline-head">
        <h2 {...term('chain.title')}>{t('Chain')}</h2>
        <span className="chain-timeline-sub">{blocks}</span>
        <span className="chain-timeline-aside">{t('tap a block for its hash')}</span>
        {viewSwitch}
      </div>
      {details?.panel}
      <CoachMark target="workbench.chain" coach={coach}>
        <ol ref={listRef} className="chain-timeline-list" style={{ minHeight: count * (size ?? ROW) }} {...focusEvents}>
          <li className="chain-timeline-row is-cand">
            <span className="chain-timeline-mark" aria-hidden="true"><BlockModel showPlay /></span>
            {pending && <span className="chain-timeline-link is-pending" title={`${pending.title} · ${pending.text}`} aria-hidden="true" />}
            <div className={`chain-timeline-cand is-${state}`} role="group" aria-label={copy.label} aria-busy={state === 'mining' || undefined}>
              <span className="chain-timeline-n">#{candidate.index}</span>
              {copy.tag && <span className="chain-timeline-tag">{copy.tag}</span>}
              <span className="chain-timeline-ctxt">{copy.tries ? <>{copy.what} · {triesText(candidate.attempts, <b>{copy.tries}</b>)}</> : copy.what}</span>
              <span className="chain-timeline-cend">
                {(state === 'mining' || copy.tag) && <span className="chain-timeline-ctime">{copy.time}</span>}
                <span className="chain-timeline-down">{copy.action ?? <>{copy.down}<DownIcon /></>}</span>
              </span>
              {state === 'mining' && <span className="chain-timeline-mine-line" aria-hidden="true" />}
            </div>
            <CandidateStart candidate={candidate} />
          </li>
          {slots.map(slot => {
            if (typeof slot !== 'number') return <li key={`gap-${slot.at}`} className="chain-timeline-gap" style={{ height: slot.skip * (size ?? ROW) }} aria-hidden="true" />;
            const view = views[newestIndex - slot];
            const position = repairOrder.indexOf(view.index) + 1;
            return (
              <Row key={view.index} view={view} views={views} details={details} newest={view.index === newestIndex} selected={selectedIndex === view.index} pinned={pinned}
                foundHash={foundHash} open={openIndex === view.index} onTap={tap} repairPosition={position || null} onOpenChainLab={onOpenChainLab} />
            );
          })}
        </ol>
      </CoachMark>
      <div className={`chain-timeline-health chain-band-health${healthOpen ? ' is-open' : ''}${invalid ? ' is-invalid' : ''}`}>
        <HealthLine summary={summary} healthOpen={healthOpen} onToggleHealth={onToggleHealth} stripId={stripId} compact />
        {healthOpen && <Checks id={stripId} views={views} candidate={candidate} twoLine={invalid} />}
      </div>
      {!details && <p className="chain-timeline-figs"><KeyFigures keyFigures={keyFigures} short /></p>}
    </section>
  );
}

export default ChainTimeline;
