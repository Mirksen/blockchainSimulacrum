import { locale, t } from '../../i18n.js';
import { linkInto, shortHash, statusLabel, targetZeros } from './blockView';
import { BandGap, CheckIcon } from './blockParts';

// The checks per block behind the chain status pill: one cell per block, and the strip of
// them under the chain band. Loaded when the learner opens the checks.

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

// The checks under the band, on the column grid of its tiles; `slots` as in the band.
export default function BandChecks({ id, views, slots, candidate, invalid, twoLine }) {
  return (
    <div className={`chain-band-row chain-band-strip${invalid ? ' is-invalid' : ''}`} style={{ '--blocks': views.length }} id={id} role="list" aria-label={t('Checks per block')}>
      {slots.map(slot => {
        if (typeof slot !== 'number') return <BandGap key={`gap-${slot.at}`} slot={slot} />;
        const view = views[slot];
        return (
          <div key={view.index} className={`chain-band-item${view.isGenesis ? ' is-first' : ''}`}>
            {!view.isGenesis && <span className={`chain-band-chk-link is-${linkInto(view, views[slot - 1]).state}`} aria-hidden="true" />}
            <HealthCell view={view} views={views} twoLine={twoLine} />
          </div>
        );
      })}
      <div className="chain-band-item is-cand">
        {views.length > 0 && <span className="chain-band-chk-link is-pending" aria-hidden="true" />}
        <CandidateCell candidate={candidate} twoLine={twoLine} />
        <span className="chain-band-depth" aria-hidden="true" />
      </div>
    </div>
  );
}
