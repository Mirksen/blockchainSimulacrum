import { useEffect, useLayoutEffect, useRef } from 'react';
import { t } from '../../i18n.js';
import { brokenBefore, linkInto, stateOf, statusLabel } from './blockView';
import { BandGap, CheckIcon, ChevronIcon } from './blockParts';
import { onResize } from '../../lib/onResize';
import { late } from './lateMotion';
import './ChainChecks.css';

// The pulse describes an intact history, not just a pair of equal strings.
// A single observer for the mounted window lets offscreen lamps stay still.
let observer;
function usePulseWindow(live) {
  const ref = useRef(null);
  useEffect(() => {
    if (!live || !globalThis.IntersectionObserver) return;
    const wire = ref.current;
    observer ??= new IntersectionObserver(entries => {
      const clock = `${performance.now() % 4700}ms`;
      for (const { target, isIntersecting } of entries) {
        const light = target.parentElement;
        if (!light) continue;
        if (isIntersecting) light.style.setProperty('--clock', clock);
        light.classList.toggle('is-pulsing', isIntersecting);
      }
    });
    observer.observe(wire);
    return () => observer.unobserve(wire);
  }, [live]);
  return ref;
}

const wave = 'M0 25 H18 Q22 25 25 21 T32 25 L38 25 L42 31 L48 4 L55 43 L61 22 L65 25 H71 Q76 25 79 19 Q82 16 86 23 Q87 25 91 25 H100';

export function PulseLink({ view, previous, checks, epoch }) {
  const link = linkInto(view, previous);
  const expanded = checks.index === view.index && checks.kind === 'link';
  const tone = view.status === 'valid' ? 'live' : !view.linkIntact ? 'broken' : view.status === 'built-on-broken' ? 'dependent' : 'halt';
  const wire = usePulseWindow(tone === 'live');
  return <>
    <button type="button" className={`chain-band-link chain-compare is-${tone}${epoch ? ' is-epoch' : ''}`}
      aria-label={t('Compare hashes: {link}', { link: link.label })} aria-expanded={expanded}
      onClick={() => expanded ? checks.close() : checks.open(view.index, 'link')}>
      <span className="chain-fragment" aria-hidden="true">{view.linkIntact ? '…' : <>{previous.storedHash.slice(-4)}<i>≠</i></>}{view.prevHash.slice(-4)}</span>
    </button>
    <span aria-hidden="true" className={`chain-pulse is-${tone}`} key={tone}
      style={{ '--phase': `${(view.index * 335) % 4700 - 4700}ms` }}>
      {tone === 'live' ? <>
        <span className="pulse-pool" /><span className="pulse-contact" /><span className="pulse-rim" />
        <svg ref={wire} viewBox="0 0 100 50" preserveAspectRatio="none" fill="none" stroke="currentColor" strokeLinejoin="round" strokeLinecap="round">
          {['base', 'haze', 'streak', 'core'].map(c => <path key={c} className={c} d={wave} pathLength="100" vectorEffect="non-scaling-stroke" />)}
        </svg>
      </> : <span className="pulse-stop">{tone === 'broken' ? '≠' : tone === 'dependent' ? '=' : '·'}</span>}
    </span>
  </>;
}

export function HealthCell({ view, views, checks = /** @type {import('./blockView').Checks} */ ({}), inline = undefined }) {
  if (view.isGenesis) return <div role={inline ? 'group' : 'listitem'} className="chain-band-chk" aria-label={t('Block 0: genesis, no previous block')}>{t('Genesis')}</div>;
  const n = view.index;
  const state = stateOf(view);
  const expanded = checks.index === n;
  const text = state === 'dependent' ? t('Depends on #{n}', { n: brokenBefore(views, n) })
    : state === 'ok' ? t('Linked to #{n}', { n: n - 1 }) : statusLabel(view.status);
  const label = t('Block {n}: {text}', { n, text });
  return <div role={inline ? 'group' : 'listitem'} className={`chain-band-chk is-${state}`} aria-label={label}>
    <button type="button" aria-label={label} aria-expanded={expanded} onClick={() => expanded ? checks.close() : checks.open(n)}>
      {state === 'ok' && <CheckIcon size={13} />}{state === 'broken' && '×'}<span>{text}</span><ChevronIcon className="check-chevron" />
    </button>
  </div>;
}

export function CandidateCell({ candidate, inline = undefined }) {
  const n = candidate.index;
  const paused = candidate.state === 'paused';
  const mining = candidate.state === 'mining';
  const label = paused ? t('Block {n}: paused until the chain is valid', { n })
    : mining ? t('Block {p0}: being mined', { p0: n }) : t('Block {p0}: not mined yet', { p0: n });
  return <div role={inline ? 'group' : 'listitem'} className="chain-band-chk is-pending" aria-label={label}>
    {paused ? t('paused') : mining ? t('being mined') : t('no hash yet')}
  </div>;
}

// Reveal once on selection or a real width change. Observing the moving
// virtual row itself would recenter the chain on every manual scroll.
function usePair(stripRef, index) {
  useLayoutEffect(() => {
    if (index == null) return;
    // On a list → row switch the parent's ref is not attached yet.
    const el = stripRef.current.parentElement;
    const tile = el.querySelector(`[data-index="${index}"]`);
    if (!tile) return;
    let width, size;
    function reveal() {
      if (width === el.clientWidth && size === tile.offsetWidth) return;
      width = el.clientWidth;
      size = tile.offsetWidth;
      const box = el.getBoundingClientRect();
      const right = tile.getBoundingClientRect().right;
      const pair = size + tile.lastElementChild.offsetWidth;
      if (right > box.right || right - pair < box.left) el.scrollLeft += right - box.right + (box.width - pair) / 2;
    }
    reveal();
    return onResize([el, tile], reveal);
  }, [stripRef, index]);
}

export default function BandChecks({ id, views, slots, candidate, checks }) {
  const strip = useRef(null);
  const from = useRef(0);
  useLayoutEffect(() => { from.current = strip.current.parentElement.scrollLeft; }, []);
  usePair(strip, checks.index);
  useLayoutEffect(() => { late(strip.current, moves => moves.checksArrived(strip.current, from.current)); }, []);
  return <div ref={strip} className="chain-band-row chain-band-strip" style={{ '--blocks': views.length }} id={id} role="list" aria-label={t('Checks per block')}>
    {slots.map(slot => {
      if (typeof slot !== 'number') return <BandGap key={`gap-${slot.at}`} slot={slot} />;
      const view = views[slot];
      return <div key={view.index} className={`chain-band-item${view.isGenesis ? ' is-first' : ''}`}>
        {!view.isGenesis && <span className={`chain-band-chk-link is-${stateOf(view)}`} aria-hidden="true" />}
        <HealthCell view={view} views={views} checks={checks} />
      </div>;
    })}
    <div className="chain-band-item is-cand">
      {views.length > 0 && <span className="chain-band-chk-link is-pending" aria-hidden="true" />}
      <CandidateCell candidate={candidate} />
      <span className="chain-band-depth" aria-hidden="true" />
    </div>
  </div>;
}
