import { t } from '../../i18n.js';
import { hint } from '../../lib/hints/payment';
import { CloseButton } from '../CloseButton';
import { formatAmount, personName } from './blockView';
import './FollowedPayment.css';

export default function FollowedPayment({ payment, onOpen, onStop, openRef }) {
  const { transaction, blockIndex, valid, missing } = payment;
  const status = !valid ? t('Not valid') : blockIndex != null ? t('Confirmed in block #{n}', { n: blockIndex })
    : payment.selection?.reason ? t('Still waiting') : t('Proposed for block #{n}', { n: payment.nextIndex });
  return <div className="follow-payment">
    {missing ? <span role="status">{t('The original payment changed. Its ID no longer matches.')}</span>
      : <button ref={openRef} className="follow-payment-open" type="button" onClick={onOpen} {...hint('open')}>
          <span>{t('Following')} · {formatAmount(transaction.amount)} → {personName(transaction.to)}</span>
          <b role="status">{status}</b>
        </button>}
    <CloseButton aria-label={t('Stop following this payment')} {...hint('stop')} onClick={onStop} />
  </div>;
}
