import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { locale, t } from '../../i18n.js';
import { formatAge, formatAmount, shortHash, zerosOf } from './blockView';
import { colorFor } from './minerDetailsModel';
import { hint } from '../../lib/hints';

// One clock for the row and list. Subscribe to the formatted value so older
// blocks do not re-render every second.
const clock = {
  now: Math.floor(Date.now() / 1000), listeners: new Set(), timer: null,
  subscribe(listener) {
    clock.listeners.add(listener);
    if (!clock.timer) {
      clock.now = Math.floor(Date.now() / 1000);
      clock.timer = setInterval(() => {
        clock.now = Math.floor(Date.now() / 1000);
        clock.listeners.forEach(notify => notify());
      }, 1000);
    }
    return () => {
      clock.listeners.delete(listener);
      if (!clock.listeners.size) { clearInterval(clock.timer); clock.timer = null; }
    };
  }
};
export function Age({ time, className = 'chain-band-age' }) {
  const read = () => formatAge(time, clock.now);
  const text = useSyncExternalStore(clock.subscribe, read, read);
  return text ? <span className={className}>{t('{age} ago', { age: text })}</span> : null;
}

// The parts a block is drawn with in the chain band, the chain list and the cards:
// icons, hashes, Copy, the avatar and the health checks. Components only; the texts and
// figures behind them come from blockView.js.

/* ---------- icons (inline SVG, no emoji) ---------- */
export function CheckIcon({ size = 10 }) {
  return <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.3l2.3 2.3 4.7-5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
function CopyIcon() {
  return <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.2" /><path d="M8.5 2.5V2a1 1 0 0 0-1-1H2a1 1 0 0 0-1 1v5.5a1 1 0 0 0 1 1h.5" fill="none" stroke="currentColor" strokeWidth="1.2" /></svg>;
}
export function ChevronIcon({ className }) {
  return <svg className={className} width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
// A separate hit area keeps the forecast hints outside the button. Native click
// also lets a horizontal swipe or a cancelled press leave the race untouched.
export function CandidateStart({ candidate }) {
  if (!candidate.start) return null;
  const demo = candidate.state === 'fresh';
  return <button type="button" className="candidate-start"
    aria-label={t('{p0} · block #{p1}', { p0: demo ? t('Start demo') : t('Press to mine'), p1: candidate.index })}
    {...hint(demo ? 'next.start-demo' : 'next.mine', false)}
    onClick={event => candidate.start(event.currentTarget)} />;
}

export function DownIcon() {
  return <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2v8M2.5 6.5L6 10l3.5-3.5" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

/* ---------- Copy ---------- */

// The two looks of Copy: on the band and the list (an icon, the click stays with the
// button), and in a card (text only, with the card's hint).
const COPY_LOOKS = {
  band: { className: 'chain-band-copy', icon: true, isolated: true },
  card: { className: 'card-kit-copy', icon: false, isolated: false }
};

// Copy with a guarded clipboard: no clipboard, no error, no "Copied".
// `label` names the button, `copiedLabel` names it while it confirms.
export function CopyButton(props) {
  // A changed text starts a new lifetime, including when an earlier text returns.
  return <CopyValueButton key={props.text} {...props} />;
}

function CopyValueButton({ text, label = t('Copy full hash'), copiedLabel = t('Copied'), look = 'band', className = '', hintKey = null }) {
  const [copied, setCopied] = useState(null);
  const latestRequest = useRef(null);
  const style = COPY_LOOKS[look] ?? COPY_LOOKS.band;
  useEffect(() => () => { latestRequest.current = null; }, []);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(null), 1200);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async event => {
    if (style.isolated) event.stopPropagation();
    const request = {};
    latestRequest.current = request;
    setCopied(null);
    try {
      const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
      if (!clipboard || typeof clipboard.writeText !== 'function') return;
      await clipboard.writeText(text);
      if (latestRequest.current === request) setCopied(request);
    } catch {
      // Clipboard refused (permissions, insecure context): the label stays "Copy".
    }
  };
  return (
    <button type="button" className={`${style.className} ${className}`.trim()} onClick={copy} aria-label={copied ? copiedLabel : label}
      {...(hintKey ? hint(hintKey) : null)}>
      {style.icon && <CopyIcon />}{copied ? t('Copied') : t('Copy')}
    </button>
  );
}

/* ---------- hashes ---------- */

// A hash with its leading zeros highlighted, or with the first `miss`
// characters marked as missing the target.
export function HashText({ hash, miss = 0, zeroClass = 'chain-band-zero', missClass = 'chain-band-miss' }) {
  if (miss > 0) return <><b className={missClass}>{hash.slice(0, miss)}</b>{hash.slice(miss)}</>;
  const zeros = zerosOf(hash);
  return <><b className={zeroClass}>{hash.slice(0, zeros)}</b>{hash.slice(zeros)}</>;
}

export function BlockFacts({ view }) {
  return (
    <dl className="chain-block-facts">
      <dt>{t('Nonce')}</dt><dd>{view.nonce?.toLocaleString(locale()) ?? '—'}</dd>
      <dt>{t('Volume incl. coinbase')}</dt><dd>{formatAmount(view.volume)}</dd>
      <dt>{t('Total fees')}</dt><dd>{view.fees == null ? '—' : formatAmount(view.fees)}</dd>
    </dl>
  );
}

// Short hash (6 + 4) with highlighted leading zeros.
export function ShortHash({ hash, miss = 0, zeroClass, missClass }) {
  return <HashText hash={shortHash(hash)} miss={miss} zeroClass={zeroClass} missClass={missClass} />;
}

/* ---------- who ---------- */

// The round initial of a wallet or miner in its color (one rule: colorFor). Without a
// color it is drawn plain, or in `fallback` when it must always have one (miners).
export const ReplayIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 10a9 9 0 1 0-1.6 7M21 4v6h-6" /></svg>
);

export function Avatar({ name, color, colorKey, className = 'card-kit-av', fallback = null }) {
  const shown = colorFor({ color, colorKey, name }) ?? fallback;
  const style = shown ? { '--av-color': shown } : undefined;
  return <span className={`${className}${style ? '' : ' is-plain'}`} style={style} aria-hidden="true">{String(name).charAt(0).toUpperCase()}</span>;
}

// The miner initial on a band tile or list row, colored by the view's miner key.
export function MinerMark({ view }) {
  return <span className={`chain-band-av is-${view.minerKey}`} aria-hidden="true">{view.isGenesis ? 'G' : view.minerName.charAt(0).toUpperCase()}</span>;
}

/* ---------- health ---------- */

// "#2 changed after mining" with the block numbers in bold.
function BoldBlocks({ text }) {
  return text.split(/(#\d+)/).map((part, i) => (/^#\d+$/.test(part) ? <b key={i}>{part}</b> : part));
}

// Stands in the chain band for the blocks out of view (useBlockWindow.js); Genesis has no link.
export const BandGap = ({ slot }) => <div className={`chain-band-gap${slot.at === 0 ? ' is-first' : ''}`} style={{ '--skip': slot.skip }} aria-hidden="true" />;

// The one standing chain status: a pill. A click opens the checks behind it.
export function HealthLine({ summary, healthOpen, onToggleHealth, stripId, compact = false }) {
  const { valid, minedCount, hashOk, linkOk, hashPhrase, shortHashPhrase, issues } = summary;
  const label = valid ? t('Chain valid') : t('Chain invalid');
  const count = n => compact ? `${n}/${minedCount}` : t('{n} of {total}', { n, total: minedCount });
  const pill = <><i aria-hidden="true" /><b>{label}</b></>;
  return (
    <span className="chain-band-health-line">
      <span role="status" className="chain-band-health-status">
        {onToggleHealth ? (
          <button type="button" className="chain-band-health-sum" aria-expanded={Boolean(healthOpen)} aria-controls={stripId}
            {...hint('chain.health', valid, healthOpen)} onClick={onToggleHealth}>{pill}</button>
        ) : <span className="chain-band-health-sum" {...hint('chain.health', valid, true)}>{pill}</span>}
      </span>
      {healthOpen && (
        <span className="chain-band-health-text">
          {minedCount === 0 ? (
            <span>{t('Genesis only · no links yet')}</span>
          ) : (
            <>
              <span><b>{count(hashOk)}</b> {compact ? shortHashPhrase : hashPhrase}</span>
              <span className="chain-band-sep" aria-hidden="true">·</span>
              {valid || compact ? (
                <span><b>{count(linkOk)}</b> {compact ? t('links') : t('links intact')}</span>
              ) : (
                <span className="chain-band-health-issues"><BoldBlocks text={issues.join('; ')} /></span>
              )}
            </>
          )}
        </span>
      )}
    </span>
  );
}

export function PencilIcon() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20l1-5L16.5 3.5a2.1 2.1 0 0 1 3 0l1 1a2.1 2.1 0 0 1 0 3L9 19l-5 1ZM14 6l4 4" /></svg>;
}
