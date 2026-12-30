import { TxPath } from './TxPath';
import { useEffect, useRef, useState } from 'react';
import { t } from '../../i18n.js';
import { formatAmount, localDecimal } from './blockView';
import './cardKit.css';
import { hint, term } from '../../lib/hints/stepped';
import { useFold } from './useFold';
import './BlockTransactions.css';

// The transactions of the shown block, a part of its card (web/DESIGN.md, "Card grid").
// One line each; a click opens one in place.
// transactions:  describeTx() views of the block, in block order
// editedTx:      indices of transactions changed after mining
// onOpenDetails(view) opens scripts, raw bytes and the explanation of one transaction

const coins = value => (Number.isFinite(value) ? localDecimal(value.toFixed(8)) : '');
const coinCount = count => count === 1 ? t('1 coin') : t('{count} coins', { count });


function summary(tx) {
  if (tx.coinbase) {
    // Only the default tag is copy; a signed coinbase carries the miner’s name.
    if (tx.memo === 'Mining Reward' && !tx.outputs?.some(output => output.kind === 'commitment')) return t('Mining Reward');
    return tx.memo ?? t('new coins');
  }
  const parts = [coinCount(tx.inputs.length)];
  if (tx.change > 0) parts.push(t('{amount} change', { amount: formatAmount(tx.change) }));
  if (tx.fee != null) parts.push(t('{amount} fee', { amount: formatAmount(tx.fee) }));
  return parts.join(' · ');
}

function outputLabel(output) {
  const parts = [output.kind === 'memo' ? t('Memo') : output.owner ?? t('Unknown')];
  if (output.kind === 'change') parts.push(t('change'));
  if (output.spent) parts.push(output.spentIn != null ? t('spent in #{n}', { n: output.spentIn }) : t('spent'));
  return parts.join(' · ');
}

function Flow({ tx }) {
  return (
    <div className="block-tx-flow">
      <div className="block-tx-side">
        <span className="block-tx-label" {...term('block.tx-in')}>{t('In')}</span>
        {tx.coinbase
          ? <span className="block-tx-coin"><span>{t('Coinbase · new coins')}</span></span>
          : tx.inputs.map((input, i) => (
            <span key={i} className="block-tx-coin">
              <span>{input.owner ?? t('Unknown')}{input.blockIndex != null ? t(' · from #{n}', { n: input.blockIndex }) : ''}</span>
              <b>{input.value == null ? t('missing') : coins(input.value)}</b>
            </span>
          ))}
      </div>
      <div className="block-tx-side">
        <span className="block-tx-label" {...term('block.tx-out')}>{t('Out')}</span>
        {tx.outputs.map(output => (
          <span key={output.index} className="block-tx-coin">
            <span>{outputLabel(output)}</span>
            <b>{coins(output.value)}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

function Detail({ tx, still, onProve, onOpen }) {
  return (
    <div className="block-tx-detail" ref={useFold(still)}>
      <Flow tx={tx} />
      <div className="block-tx-id"><span className="block-tx-label" {...term('block.txid')}>{t('TXID')}</span><code>{tx.txid}</code></div>
      {onProve && <button type="button" className="block-tx-more" {...hint('block.tx-proof')} onClick={onProve}>{t('Prove inclusion in Chain lab')}</button>}
      <button type="button" className="block-tx-more" {...hint('block.tx-raw')} onClick={onOpen}>{t('Scripts, signature and raw bytes')}</button>
    </div>
  );
}

export function BlockTransactions({ issue, headingRef, people, onInspect, transactions = [], onOpenDetails, onProve, editedTx = [],
  focusPayment, onFocused }) {
  const [openId, setOpenId] = useState(null);
  const target = useRef(null);
  const requested = focusPayment ? transactions.findIndex(tx => tx.txid === focusPayment.txid) : -1;
  // The dialog and this list can finish loading separately. Only the mounted
  // row can take focus. Consume the request once, so a new block never steals it.
  useEffect(() => {
    if (!focusPayment) return;
    const frame = requestAnimationFrame(() => {
      if (target.current) {
        setOpenId(requested);
        target.current.focus({ preventScroll: true });
        target.current.closest('li').scrollIntoView?.({ block: 'center', behavior: 'instant' });
      }
      onFocused(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [focusPayment, requested, onFocused]);
  const title = t('Transactions');
  return (
    <section className="block-tx" aria-label={title}>
      <div className="block-tx-head">
        <h3 ref={headingRef} tabIndex={-1} className="card-kit-title" {...term('block.transactions')}>{title}</h3>
        <span className="card-kit-pill is-none">{transactions.length}</span>
      </div>
      <ul className="block-tx-list" aria-label={title}>
        {transactions.map((tx, i) => {
          const open = (requested < 0 ? openId : requested) === i;
          const edited = editedTx.includes(i);
          return (
            <li key={i} className={`block-tx-item${open ? ' is-open' : ''}${edited ? ' is-edited' : ''}`}>
              <button type="button" ref={requested === i ? target : null} className="block-tx-row" aria-expanded={open} {...hint('block.tx-row', Boolean(tx.coinbase))} onClick={e => {
                if (!open && !edited) onInspect?.(tx, e.currentTarget);
                setOpenId(open ? null : i);
              }}>
                <b><TxPath tx={tx} people={people} /></b>
                <small>{issue?.txIndex === i ? issue.reason === 'signature' ? t('Invalid signature') : t('Invalid transaction')
                  : edited ? t('edited after mining') : summary(tx)}</small>
                <span className="block-tx-amt">{formatAmount(tx.amount)}</span>
              </button>
              {open && <Detail tx={tx} still={requested === i} onProve={onProve && (() => onProve(i))} onOpen={() => onOpenDetails?.(tx)} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
