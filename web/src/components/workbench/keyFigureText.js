// Words and forecasts of the key figures (web/DESIGN.md, "Key figures"), pure so the
// components stay presentational: number formats, the difficulty check's forecast,
// the marks for rule changes on the chain and the note that explains a change.
import { locale, t } from '../../i18n.js';
import { formatSeconds, ordinal } from './blockView';
import { CHECK_EVERY, FASTER_THAN, isHarder, paceBand, SLOWER_THAN } from '../../lib/difficulty';
import { workOf } from '../../lib/miningTarget';

/** A reward to the satoshi, without trailing zeros: 3.125, 1.5625, 0.78125. */
export function formatReward(value) {
  if (!Number.isFinite(value)) return null;
  return decimal(value.toFixed(8).replace(/\.?0+$/, ''));
}

function decimal(value) {
  return locale() === 'de' ? String(value).replace('.', ',') : String(value);
}

export const whole = seconds => formatSeconds(seconds)?.replace(/[.,]0 s$/, ' s');

// Shared by the horizontal tiles and the vertical list.
export function repairText(position) {
  return t('re-mine {order}', { order: locale() === 'de' ? position : ordinal(position) });
}

export function zeroText(view) {
  return t('{n}/{total} zeros', { n: Math.min(view.zerosNow, view.difficulty), total: view.difficulty });
}

export function editText(edits) {
  const changes = edits.map(edit => t('tx {n}: {from} → {to}', {
    n: edit.txIndex + 1, from: decimal(edit.from), to: decimal(edit.to)
  }));
  return t('Your edit: {changes}', { changes: changes.join(', ') });
}

export function triesText(count, tries) {
  return count === 1 ? t('{one} try', { one: tries }) : t('{tries} tries', { tries });
}

/** What the next check does with the current pace: 'stays', 'up' or 'down'. */
export function forecastOf(figures) {
  const { difficulty, check } = figures;
  return check.next > difficulty ? 'up' : check.next < difficulty ? 'down' : 'stays';
}

// An adjustment often keeps the count of leading zeros, so its size shows in the attempts.
const attemptsText = ({ fromBits, toBits }) => t('About {to} attempts per block instead of {from}.',
  { to: Math.round(workOf(toBits)).toLocaleString(locale()), from: Math.round(workOf(fromBits)).toLocaleString(locale()) });
const paceTitle = event => (isHarder(event) ? t('Mining got harder after #{n}.', { n: event.checked }) : t('Mining got easier after #{n}.', { n: event.checked }));

const percent = factor => `${Math.round(factor * 100)} %`;

/**
 * The note for a chain event, or null when the event needs none (a learner's own setting).
 * A past check is explained with the pace and target block time it used (`event.window.seconds`,
 * `event.targetSeconds`); `targetSeconds` is only the fallback for a check saved without them.
 */
export function eventNote(event, { halvingInterval, targetSeconds, coinName = 'powfyicoin' }) {
  if (event.kind === 'halving') {
    if (event.to === null) return null;
    return {
      key: `halving-${event.index}`, kind: 'halving', icon: '½',
      title: t('The reward halved at block #{index}: {from} → {to} {coinName}.',
        { index: event.index, from: formatReward(event.from), to: formatReward(event.to), coinName }),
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
    lead: event.measured ? t('Average block time: {time}', { time: formatSeconds(seconds) }) : t(' Blocks #{p0}–#{p1} took {p2} on average, {p3} of the {p4} target).', { p0: first, p1: last, p2: formatSeconds(seconds), p3: limit, p4: whole(target) }),
    text: event.toBits ? `${attemptsText(event)}${sameZeros ? ` ${t('The count of leading zeros stays {n}.', { n: event.to })}` : ''}` : event.measured ? t('The target adjusts to the measured mining rate.') : t('From #{p0} a hash needs one leading zero {p1}. Next check after #{p2}.', { p0: event.index, p1: up ? t('more: about 16 times the tries') : t('less: about 16 times fewer tries'), p2: event.checked + CHECK_EVERY })
  };
}


// The short mark beside a block number and its explanation, for each rule that
// changed with this block (chainEventsOf in workbenchModel.js).
export function epochMark(event) {
  if (event.kind === 'halving') {
    const reward = formatReward(event.to);
    return { kind: 'halving', text: t('½ reward {reward}', { reward: reward ?? '' }).trim(),
      title: t('Halving: from #{index} a block pays {to} instead of {from}',
        { index: event.index, to: String(reward), from: String(formatReward(event.from)) }) };
  }
  const up = isHarder(event);
  const arrow = up ? '↑' : '↓';
  if (event.from === event.to) return { kind: up ? 'up' : 'down', text: `${arrow} ${up ? t('harder') : t('easier')}`, title: `${paceTitle(event)} ${attemptsText(event)}` };
  const why = event.source === 'check'
    ? t('the check after #{checked} measured {time} per block',
      { checked: event.checked, time: formatSeconds(event.window.seconds) })
    : t('set by hand');
  return { kind: up ? 'up' : 'down', text: t('{arrow} difficulty {to}', { arrow, to: event.to }),
    title: t('Difficulty {from} → {to} from #{index}: {why}',
      { from: event.from, to: event.to, index: event.index, why }) };
}

// What the next blocks bring: the next halving and the next difficulty check, with the
// check's forecast; a difficulty already changed for this block names its new value.
export function upcomingOf(keyFigures, events = []) {
  if (!keyFigures?.halving) return [];
  const { halving, check, difficulty, pace } = keyFigures;
  const marks = [];
  const changed = events.find(event => event.kind === 'difficulty');
  if (changed) {
    marks.push({ ...epochMark(changed), key: 'difficulty' });
  } else if (keyFigures.mining) {
    if (!keyFigures.mining.challenge) marks.push({ key: 'check', kind: 'check', text: t('check in {n}', { n: check.in }),
      title: t('The target adjusts to the measured mining rate.') });
  } else {
    const forecast = check.next === difficulty ? t('stays {difficulty}', { difficulty })
      : check.next > difficulty ? t('rises to {next}', { next: check.next })
        : t('falls to {next}', { next: check.next });
    marks.push({ key: 'check', kind: 'check', text: check.in === 1 ? t('pace check') : t('check in {n}', { n: check.in }),
      title: pace.seconds === null
        ? t('Difficulty check after #{at}', { at: check.at })
        : t('Difficulty check after #{at}: at {time} per block the difficulty {forecast}', { at: check.at, time: formatSeconds(pace.seconds), forecast }) });
  }
  marks.push({ key: 'halving', kind: 'halving', text: halving.in === 1 ? t('½ reward') : t('½ in {n}', { n: halving.in }),
    title: t('Halving at #{at}: the reward drops to {reward}',
      { at: halving.at, reward: formatReward(halving.reward) }) });
  return marks;
}
