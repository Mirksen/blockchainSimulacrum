import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { locale, t } from '../../i18n.js';
import { formatAge, formatAmount, linkInto, shortHash, statusLabel, targetZeros, zerosOf } from './blockView';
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

function cellFor(view, views, twoLine) {
  const zeros = targetZeros(view);
  const zeroOk = zeros ? <span className="chain-band-ok"><CheckIcon /><span className="chain-band-mono">{zeros}</span></span> : null;
  if (view.isGenesis) {
    const label = t('Block 0: genesis, no previous block');
    const genesis = t('genesis');
    return twoLine
      ? { cls: 'is-ok', label, st: t('#0 · valid'), dt: genesis }
      : { cls: 'is-ok', label, one: <><b>#0</b><span>{genesis}</span></> };
  }
  const prevLink = linkInto(view, views[view.index - 1]);
  const linkWord = prevLink.state === 'dependent' ? t('link unchanged') : t('link intact');
  // Keep German nouns capitalized in the inline status.
  const status = statusLabel(view.status);
  const inline = locale() === 'de' && view.status !== 'valid' ? status : status.toLowerCase();
  const named = t('Block {p0}: {p1}', { p0: view.index, p1: inline });
  const st = `#${view.index} · ${inline}`;
  const hashCheck = zeros ? t('starts with {zeros}', { zeros }) : t('checks out');
  const previous = view.index - 1;
  switch (view.status) {
    case 'hash-mismatch': {
      const hash = shortHash(view.computedHash);
      const count = Math.min(view.zerosNow, view.difficulty);
      const total = view.difficulty;
      return { cls: 'is-broken', label: t('{named}, hash now {hash}, {count} of {total} zeros', { named, hash, count, total }),
        st, dt: <><span className="chain-band-mono">{hash}</span> · {t('{count}/{total} zeros', { count, total })}</> };
    }
    case 'signature-invalid':
    case 'transaction-invalid':
      return { cls: 'is-broken', label: t('{named}; its hash and link are intact', { named }), st,
        dt: view.status === 'signature-invalid' ? t('a transaction signature fails') : t('a transaction breaks a rule') };
    case 'link-broken':
      return { cls: 'is-broken', label: t('{named}, it does not store the hash of block {previous}', { named, previous }),
        st, dt: t('prev is not the hash of #{previous}', { previous }) };
    case 'built-on-broken':
      return { cls: 'is-dependent', label: t('{named}; its own hash {hashCheck} and its {linkWord}', { named, hashCheck, linkWord }),
        st: status, dt: <>#{view.index} · {zeroOk}{zeroOk ? ' · ' : ''}{linkWord}</> };
    default: {
      const block = twoLine ? t('Block {n} valid', { n: view.index }) : t('Block {p0}', { p0: view.index });
      const label = t('{block}: hash {hashCheck}, link to block {previous} intact', { block, hashCheck, previous });
      return twoLine
        ? { cls: 'is-ok', label, st, dt: <>{zeroOk}{zeroOk ? ' · ' : ''}{t('link intact')}</> }
        : { cls: 'is-ok', label, one: <><b>#{view.index}</b>{zeroOk}{zeroOk && <span className="chain-band-sep">·</span>}<span className="chain-band-ok">{t('link')}<CheckIcon /></span></> };
    }
  }
}

function candidateCell(candidate, twoLine) {
  const n = candidate.index;
  if (candidate.state === 'paused') {
    const paused = t('paused');
    return { cls: 'is-pending', label: t('Block {n}: paused until the chain is valid', { n }),
      st: `#${n} · ${paused}`, dt: t('until the chain is valid'), one: <><b>#{n}</b><span>{paused}</span></> };
  }
  const word = candidate.state === 'mining' ? t('being mined') : t('not mined yet');
  return twoLine
    ? { cls: 'is-pending', label: t('Block {p0}: {p1}', { p0: n, p1: word }), st: `#${n} · ${word}`, dt: t('no hash yet') }
    : { cls: 'is-pending', label: t('Block {p0}: {p1}', { p0: n, p1: word }), one: <><b>#{n}</b><span>{word}</span></> };
}

function Cell({ cell, twoLine }) {
  return (
    <div className={`chain-band-chk ${cell.cls}${twoLine ? ' is-two' : ''}`} role="listitem" aria-label={cell.label}>
      {twoLine || !cell.one ? <><span className="chain-band-chk-st">{cell.st}</span><span className="chain-band-chk-dt">{cell.dt}</span></> : cell.one}
    </div>
  );
}

// The checks of one mined block, one line or two.
export function HealthCell({ view, views, twoLine }) {
  return <Cell cell={cellFor(view, views, twoLine)} twoLine={twoLine} />;
}

// The checks of the candidate: no hash yet.
export function CandidateCell({ candidate, twoLine }) {
  return <Cell cell={candidateCell(candidate, twoLine)} twoLine={twoLine} />;
}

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
