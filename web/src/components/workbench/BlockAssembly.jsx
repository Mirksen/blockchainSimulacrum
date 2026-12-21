import { locale, t, useLanguage } from '../../i18n.js';
import { memo, useEffect, useState } from 'react';
import SealDisc from '../SealDisc';
import { PixelTrail } from './PixelTrail';
import { PlayMatrix } from './PlayMatrix';
import './BlockAssembly.css';

// The display is part of the housing. The strip shows the target while
// searching and the actual proof (including any extra zeros) once sealed.
function Display({ mining, winner, tries }) {
  useLanguage();
  if (!mining && !winner) return null;
  const value = winner || (tries ?? 0).toLocaleString(locale());
  return <span className="block-display">
    {winner ? <svg viewBox="0 0 29 24" shapeRendering="crispEdges">
      <g fill="var(--lamp-helmet)">
        <path d="M3 10h11v1H3zM4 9h9V8h-2V7H6v1H4zM5 16h8v4H5zM4 20h4v3H4zm6 0h4v3h-4z" />
        <path fill="var(--lamp-skin)" d="M4 11h10v4h-2v2H6v-2H4zM3 17h2v3H3zM13 16v-2h3v2z" />
        <path fill="var(--lamp-ink)" d="M6 12h2v1H6zm5 0h2v1h-2zM7 14h1v1H7zm4 0h1v1h-1zm-3 1h3v1H8z" />
        <g className="block-coin">
          <path d="M16 15v-3h2V8h3v4h-1v2h-2v1zM15 3h1V2h2V1h5v1h2v1h1v6h-1v1h-2v1h-5v-1h-2V9h-1z" />
          <path fill="var(--lamp-shine)" fillRule="evenodd" d="M18 3h5v1h1v2h-1v1h1v1h-1v1h-5zM20 4v1h2V4zM20 7v1h2V7zM8 1h1v2h2v1H9v2H8V4H6V3h2z" />
        </g>
      </g>
    </svg> : <svg viewBox="0 0 20 16" shapeRendering="crispEdges">
      <path fill="var(--lamp-ore)" d="M0 15h20v1H0zm10-1h3v-1h1v-1h2v2h3v1h-9z" />
      <g className="block-pick">
        <path fill="var(--lamp-helmet)" d="M2 12h11v2H2z" />
        <path fill="var(--lamp-steel)" d="M10 7h1v1h1v1h1v2h1v4h-1v2h-1v1h-1v-3h1v-4h-1V9h-1z" />
      </g>
      <path className="block-chips" fill="var(--lamp-chips)" d="M15 9h1v1h-1zm3 2h1v1h-1zm-6-4h1v1h-1z" />
    </svg>}
    <span>
      <b>{winner ? t('Found!') : t('Attempts')}</b>
      <small style={winner ? undefined : { '--digits': value.length }}>{value}</small>
    </span>
  </span>;
}

// Three Blender layers and their light pass share a camera and origin. Only the seal
// comes from the block, so a candidate never displays a made-up proof.
function BlockAssembly({ hash, difficulty, winner, previousMiner, playable, mining, tries }) {
  // Auto-mine can accept the next block after just 1.5 s. Let the original
  // tile finish its display without retaining the shared is-found effects.
  const [arrival, setArrival] = useState(winner ? hash : null);
  useEffect(() => {
    if (!arrival) return;
    const timer = setTimeout(() => setArrival(null), 2400);
    return () => clearTimeout(timer);
  }, [arrival]);
  const shownWinner = winner || (arrival && arrival === hash ? previousMiner : null);
  const count = hash ? hash.match(/^0*/)[0].length : difficulty;
  return (
    <span className="block-assembly" aria-hidden="true">
      <span className="block-base" />
      <span className="block-body">
        {count > 0 && <span className="filament" data-lights={count} style={{ '--segments': count }}>
          {Array.from({ length: count }, (_, i) => <i key={i} style={{ '--step': i }} />)}
        </span>}
        <Display mining={mining} tries={tries} winner={shownWinner} />
      </span>
      <span className="block-lid">
        <span className="block-light" />
        {(playable || mining || winner) && <PlayMatrix />}
      </span>
      {shownWinner && count > 0 && <PixelTrail key={hash} count={count} />}
      {/^[0-9a-f]{64}$/.test(hash) && <span className="block-stamp"><SealDisc hash={hash} /></span>}
    </span>
  );
}

export default memo(BlockAssembly);
