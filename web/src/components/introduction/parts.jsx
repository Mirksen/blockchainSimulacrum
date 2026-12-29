import { useEffect, useState } from 'react';
import { Avatar } from '../workbench/blockParts';
import { formatAmount, localDecimal } from '../workbench/blockView';
import { isStill } from './places';

// What stands between the words of a card (words.jsx).

export const Zeros = ({ n }) => <b className="intro-zeros">{'0'.repeat(n)}</b>;

/** What a block brought. The amount counts up, and `first` says that there was nothing before. */
export function Gain({ name, colorKey, amount, first }) {
  const [part, setPart] = useState(() => isStill() ? 1 : 0);
  useEffect(() => {
    if (isStill()) return undefined;
    const from = performance.now() + 1250;
    let frame = 0;
    const step = () => {
      const passed = Math.max(0, Math.min(1, (performance.now() - from) / 900));
      setPart(1 - (1 - passed) ** 3);
      if (passed < 1) frame = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(frame);
  }, [amount]);
  const whole = formatAmount(amount);
  return <p className="intro-gain">
    <Avatar name={name} colorKey={colorKey} />
    <span className="intro-name">{name}</span>
    <span className="card-kit-sr">{first ? `0 → ${whole}` : `+ ${whole}`}</span>
    {first && <span aria-hidden="true">0</span>}
    <span className={`intro-more${part ? ' is-here' : ''}`} aria-hidden="true">{first ? '→' : '+'} <b>{part < 1 ? localDecimal((Number(amount) * part).toFixed(3)) : whole}</b></span>
  </p>;
}
