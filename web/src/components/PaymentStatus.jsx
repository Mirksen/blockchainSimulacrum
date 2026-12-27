import { useLayoutEffect, useRef } from 'react';
import { locale, t } from '../i18n.js';
import { hint } from '../lib/hints/payment';
import { focusIsFree } from '../lib/keepFocus';
import { shortHash } from '../lib/shortHash';
import './PaymentStatus.css';

function reason(choice) {
  if (!choice) return null;
  const { reason, size, free, count, rate, groupRate } = choice;
  const number = value => value.toLocaleString(locale(), { maximumFractionDigits: 2 });
  if (reason === 'parent') return t('It needs coins from another waiting payment. The group does not fit in the remaining {free} B.', { free });
  if (reason === 'invalid') return t('An edit made the coins this payment needs unavailable.');
  if (reason === 'full') return t('It needs {size} B. Only {free} B remain after the other payments.', { size, free });
  if (count > 1) return t('The miner weighs {count} linked payments together. They pay {group} sat/B as a group. This one pays {own} sat/B on its own. {free} B remain.', {
    count, group: number(groupRate), own: number(rate), free
  });
  return t('It fits at {rate} sat/B and takes {size} B. The block has {free} B left.', { rate: number(rate), size, free });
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
  const title = t('Your pick for #{n}', { n: prediction?.height ?? nextIndex });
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
    : blockIndex != null ? t('Confirmed in block #{n}', { n: blockIndex })
    : selection?.reason ? t('Outside the proposal for #{n}', { n: nextIndex }) : t('Proposed for block #{n}', { n: nextIndex });
  return <div className="payment-status">
    <div role="status" aria-atomic="true">
      <strong>{heading}</strong>
      {valid ? <>
        {selection && <p>{reason(selection)}</p>}
        {lastWait && <p>{t('Left out of #{n}.', { n: lastWait.height })} {reason(lastWait.selection)}</p>}
      </> : <p>{t('New payments cannot be confirmed until the chain is valid.')}</p>}
    </div>
    {valid && <LinkedPayments group={payment.group} selected={payment.txid} />}
    {valid && decided && <div ref={result} className="payment-verdict" role="status" tabIndex={-1}>
      {title} · {pick(prediction.included)} · <b>{prediction.included === (blockIndex === prediction.height) ? t('Correct') : t('Not quite')}</b>
    </div>}
    {valid && !decided && blockIndex == null && onPredict && <div className="payment-prediction" role="group" aria-label={title}>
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
