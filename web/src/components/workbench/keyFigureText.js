// Words and forecasts of the key figures (web/DESIGN.md, "Key figures"), pure so the
// components stay presentational: number formats, the difficulty check's forecast,
// and the marks for rule changes on the chain. The note that explains a change: eventNote.js.
import { locale, t } from '../../i18n.js';
import { formatSeconds, ordinal } from './blockView';
import { CHECK_EVERY, FASTER_THAN, isHarder, SLOWER_THAN } from '../../lib/difficulty';
import { workOf } from '../../lib/miningTarget';

/** A reward to the satoshi, without trailing zeros: 3.125, 1.5625, 0.78125. */
export function formatReward(value) {
  if (!Number.isFinite(value)) return null;
  return decimal(value.toFixed(8).replace(/\.?0+$/, ''));
}

function decimal(value) {
  return locale() === 'de' ? String(value).replace('.', ',') : String(value);
}

export const whole = seconds => formatSeconds(seconds)?.replace(/[.,]0(?=\u00a0s$)/, '');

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
  // eslint-disable-next-line pow/plural-by-count -- `tries` is `count` as it is shown
  return count === 1 ? t('{one} try', { one: tries }) : t('{tries} tries', { tries });
}

/** What the next check does with the current pace: 'stays', 'up' or 'down'. */
export function forecastOf(figures) {
  const { difficulty, check } = figures;
  return check.next > difficulty ? 'up' : check.next < difficulty ? 'down' : 'stays';
}

// An adjustment often keeps the count of leading zeros, so its size shows in the attempts.
// eslint-disable-next-line pow/plural-by-count -- the easiest target already takes 16 attempts
export const attemptsText = ({ fromBits, toBits }) => t('About {to} attempts per block instead of {from}.',
  { to: Math.round(workOf(toBits)).toLocaleString(locale()), from: Math.round(workOf(fromBits)).toLocaleString(locale()) });
export const paceTitle = event => (isHarder(event) ? t('Mining got harder after #{n}.', { n: event.checked }) : t('Mining got easier after #{n}.', { n: event.checked }));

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
  // What the check compared with the target block time (eventNote.js); an older save does not know it.
  const seconds = event.source === 'check' ? event.measured ? event.expected : event.window.seconds : null;
  const why = event.source !== 'check' ? t('set by hand')
    : seconds === undefined ? t('the check after #{checked}', { checked: event.checked })
      : t('the check after #{checked} measured {time} per block', { checked: event.checked, time: formatSeconds(seconds) });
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
