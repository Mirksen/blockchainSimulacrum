import { locale, t, useLanguage } from '../../i18n.js';
import { memo, useEffect, useRef, useState } from 'react';
import { preload } from 'react-dom';
import SealDisc from '../SealDisc';
import gestures from './miner-gestures.png';
import { IdleSeal } from './IdleSeal';
import { useIdleLight } from './useIdleLight';
import { PixelTrail } from './PixelTrail';
import { PlayMatrix } from './PlayMatrix';
import './BlockAssembly.css';

// Rows of miner-gestures.png. The last hash digit keeps the gesture stable
// through re-renders. Ten of its sixteen values retain the original lift.
const rows = ['wink', 'toss', 'salute', 'curtsy', 'spin', 'wave',
  'halving', 'extra-zero', 'heart', 'halving-surprise', 'heart-surprise'];

function gestureFor(hash, height, halved, extra) {
  if (halved) return extra ? 'halving-surprise' : 'halving';
  if (height === 1) return extra ? 'heart-surprise' : 'heart';
  if (extra) return 'extra-zero';
  const digit = parseInt(hash?.slice(-1), 16);
  return digit < 6 ? rows[digit] : 'lift';
}

// Each 36 × 32 cell pads the 29 × 24 display with room for the toss.
function Miner({ gesture }) {
  if (gesture !== 'lift') return (
    <svg viewBox="0 0 29 24" data-gesture={gesture}>
      <svg x="-4" y="-7" width="36" height="32" overflow="hidden">
        <image className="miner-frames" href={gestures} width={63 * 36} height={rows.length * 32} y={-32 * rows.indexOf(gesture)} />
      </svg>
    </svg>
  );
  return (
    <svg viewBox="0 0 29 24" shapeRendering="crispEdges" data-gesture="lift">
      <g fill="var(--lamp-helmet)">
        <path d="M3 10h11v1H3zM4 9h9V8h-2V7H6v1H4zM5 16h8v4H5zM4 20h4v3H4zm6 0h4v3h-4z" />
        <path fill="var(--lamp-skin)" d="M4 11h10v4h-2v2H6v-2H4zM3 17h2v3H3zM13 16v-2h3v2z" />
        <path fill="var(--lamp-ink)" d="M6 12h2v1H6zm5 0h2v1h-2zM7 14h1v1H7zm4 0h1v1h-1zm-3 1h3v1H8z" />
        <g className="block-coin">
          <path d="M16 15v-3h2V8h3v4h-1v2h-2v1zM15 3h1V2h2V1h5v1h2v1h1v6h-1v1h-2v1h-5v-1h-2V9h-1z" />
          <path fill="var(--lamp-shine)" fillRule="evenodd" d="M18 3h5v1h1v2h-1v1h1v1h-1v1h-5zM20 4v1h2V4zM20 7v1h2V7zM8 1h1v2h2v1H9v2H8V4H6V3h2z" />
        </g>
      </g>
    </svg>
  );
}

function Display({ mining, winner, tries, gesture }) {
  useLanguage();
  if (!mining && !winner) return null;
  if (mining) preload(gestures, { as: 'image' });
  const value = winner || (tries ?? 0).toLocaleString(locale());
  return <span className="block-display">
    {winner ? <Miner gesture={gesture} /> : <svg viewBox="0 0 20 16" shapeRendering="crispEdges">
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
function BlockAssembly({ hash, height, difficulty, halved, winner, previousMiner, showPlay, mining, tries }) {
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
  const sealed = /^[0-9a-f]{64}$/.test(hash);
  const model = useRef(null);
  const phase = useIdleLight(model, sealed && !showPlay && !mining && !shownWinner);
  return (
    <span className="block-assembly" ref={model} aria-hidden="true">
      <span className="block-base" />
      <span className="block-body">
        {count > 0 && <span className="filament" data-lights={count} style={{ '--segments': count }}>
          {Array.from({ length: count }, (_, i) => <i key={i} style={{ '--step': i }}>
            {phase !== null && <span className="idle-lamp" style={{ '--phase': phase }}><span /></span>}
          </i>)}
        </span>}
        <Display mining={mining} tries={tries} winner={shownWinner}
          gesture={shownWinner && gestureFor(hash, height, halved, difficulty > 0 && count > difficulty)} />
      </span>
      <span className="block-lid">
        <span className="block-light" />
        {(showPlay || mining || winner) && <PlayMatrix />}
      </span>
      {shownWinner && count > 0 && <PixelTrail key={hash} count={count} />}
      {sealed && <span className="block-stamp">
        <SealDisc hash={hash} />
        {phase !== null && <IdleSeal hash={hash} />}
      </span>}
    </span>
  );
}

export default memo(BlockAssembly);
