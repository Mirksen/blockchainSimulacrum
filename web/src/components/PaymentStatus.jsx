import { useLayoutEffect, useRef } from 'react';
import { locale, t } from '../i18n.js';
import { hint } from '../lib/hints/payment';
import { focusIsFree } from '../lib/keepFocus';
import { shortHash } from '../lib/shortHash';
import './PaymentStatus.css';

const bytes = n => n === 1 ? t('1 byte') : t('{n} bytes', { n });

function reason(choice, confirmed = false) {
  if (!choice) return null;
  const { reason, size, free, count, rate, groupRate } = choice;
  const number = value => value.toLocaleString(locale(), { maximumFractionDigits: 2 });
  if (reason === 'parent') return t('It needs coins from another waiting payment. The group does not fit in the remaining {free} B.', { free });
  if (reason === 'late') return t('The search was already running when this payment came.');
  if (reason === 'invalid') return t('An edit made the coins this payment needs unavailable.');
  if (reason === 'full') return t('It needs {size} B. Only {free} B remain after the other payments.', { size, free });
  const fee = value => value === 1 ? t('1 satoshi') : t('{rate} satoshis', { rate: number(value) });
  if (confirmed) {
    return count > 1
      ? t('The miner included {count} linked payments together. Their combined fee per byte was {group} (sat/B). Each further block on this branch adds a confirmation.', { count, group: fee(groupRate) })
      : t('This payment took {size}. Each further block on this branch adds a confirmation.', { size: bytes(size) });
  }
  if (count > 1) return t('The miner weighs {count} linked payments together. Their fee per byte is {group} sat/B as a group and {own} sat/B for this payment alone. The block has {free} left. The selection may still change.', {
    count, group: number(groupRate), own: number(rate), free: bytes(free)
  });
  return t('This payment takes {size}. The fee per byte is {fee} (sat/B). The block has {free} left. The selection may change until the block is found.', { size: bytes(size), fee: fee(rate), free: bytes(free) });
}

function verdict(prediction, blockIndex) {
  const n = prediction.height;
  if (blockIndex === n) return prediction.included
    ? t('Your prediction for #{n} was correct. The payment made it into the block.', { n })
    : t('You expected the payment to wait. It made it into block #{n}.', { n });
  return prediction.included
    ? t('You expected the payment in block #{n}. It was still waiting after that block.', { n })
    : t('Your prediction for #{n} was correct. The payment was still waiting after that block.', { n });
}

function LinkedPayments({ group, selected }) {
  if (!group?.length) return null;
  return <details className="payment-group">
    <summary {...hint('group')}>{t('Which payments belong together?')}</summary>
    <ol>{group.map(({ txid, from, to }) => <li key={txid}>
      {from} → {to} <code>{shortHash(txid, 8)}</code>{txid === selected && <b> · {t('This payment')}</b>}
    </li>)}</ol>
  </details>;
}

const pick = included => included ? t('In the block') : t('Still waiting');

export function PaymentStatus({ payment, onShowBlock, onPredict }) {
  const { valid, blockIndex, nextIndex, lastWait, selection, prediction } = payment;
  const decided = prediction && prediction.height < nextIndex;
  const title = t('What do you expect for block #{n}?', { n: nextIndex });
  const choosing = useRef(false);
  const showBlock = useRef(null);
  const result = useRef(null);
  // The choices disappear at the end of the round. If the learner was
  // still on one, restore a useful target without moving a reader elsewhere.
  useLayoutEffect(() => {
    if ((blockIndex != null || decided) && choosing.current && focusIsFree()) {
      (result.current ?? showBlock.current)?.focus({ preventScroll: true });
    }
  }, [blockIndex, decided]);
  const heading = !valid ? t('Confirmations paused')
    : blockIndex != null ? t('First confirmation in block #{n}', { n: blockIndex })
    : selection?.reason ? t('Outside the proposal for #{n}', { n: nextIndex }) : t('Proposed for block #{n} · still unconfirmed', { n: nextIndex });
  return <div className="payment-status">
    <div role="status" aria-atomic="true">
      <strong>{heading}</strong>
      {valid ? <>
        {selection && <p>{reason(selection, blockIndex != null)}</p>}
        {lastWait && <p>{t('Left out of #{n}.', { n: lastWait.height })} {reason(lastWait.selection)}</p>}
      </> : <p>{t('New payments cannot be confirmed until the chain is valid.')}</p>}
    </div>
    {valid && <LinkedPayments group={payment.group} selected={payment.txid} />}
    {valid && decided && <div ref={result} className="payment-verdict" role="status" tabIndex={-1}>
      {verdict(prediction, blockIndex)}
    </div>}
    {valid && !decided && blockIndex == null && selection?.reason !== 'late' && onPredict && <div className="payment-prediction" role="group" aria-label={title}>
      <span>{title}</span>
      <div className="payment-choices" onFocus={() => { choosing.current = true; }}>
        {[true, false].map(included => <button key={String(included)} type="button" className="card-kit-btn"
          {...hint('predict')} aria-pressed={prediction?.included === included}
          onClick={() => onPredict(payment.txid, nextIndex, included)}>{pick(included)}</button>)}
      </div>
    </div>}
    <div className="payment-links">
      {blockIndex != null && <button ref={showBlock} className="card-kit-btn" type="button" {...hint('block')}
        onClick={() => onShowBlock(blockIndex, payment.txid)}>{t('Show in block #{n}', { n: blockIndex })}</button>}
      <a className="card-kit-link" href={locale() === 'de' ? '/de/lessons/fee-boost/' : '/lessons/fee-boost/'}
        {...hint('exercise')} target="_blank" rel="noopener noreferrer">{t('Try the fee exercise (new tab)')}</a>
    </div>
  </div>;
}
