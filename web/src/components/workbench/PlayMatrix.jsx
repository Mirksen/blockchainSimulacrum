import { memo, useId } from 'react';
import './PlayMatrix.css';

// A 10-unit pitch in the lid plane. The centre leads the shoulders of the
// crest; its 120-unit run includes the gap before it re-enters on the left.
const dots = [];
for (let y = -40; y <= 40; y += 10) {
  for (let x = -30; x <= 50 - 2 * Math.abs(y); x += 10) {
    const phase = (x + 36 + Math.abs(y) * .44) / 120;
    dots.push(<circle key={`${x}:${y}`} cx={x} cy={y} r="4.05" style={{ '--phase': phase }} />);
  }
}

// One local set of paint servers per lid: the next candidate and the
// arriving block can both be visible. Only the glass catches camera light.
export const PlayMatrix = memo(function PlayMatrix() {
  const id = useId();
  return <svg className="play-matrix" viewBox="-100 -100 200 200" aria-hidden="true">
    <defs>
      <pattern id={`${id}-grid`} patternUnits="userSpaceOnUse" x="-5" y="-5" width="10" height="10">
        <circle cx="5" cy="5" r="3.4" fill="var(--nova-border)" opacity=".55" />
      </pattern>
      <linearGradient id={`${id}-glass`} x1="0" y1=".2" x2="1" y2=".59">
        <stop stopColor="var(--blk-text)" stopOpacity=".34" />
        <stop offset=".28" stopColor="var(--blk-text)" stopOpacity=".07" />
        <stop offset=".32" stopColor="var(--blk-text)" stopOpacity=".01" />
        <stop offset=".6" stopColor="var(--blk-text)" stopOpacity="0" />
        <stop offset="1" stopColor="var(--polar-glow)" stopOpacity=".6" />
      </linearGradient>
    </defs>
    <circle r="80" fill="var(--polar-night)" stroke="var(--polar-caption)" />
    <circle className="play-rim" r="79" fill="none" stroke="var(--nova)" strokeWidth="3" />
    <g transform="rotate(15)">
      <circle r="77" fill={`url(#${id}-grid)`} />
      <g className="play-dots">{dots}</g>
    </g>
    <circle r="79" fill={`url(#${id}-glass)`} />
    <path d="M-71 -31A78 78 0 0 1 -11 -77" stroke="var(--blk-text)" strokeWidth="1.7" fill="none" opacity=".54" />
    <path d="M6 78Q48 74 66 44" stroke="var(--polar-caption)" fill="none" opacity=".55" />
  </svg>;
});
