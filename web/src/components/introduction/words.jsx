import { locale, t } from '../../i18n.js';
import { CHECK_EVERY, nextCheckAfter } from '../../lib/difficulty';
import { formatAmount, formatInterval, formatSeconds, personName } from '../workbench/blockView';
import { Gain, Zeros } from './parts';
import { cardMode, isShort, isStill, isTight } from './places';

// What the cards of the introduction say. Every sentence is true for any two blocks: the first two of a new
// chain, and the next two when somebody watches it again later.

/**
 * @import { Coins } from '../../lib/money'
 * @import { TxView } from '../../lib/tx/describe'
 * @import { Snapshot } from '../../lib/workbenchSession'
 * A block the introduction shows. `picks` are the payments it follows, the opened one first.
 * @typedef {{ height: number, winner: string, reward: Coins, zeros: number, need: number, exact: boolean, alone: boolean,
 *   attempts: number | undefined, ms: number | undefined, picks: TxView[], picked: boolean }} Found
 */

const count = (/** @type {number} */ value) => value.toLocaleString(locale());

function minersText(names) {
  if (names.length === 1) return t('{name} searches right here in your browser.', { name: names[0] });
  if (names.length > 4) return t('{count} miners race right here in your browser.', { count: names.length });
  return t('{names} race right here in your browser.', { names: t('{others} and {last}', { others: names.slice(0, -1).join(', '), last: names.at(-1) }) });
}

/** @type {(block: Found) => string} */
function zerosText({ zeros, need, exact }) {
  if (!exact) return t('That puts it below the target.');
  if (zeros === need) return t('Exactly as many as needed.');
  return need === 1 ? t('One would have been enough.') : t('{need} would have been enough.', { need });
}

/** @type {(pick: TxView, opened: boolean) => import('react').ReactNode} */
function payText({ from, to, amount }, opened) {
  const payer = <b>{personName(from ?? 'Unknown')}</b>, payee = <b>{personName(to ?? 'Unknown')}</b>;
  return opened ? t('{from} sends {to} {amount}, the payment you just opened.', { from: payer, to: payee, amount: formatAmount(amount) })
    : t('{from} sends {to} {amount}.', { from: payer, to: payee, amount: formatAmount(amount) });
}

/**
 * The title and text at one stop.
 * @param {import('../../lib/introduction').Stop} stop
 * @param {{ snapshot: Snapshot, height: number, first: Found | null, second: Found | null, payment: TxView | null, spent: boolean, exact: boolean }} facts
 *   `spent`: with the second block coins also left a wallet. `exact`: the target is a number of zeros and nothing finer.
 * @returns {{ title: string, text: import('react').ReactNode }}
 */
export function wordsAt(stop, { snapshot, height, first, second, payment, spent, exact }) {
  const { participants, difficulty, targetSeconds, balances } = snapshot;
  const beside = cardMode() === 'beside';
  const winner = first?.winner ?? '';
  switch (stop) {
    case 'miners': return { title: t('These are the miners'), text: <p>
      {minersText(participants.filter(person => person.isMiner && person.minerEnabled).map(person => person.name))}{' '}
      {exact ? t('The first to find a hash that starts with at least {zeros} wins the block.', { zeros: <Zeros n={difficulty} /> })
        : t('The first to find a hash below the target wins the block. It has to start with at least {zeros}.', { zeros: <Zeros n={difficulty} /> })}</p> };
    case 'tries': return { title: t('Every attempt counts here'), text: <p>{t('The new block adds up the attempts of all miners until one of them hits. This is still slow motion. In a moment it will be thousands per second.')}</p> };
    case 'balance': {
      const person = participants.find(({ name }) => name === winner);
      const only = balances.find(({ name }) => name === winner)?.balance === first?.reward;
      return { title: only ? t('The balance went up') : t('The reward has arrived'), text: <>
        <Gain name={winner} colorKey={person?.colorKey} amount={first?.reward ?? 0} first={only} />
        <p>{t('{name} found block #{height} and earns new coins for it. The wallets always show who owns how much.', { name: <b>{winner}</b>, height })}</p></> };
    }
    case 'link': return { title: t('Every block points to the one before'), text: <p>{t('Block #{height} contains the hash of block #{before}. If someone changes the old block, it gets another hash and the link no longer fits.', { height, before: height - 1 })}</p> };
    case 'inside': {
      const label = <b>{t('Transactions')}:</b>;
      return { title: t('This is inside block #{height}', { height }), text: <ol className="intro-list">
        <li>{t('{label} the hash of block #{before}. That is the link you just saw.', { label: <b>{t('Previous')}:</b>, before: height - 1 })}</li>
        <li>{t('{label} {name} found it.', { label: <b>{'Miner'}:</b>, name: winner })}</li>
        <li className={beside ? undefined : 'is-below'}>{first?.alone
          ? beside ? t('{label} only {name}’s reward so far.', { label, name: winner }) : t('{label} further down, only {name}’s reward so far.', { label, name: winner })
          : beside ? t('{label} the reward and the payments in it.', { label }) : t('{label} further down, the reward and the payments in it.', { label })}</li></ol> };
    }
    case 'pool': return { title: t('Payments wait here'), text: <p>{t('People pay each other with their coins. Until a miner puts the payments into a block, they wait here in the mempool. Take a look at one of them.')}</p> };
    case 'pay': {
      const to = personName(payment?.to ?? 'Unknown'), amount = <b>{formatAmount(payment?.amount)}</b>;
      return { title: t('{from} pays {to}', { from: personName(payment?.from ?? 'Unknown'), to }), text: <p>
        {/* eslint-disable-next-line pow/plural-by-count -- an amount always shows its decimals: 1.00 coins */}
        {payment?.change ? t('{amount} coins go to {to}, the rest comes back as change.', { amount, to }) : t('{amount} coins go to {to}.', { amount, to })}
        {payment?.fee ? <>{' '}{t('A small fee goes to the miner who puts the payment into a block.')}</> : null}</p> };
    }
    case 'again': {
      if (!second) return { title: '', text: null };
      const { zeros, attempts } = second;
      return { title: second.winner === winner ? t('{name} again!', { name: winner }) : t('This time {name} wins', { name: second.winner }), text: <p>
        {zeros === 1 ? t('The hash of block #{height} starts with {zeros}, that is one zero.', { height: height + 1, zeros: <Zeros n={1} /> })
          : t('The hash of block #{height} starts with {zeros}, that is {n} zeros.', { height: height + 1, zeros: <Zeros n={zeros} />, n: zeros })}{' '}
        {zerosText(second)}
        {attempts !== undefined && attempts > 1 ? <>{' '}{t('It took all miners {count} attempts together.', { count: <b>{count(attempts)}</b> })}</> : null}</p> };
    }
    case 'flow': return { title: isStill() ? t('Now the payments count') : t('Paused: coins on their way'), text: <>
      {!isTight() && <p>{t('Block #{height} makes its payments count.', { height: height + 1 })}{isStill() ? null : <>{' '}{t('Every spark flies to a wallet:')}</>}</p>}
      <ol className="intro-list">
        <li>{t('{name} gets {amount}: the reward and all fees.', { name: <b>{second?.winner}</b>, amount: formatAmount(second?.reward) })}</li>
        {second?.picks.slice(0, isShort() ? 1 : 2).map((pick, i) => <li key={pick.txid}>{payText(pick, i === 0 && second.picked)}</li>)}
      </ol></> };
    case 'after': {
      const plus = <b className="is-plus">+</b>;
      return { title: t('Everything has arrived'), text: <p>
        {spent ? t('Amounts with {plus} came in, those with {minus} went out.', { plus, minus: <b className="is-minus">−</b> }) : t('Amounts with {plus} came in.', { plus })}{' '}
        {t('After every block you see here who paid and who got coins.')}</p> };
    }
    case 'loop': return { title: t('And so it goes on'), text: <ol className="intro-list intro-loop">
      <li>{t('New payments wait in the mempool.')}</li>
      <li>{t('The miners try their luck again.')}</li>
      <li>{t('Whoever hits adds the next block.')}</li>
      <li>{t('The reward and the payments arrive.')}</li></ol> };
    case 'pace': return { title: t('The pace adjusts itself'), text: <>
      {second?.ms ? <p className="intro-gain intro-pace"><span>{t('last {time}', { time: <b>{formatSeconds(second.ms / 1000)}</b> })}</span>
        <span>{t('goal {time}', { time: <b>{formatInterval(targetSeconds)}</b> })}</span></p> : null}
      <p>{targetSeconds === 1 ? t('A block should take 1 second on average.') : t('A block should take {seconds} seconds on average.', { seconds: count(targetSeconds) })}{' '}
        {t('If it goes faster, the difficulty rises after block #{height}, otherwise it falls. Then again every {blocks} blocks. And now: have fun!', { height: nextCheckAfter(height + 1), blocks: CHECK_EVERY })}</p></> };
  }
}

/** What the button of a stop does. @type {(stop: import('../../lib/introduction').Stop, state: { racing: boolean, last: boolean, height: number }) => string} */
export function actionAt(stop, { racing, last, height }) {
  if (last) return t('Let’s go');
  switch (stop) {
    case 'miners': return racing ? t('Next') : t('Mine block');
    case 'tries': return t('Full speed');
    case 'link': return t('Open block');
    case 'pool': return t('Open payment');
    case 'pay': return t('Mine block #{p0}', { p0: height + 1 });
    case 'flow': return isStill() || innerWidth < 360 || cardMode() === 'side' ? t('Next') : t('Let it run');
    default: return t('Next');
  }
}
