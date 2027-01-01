// The note that explains a rule change on the chain (web/DESIGN.md, "Key figures"). Loaded with
// the first note (ChangeNotes.jsx), apart from the words the key figures always need.
import { t } from '../../i18n.js';
import { DEFAULT_COIN_NAME } from '../../lib/coinName';
import { percentText } from '../../lib/percentText';
import { formatSeconds } from './blockView';
import { CHECK_EVERY, FASTER_THAN, isHarder, paceBand, SLOWER_THAN } from '../../lib/difficulty';
import { attemptsText, formatReward, paceTitle, whole } from './keyFigureText';

const percent = factor => percentText(Math.round(factor * 100));

// What a live check compared. The average of the last ten blocks would not explain it: luck alone makes them quick or
// slow. A save from before `expected` was recorded knows only that average, so its note goes without a time.
function measuredText({ expected }, target) {
  if (expected === undefined) return null;
  const [time, goal] = [formatSeconds(expected), formatSeconds(target)];
  return time === goal ? t('At the measured speed a block is only just off the target of {goal}.', { goal: whole(target) })
    : t('At the measured speed a block would take {time} on average. The target is {goal} per block.', { time, goal: whole(target) });
}

/**
 * The note for a chain event, or null when the event needs none (a learner's own setting).
 * A past check is explained with what it compared (`event.expected` or, before the finer targets,
 * `event.window.seconds`, with `event.targetSeconds`); `targetSeconds` is only the fallback for a check saved without them.
 */
export function eventNote(event, { halvingInterval, targetSeconds, coinName = DEFAULT_COIN_NAME }) {
  if (event.kind === 'halving') {
    if (event.to === null) return null;
    return {
      key: `halving-${event.index}`, kind: 'halving', icon: '½',
      title: t('The reward halved at block #{index}: {from} → {to} {coinName}.',
        { index: event.index, from: formatReward(event.from), to: formatReward(event.to), coinName }),
      // eslint-disable-next-line pow/plural-by-count -- never fewer than MIN_HALVING_INTERVAL blocks
      text: t('The expected mining work stays the same; the miner receives half as many new coins. Here every {every} blocks, in Bitcoin every 210,000.',
        { every: halvingInterval })
    };
  }
  if (event.source !== 'check') return null;
  const up = isHarder(event);
  const sameZeros = event.from === event.to;
  const { first, last, seconds } = event.window;
  const target = event.targetSeconds ?? targetSeconds;
  const { low, high } = paceBand(target);
  const limit = up ? t('faster than {p0} ({p1}', { p0: whole(low), p1: percent(FASTER_THAN) }) : t('slower than {p0} ({p1}', { p0: whole(high), p1: percent(SLOWER_THAN) });
  return {
    key: `difficulty-${event.index}`, kind: up ? 'up' : 'down', icon: up ? '↑' : '↓',
    title: sameZeros ? paceTitle(event) : t('Difficulty {p0} from {p1} to {p2} after #{p3}.', { p0: up ? t('rose') : t('fell'), p1: event.from, p2: event.to, p3: event.checked }),
    lead: event.measured ? measuredText(event, target) : t(' Blocks #{p0}–#{p1} took {p2} on average, {p3} of the {p4} target).', { p0: first, p1: last, p2: formatSeconds(seconds), p3: limit, p4: whole(target) }),
    text: event.toBits ? `${attemptsText(event)}${sameZeros ? ` ${t('The count of leading zeros stays {n}.', { n: event.to })}` : ''}` : event.measured ? t('The target adjusts to the measured mining rate.') : t('From #{p0} a hash needs one leading zero {p1}. Next check after #{p2}.', { p0: event.index, p1: up ? t('more: about 16 times the tries') : t('less: about 16 times fewer tries'), p2: event.checked + CHECK_EVERY })
  };
}
