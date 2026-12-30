import { TxPath } from './TxPath';
import { lazy, Suspense, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { STACKED } from '../../hooks/media.js';
import { late } from './lateMotion';
import { visibleBox } from './motion';
import { locale, t } from '../../i18n.js';
import { DEFAULT_FEE_RATE, FEE_RATES, validPaymentAmount } from '../../lib/blockchain';
import { DEFAULT_COIN_NAME } from '../../lib/coinName';
import { MAX_MEMO_BYTES } from '../../lib/tx/script';
import { CoachMark } from './CoachMark';
import { RepeatToggle } from './RepeatToggle';
import { ChevronIcon, ReplayIcon } from './blockParts';
import { formatAmount, personName } from './blockView';
import './cardKit.css';
import { hint, term } from '../../lib/hints';
import './MempoolCard.css';

const FollowedPayment = lazy(() => import('./FollowedPayment'));

// Mempool card (web/DESIGN.md, "Card grid" and "Interaction patterns"). "New
// transaction" sits in the header
// as the tinted second invitation and opens the form in place at the top of the card.
/**
 * @import { Transaction } from '../../lib/blockchain'
 * @import { WaitReason } from '../../lib/blockTemplate'
 * @import { Coins } from '../../lib/money'
 * @import { FollowedPayment as Payment } from '../../lib/paymentJourney'
 * @import { PublicKey } from '../../lib/secp256k1'
 * @import { TxView } from '../../lib/tx/describe'
 * @import { Session, Snapshot } from '../../lib/workbenchSession'
 * A row, with names already resolved. `tx` is what opens its details. `waits` says why it has no room in the next
 * block: 'full', 'parent' (its parent waits) or 'invalid' (an edit orphaned it).
 * @typedef {{ id?: string, tx?: Transaction | TxView, from: string, to: string, amount: Coins, reference?: string, inputs?: number,
 *   change?: Coins, fee?: Coins, size?: number, rate?: number | null, waits?: WaitReason | null }} Row
 * A choice for From and To. A wallet is known by its public key: its name can change and then belong to another one.
 * @typedef {{ publicKey: PublicKey, name: string }} Wallet
 * `transactions` are in the order the next block's miner takes them and `space` is that block's room for payments.
 * `reward` (with the fees) is shown on the coinbase line. `mining`: a new block is being mined and its candidate takes
 * what fits; `remining` is the historical block being mined again. `settled` is the block of a receipt.
 * @typedef {{ transactions: Row[], participants: readonly Wallet[], nextIndex: number, coinName: string, reward: number,
 *   space: { bytes: number, capacity: number, included: number, total: number } | null, showSpace: boolean,
 *   mining: boolean, remining: number | null, paused: boolean, onExplain: (() => void) | null, people: object[], traced: string | null,
 *   followed: { payment: Payment, openRef: import('react').Ref<HTMLButtonElement>, onOpen: () => void, onStop: () => unknown } | null,
 *   onCreateTransaction: Session['actions']['createTransaction'], onPreviewTransaction: Snapshot['previewTransaction'],
 *   onOpenTransaction: (tx: Transaction | TxView, origin: { node: Element, box: object | null }) => void,
 *   autoTransact: boolean, onAutoTransact: Session['actions']['setAutoTransact'], newTxGlow: boolean, firstPaymentReady: boolean,
 *   coach: import('./CoachMark').Coach | null, settled?: number | null, replay?: (() => void) | null,
 *   queue?: Pick<MempoolProps, 'transactions' | 'space'> }} MempoolProps
 * `queue` is what waits, also behind a receipt. Only free play passes it: there the card keeps its height on a phone.
 */

// With the cards one below the other, every line of this one has its place (MempoolCard.css): a block that takes
// its payments along moves no wallet. Five payments show, and one line below them says how many more there are.
/** The first five and always those the visitor cares about, in the order of the queue. @type {(rows: Row[], own: (row: Row) => unknown) => Row[]} */
function firstFive(rows, own) {
  let room = 5 - rows.filter(own).length;
  return rows.filter(row => own(row) || room-- > 0);
}

const coinCount = count => count === 1 ? t('1 coin') : t('{count} coins', { count });
const formatBytes = bytes => `${bytes.toLocaleString(locale())} B`;
const decimal = text => locale() === 'de' ? text.replace('.', ',') : text;
const amountText = value => decimal(formatAmount(value));
// Satoshis per byte: whole numbers from 10 on, one decimal below.
function formatRate(rate) {
  if (typeof rate !== 'number' || !Number.isFinite(rate)) return '';
  return `${rate >= 10 ? Math.round(rate) : decimal(rate.toFixed(1).replace(/\.0$/, ''))} sat/B`;
}
function rateLabel(rate) {
  if (rate === FEE_RATES[0]) return t('low');
  if (rate === FEE_RATES[1]) return t('normal');
  if (rate === FEE_RATES[2]) return t('high');
}
function waitLabel(reason) {
  if (reason === 'full') return t('waits · block full');
  if (reason === 'parent') return t('waits for another payment');
  if (reason === 'invalid') return t('invalid after an edit');
}
// Payments that do not show. They wait when the next block has no room for any of them, or was found without them.
function moreLabel(rest, settled) {
  const count = rest.length;
  if (settled || rest.every(tx => tx.waits)) return count === 1 ? t('1 more waiting') : t('{count} more waiting', { count });
  return count === 1 ? t('1 more') : t('{count} more', { count });
}
// The parts of a row, each with its own word, for a reader that hears them in one go.
function rowName(tx) {
  const [from, to, amount] = [personName(tx.from), personName(tx.to), formatAmount(tx.amount)];
  return tx.reference ? t('Details of {p0} to {p1}, {p2}, reference: {p3}', { p0: from, p1: to, p2: amount, p3: tx.reference })
    : t('Details of {p0} to {p1}, {p2}', { p0: from, p1: to, p2: amount });
}

// What the form will spend, before anything is signed.
function SpendPreview({ plan, to }) {
  const previous = useRef(null);
  const fee = useRef(null);
  const change = useRef(null);
  useLayoutEffect(() => {
    late(fee.current, moves => moves.previewRate(previous.current, plan, fee.current, change.current));
    previous.current = plan;
  }, [plan]);
  if (!plan) return null;
  const total = plan.coins.reduce((sum, coin) => sum + coin.value, 0);
  return (
    <p className="card-kit-t3 mempool-card-preview" role="status">
      {t('Spends {coins} ({total}) · {amount} to {recipient} · {change} change · {fee} fee', {
        coins: coinCount(plan.coins.length), total: amountText(total / 1e8), amount: amountText(plan.amount / 1e8),
        recipient: to,
        change: <span ref={change}>{amountText(plan.change / 1e8)}</span>,
        fee: <span ref={fee}>{amountText(plan.fee / 1e8)}</span>
      })}
      {plan.size ? t(' (about {size} at {rate})', { size: formatBytes(plan.size), rate: formatRate(plan.feeRate) }) : ''}
    </p>
  );
}

// One line under a pending transaction: where its value goes.
function spendSummary(tx) {
  if (tx.inputs === undefined) return null;
  const parts = [coinCount(tx.inputs)];
  if (tx.change > 0) parts.push(t('{amount} change', { amount: amountText(tx.change) }));
  if (tx.fee != null) parts.push(t('{amount} fee', { amount: amountText(tx.fee) }));
  if (tx.size) parts.push(formatBytes(tx.size));
  if (tx.rate != null) parts.push(formatRate(tx.rate));
  return parts.join(' · ');
}

const PlusIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2v8M2 6h8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
);

// The session returns English errors. Translate at render time so a language change keeps the draft.
function transactionError(error) {
  switch (error) {
    case 'wallets': return t('Choose a sender and a recipient.');
    case 'same':
    case 'Sender and recipient must be different wallets.':
      return t('Sender and recipient must be different wallets.');
    case 'amount': return t('Enter an amount greater than 0.');
    case 'failed': return t('The transaction could not be added. Try again.');
    case 'Wait for mining to finish or stop it first.':
      return t('Wait for mining to finish or stop it first.');
    case 'Amount must be greater than zero with up to 8 decimal places.':
      return t('Amount must be greater than zero with up to 8 decimal places.');
    case 'Fee must be zero or more with up to 8 decimal places.':
      return t('Fee must be zero or more with up to 8 decimal places.');
    case 'Fee rate must be zero or more satoshis per byte.':
      return t('Fee rate must be zero or more satoshis per byte.');
    case 'Sender or recipient not found. Choose an existing wallet.':
      return t('Sender or recipient not found. Choose an existing wallet.');
    case 'Transaction rejected: missing-input': return t('Transaction rejected: missing-input');
    case 'Transaction rejected: double-spend': return t('Transaction rejected: double-spend');
    case 'Transaction rejected: signature': return t('Transaction rejected: signature');
    case 'Transaction rejected: overspend': return t('Transaction rejected: overspend');
    case 'Transaction rejected: too-large': return t('This payment needs too many small coins to fit into a block. Send a smaller amount.');
  }
  const funds = error.match(/^Insufficient funds\. Balance: (.+), Required: (.+)$/);
  if (funds) return t('Insufficient funds. Balance: {balance}, Required: {required}', { balance: decimal(funds[1]), required: decimal(funds[2]) });
  if (/^Reference must fit in \d+ bytes$/.test(error)) return t('Reference must fit in {max} bytes', { max: MAX_MEMO_BYTES });
  return error;
}

/** @param {{ wallets: { id: PublicKey, name: string }[], coinName: string, onCreate: MempoolProps['onCreateTransaction'],
 *   onPreview: MempoolProps['onPreviewTransaction'], onClose, beforeReward: boolean, leaving }} props */
function NewTransactionForm({ wallets, coinName, onCreate, onPreview, onClose, beforeReward, leaving }) {
  // Names can be reused while the form is open. Resolve both choices from the current snapshot.
  const [sender, setSender] = useState(/** @type {PublicKey | ''} */ (''));
  const [recipient, setRecipient] = useState(/** @type {PublicKey | ''} */ (''));
  const from = wallets.find(w => w.id === sender)?.name ?? '';
  const to = wallets.find(w => w.id === recipient)?.name ?? '';
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [feeRate, setFeeRate] = useState(DEFAULT_FEE_RATE);
  const [submitted, setSubmitted] = useState(false);
  const [rejection, setRejection] = useState(null);
  const id = useId();
  const value = Number(amount.trim());
  const memo = reference.trim();
  const amountError = !Number.isFinite(value) || value <= 0 ? 'amount'
    : !/^\d*(?:\.\d{0,8})?$/.test(amount.trim()) || !validPaymentAmount(value)
      ? 'Amount must be greater than zero with up to 8 decimal places.' : null;
  const longMemo = memo && new TextEncoder().encode(memo).length > MAX_MEMO_BYTES;
  const plan = leaving ? leaving.plan : !beforeReward && from && to && from !== to && !amountError && !longMemo
    ? onPreview?.(from, value, feeRate, memo) : null;

  function problem(showMissing) {
    if (beforeReward) return null;
    if (showMissing && (!from || !to)) return { field: !from ? 'from' : 'to', error: 'wallets' };
    if (from && from === to) return { field: 'to', error: 'same' };
    if (amountError && (showMissing || (amount.trim() && amountError !== 'amount'))) return { field: 'amount', error: amountError };
    if (longMemo) return { field: 'reference', error: `Reference must fit in ${MAX_MEMO_BYTES} bytes` };
    if (plan && !plan.funded) return { field: 'amount', balance: plan.balance };
    return null;
  }
  const issue = problem(submitted) ?? rejection;
  const submit = event => {
    event.preventDefault();
    if (beforeReward || leaving) return;
    setSubmitted(true);
    const field = problem(true)?.field;
    if (field) return event.currentTarget.elements.namedItem(field).focus();
    const result = onCreate?.(from, to, value, memo, feeRate);
    if (result?.ok === true) return onClose(result.tx, plan);
    const error = result?.error || 'failed';
    const target = error.startsWith('Insufficient funds.') || error === 'Transaction rejected: too-large' ? 'amount' : null;
    setRejection({ field: target, error });
    if (target) event.currentTarget.elements.namedItem(target).focus();
  };
  const edit = setter => event => { setter(event.target.value); setRejection(null); };
  const input = name => ({
    name, id: `${id}-${name}`, 'aria-invalid': issue?.field === name,
    'aria-describedby': issue?.field === name ? id : undefined
  });
  const feedback = name => issue?.field === name && (
    <p id={id} className="card-kit-error" role="alert">{issue.balance != null
      ? t('Not enough coins for amount plus fee: this wallet has {balance}.', { balance: amountText(issue.balance / 1e8) })
      : transactionError(issue.error)}</p>
  );
  const choose = (/** @type {'from' | 'to'} */ name, label, value, setter) => (
    <div className="card-kit-field">
      <label className="card-kit-field"><span {...term(`mempool.${name}`)}>{label}</span>
        <select {...input(name)} className="card-kit-select" value={value}
          onChange={edit(selected => setter(wallets.find(w => w.name === selected)?.id ?? ''))}>
          <option value="">{t('Choose…')}</option>
          {wallets.map(w => <option key={w.id} value={w.name}>{w.name}</option>)}
        </select>
      </label>
      {feedback(name)}
    </div>
  );
  return (
    <form inert={!!leaving} id="mempool-card-form" className="card-kit-form mempool-card-form" onSubmit={submit} aria-label={t('New transaction')} noValidate
      onKeyDown={event => { if (event.key === 'Escape') onClose(); }}>
      {beforeReward && <p className="mempool-first" role="status">
        {t('No coins yet. The first reward goes to a wallet when block #1 is mined.')} <button type="button" className="card-kit-btn"
          onClick={() => document.querySelector('.next-block .btn-primary')?.focus()}>{t('Go to mining')}</button>
      </p>}
      <div className="mempool-card-fields">
        {choose('from', t('From'), from, setSender)}
        {choose('to', t('To'), to, setRecipient)}
        <div className="card-kit-field">
          <label htmlFor={`${id}-amount`} {...term('mempool.amount')}>{t('Amount ({coinName})', { coinName })}</label>
          <input {...input('amount')} className="card-kit-input is-mono" inputMode="decimal" placeholder={t('0.25')} value={decimal(amount)}
            onChange={edit(text => setAmount(locale() === 'de' ? text.replace(',', '.') : text))} />
          {feedback('amount')}
        </div>
        <div className="card-kit-field mempool-card-ref">
          <label htmlFor={`${id}-reference`} {...term('mempool.reference')}>{t('Reference')}</label>
          <input {...input('reference')} className="card-kit-input" placeholder={t('Coffee (optional)')} value={reference} maxLength={64} onChange={edit(setReference)} />
          {feedback('reference')}
        </div>
        <label className="card-kit-field mempool-card-rate"><span {...term('mempool.fee-rate')}>{t('Fee rate')}</span>
          <select className="card-kit-select" value={feeRate} onChange={edit(rate => setFeeRate(Number(rate)))}>
            {FEE_RATES.map(rate => <option key={rate} value={rate}>{rate} sat/B · {rateLabel(rate)}</option>)}
          </select>
        </label>
      </div>
      {!issue && <SpendPreview plan={plan} to={to} />}
      {feedback(null)}
      <div className="card-kit-form-actions">
        <button type="submit" disabled={beforeReward} className="card-kit-btn" {...hint('mempool.add')}>{t('Add to mempool')}</button>
        <button type="button" className="card-kit-btn is-ghost" onClick={() => onClose()}>{t('Cancel')}</button>
        <span className="card-kit-t3 mempool-card-form-hint">{t('The payment waits here until a block has room. Higher fee rates get priority.')}</span>
      </div>
    </form>
  );
}

// The next block's room for payments, filled by what fits.
function BlockSpace({ space, nextIndex }) {
  const share = space.capacity > 0 ? Math.min(1, space.bytes / space.capacity) : 0;
  const waiting = space.total - space.included;
  return (
    <div className="mempool-card-space" {...hint('mempool.space')}>
      <span className="mempool-card-space-label">{t('Block space #{nextIndex}', { nextIndex })}</span>
      <span className="mempool-card-space-meter" role="meter" aria-label={t('Block space of #{nextIndex}', { nextIndex })}
        aria-valuemin={0} aria-valuemax={space.capacity} aria-valuenow={space.bytes}><i style={{ width: `${share * 100}%` }} /></span>
      <span className="mempool-card-space-value">{t('{used} of {capacity}', { used: formatBytes(space.bytes), capacity: formatBytes(space.capacity) })}</span>
      <span className="mempool-card-space-counts">{t('{count} pending', { count: space.total })}
        {waiting > 0 && <span className="mempool-card-space-waiting"> · {waiting === 1 ? t('1 waiting') : t('{count} waiting', { count: waiting })}</span>}
      </span>
    </div>
  );
}

/** @param {MempoolProps} props */
export function MempoolCard({ queue, settled, replay, paused, onExplain, followed,
  people, traced,
  transactions = [], space = null, showSpace = true, nextIndex, mining = false, remining = null, participants = [], coinName = DEFAULT_COIN_NAME, reward,
  onCreateTransaction, onPreviewTransaction, onOpenTransaction, autoTransact = false, onAutoTransact, newTxGlow = false, firstPaymentReady = false, coach = null
}) {
  /** @typedef {{ tx: import('../../lib/blockchain').Transaction, plan: ReturnType<import('../../lib/blockchain').Blockchain['planAtRate']>,
   *   play: typeof import('./moves').paymentMotion }} Leaving  A sent form while it folds away. */
  const [{ open, key, leaving }, setForm] = useState(/** @type {{ open: boolean, key: number, leaving?: Leaving | null }} */ ({ open: false, key: 0 }));
  const trigger = useRef(null);
  const arrivalRow = useRef(null);
  const stop = useRef(null);
  const tracking = followed?.payment.txid;
  useLayoutEffect(() => {
    const play = stop.current;
    stop.current = null;
    if (!tracking) return play?.();
  }, [tracking]);
  const demoRecapId = useId();
  const stateId = useId();
  const stacked = useSyncExternalStore(...STACKED);
  const steady = queue && stacked;
  const [all, setAll] = useState(false);
  const [sent, setSent] = useState(null);
  const closeForm = (tx, plan) => {
    if (tx) setSent(tx);
    // Only a successful manual submission has an arrival. Keep its now inert
    // form for the fold, including the preview from before the coins were spent.
    const arrival = tx && !settled ? late(trigger.current, moves => ({ tx, plan, play: moves.paymentMotion })) : null;
    setForm({ open: false, key, leaving: arrival });
    trigger.current?.focus({ preventScroll: !!arrival });
  };
  useLayoutEffect(() => {
    if (!leaving) return;
    return leaving.play(trigger.current.closest('.mempool-card'), arrivalRow.current, () => setForm({ open: false, key }));
  }, [leaving, key]);
  const wallets = participants.map(p => typeof p === 'string' ? { id: p, name: p }
    : { id: p.publicKey ?? /** @type {PublicKey} a fixed wallet without a key keeps its name */ (p.name), name: p.name });
  const pending = transactions.length;
  const suggestFollowing = pending > 0 && onOpenTransaction && !settled && !paused && !open &&
    !firstPaymentReady && coach?.target !== 'workbench.new-transaction';
  const suggestion = suggestFollowing && !steady && <p className="mempool-card-follow-hint">{t('Select a payment to follow it into a block.')}</p>;
  const beforeReward = nextIndex === 1 && pending === 0;
  const selecting = mining;
  const hasState = !settled && !paused;
  const included = space?.included ?? transactions.filter(tx => !tx.waits).length;
  // A receipt has six payments at most, and the coinbase leaves its place to the sixth.
  const shown = steady && !all && !settled ? firstFive(transactions, row => row.tx && (row.tx === sent || row.id === tracking)) : transactions;
  const rest = settled ? queue?.transactions ?? [] : transactions.filter(tx => !shown.includes(tx));
  const room = steady ? queue.space : pending > 0 && space;
  return (
    <section className={`card-kit mempool-card${selecting ? ' is-mining' : ''}${steady ? all ? ' is-steady is-all' : ' is-steady' : ''}`} aria-label={t('Mempool')}>
      <div className="card-kit-head">
        <h2 className="card-kit-title" {...term('mempool.title')}>{t('Mempool')}</h2>
        {replay && <button className="wallet-replay" type="button" aria-label={t('Replay transaction flow')} title={t('Replay transaction flow')} onClick={replay}><ReplayIcon /></button>}
        {settled ? <span className="card-kit-pill">{t('Confirmed in #')}{settled}</span> : pending > 0
          ? <span className={`card-kit-pill ${selecting ? 'is-live' : 'is-pending'}`}><i aria-hidden="true" />{selecting
            ? t('{included} in #{nextIndex}', { included, nextIndex })
            : t('{count} pending', { count: pending })}</span>
          : <span className="card-kit-pill is-none">{t('Empty')}</span>}
        <span className="card-kit-aside mempool-card-aside">{selecting ? t('candidate #{nextIndex}', { nextIndex })
          : remining !== null ? t('waiting during re-mine #{remining}', { remining })
          : paused ? t('Mining paused')
          : space && space.included < space.total
            ? space.included === 1 ? t('1 of {total} fit into #{nextIndex}', { total: space.total, nextIndex })
              : t('{included} of {total} fit into #{nextIndex}', { included: space.included, total: space.total, nextIndex })
            : t('goes into #{nextIndex}', { nextIndex })}</span>
        <div className="mempool-card-action" role="group" aria-label={t('Transaction controls')}>
          <CoachMark target="workbench.new-transaction" coach={coach} className="mempool-card-coach">
            <button ref={trigger} type="button" className={`btn-tinted${open ? ' is-open' : newTxGlow ? '' : ' is-quiet'}`}
              aria-label={t('New transaction')} aria-expanded={open ? 'true' : 'false'} aria-controls={open ? 'mempool-card-form' : undefined}
              aria-describedby={firstPaymentReady ? demoRecapId : undefined}
              {...hint('mempool.new')} onClick={() => setForm({ open: !open, key: key + 1 })}>
              <PlusIcon />{t('Transaction')}
            </button>
          </CoachMark>
          <RepeatToggle name={t('Auto-transact')} pressed={autoTransact} onToggle={onAutoTransact} hint={hint('mempool.auto', autoTransact)} />
        </div>
      </div>
      {/* The hint stays until the followed payment takes its place: the list below moves once. */}
      {followed ? <Suspense fallback={<div data-loading>{suggestion}</div>}><FollowedPayment {...followed}
        onStop={() => {
          stop.current = late(trigger.current, moves => moves.prepareStop(trigger.current.closest('.mempool-card')));
          followed.onStop();
          trigger.current.focus({ preventScroll: !!stop.current });
        }} /></Suspense>
        : suggestion}
      {firstPaymentReady && <p id={demoRecapId} className="mempool-card-demo-recap">
        {t('Block #1 is on the chain. The winner earned coins and sent them to the other wallets. Those payments are waiting for the next block. You can queue your own payment now.')}
      </p>}
      {(open || leaving) && <NewTransactionForm key={key} leaving={leaving} beforeReward={beforeReward} wallets={wallets} coinName={coinName} onCreate={onCreateTransaction} onPreview={onPreviewTransaction} onClose={closeForm} />}
      {paused && !settled && <p className="mempool-card-demo-recap">
        {t('New payments cannot be confirmed until the chain is valid.')} <button type="button" className="card-kit-link" onClick={onExplain}>{t('Why?')}</button>
      </p>}
      {!paused && showSpace && room && <BlockSpace space={room} nextIndex={nextIndex} />}
      <ul className="mempool-card-list" aria-label={settled ? t('Confirmed transactions') : t('Pending transactions')}>
        {pending === 0 && !(open && beforeReward) && (
          <li className="card-kit-empty mempool-card-empty">{nextIndex === 1 ? <>
            <b>{t('No funds yet')}</b>
            <small>{t('Mine block #1 first. The winner gets the reward. Send coins from their wallet.')}</small>
          </> : <>
            {t('No transactions waiting.')}
            {!paused && <small>{t('Add one with + Transaction, or mine #{nextIndex} with only its coinbase.', { nextIndex })}</small>}
          </>}</li>
        )}
        {shown.map((tx, i) => (
          <li ref={leaving && tx.tx === leaving.tx ? arrivalRow : null}
            data-linked={traced === tx.to || undefined} data-txid={tx.id} key={tx.id ?? i} className={`mempool-card-tx${tx.reference === 'Demo distribution' ? ' is-demo' : ''}${selecting && !tx.waits ? ' is-mining' : ''}${tx.waits ? ' is-waiting' : ''}`}>
            <span className="mempool-card-what">
              {onOpenTransaction && tx.tx
                ? <button type="button" className="mempool-card-open" aria-current={tx.id && tx.id === followed?.payment.txid ? 'true' : undefined}
                    aria-label={rowName(tx)} aria-describedby={hasState ? `${stateId}-${i}` : undefined}
                    {...hint(settled ? 'mempool.receipt' : 'mempool.tx')} onClick={event => {
                      const node = event.currentTarget.closest('li').querySelector('.mempool-card-amt');
                      onOpenTransaction(tx.tx, { node, box: visibleBox(node) });
                    }}>
                    <b><TxPath tx={tx} people={people} /></b>
                  </button>
                : <b><TxPath tx={tx} people={people} /></b>}
              {tx.reference ? <small className="tx-reference">{tx.reference}</small> : null}
              {spendSummary(tx) && <small className="mempool-card-spend" title={spendSummary(tx)}>
                <span className="tx-full">{spendSummary(tx)}</span>
                {tx.rate != null && <span className="tx-short">{coinCount(tx.inputs)} · {formatRate(tx.rate)}</span>}
              </small>}
            </span>
            {tx.waits ? <span id={`${stateId}-${i}`} className={`mempool-card-state is-${tx.waits}`} {...hint('mempool.wait', tx.waits)}><i aria-hidden="true" />{waitLabel(tx.waits)}</span>
              : hasState && <span id={`${stateId}-${i}`} className={`mempool-card-state is-${selecting ? 'live' : 'next'}`}><i aria-hidden="true" />
                {selecting ? t('being mined into #{n}', { n: nextIndex }) : t('goes into #{nextIndex}', { nextIndex })}</span>}
            <span className="mempool-card-amt">{formatAmount(tx.amount)}</span>
          </li>
        ))}
        {steady && <li className="mempool-card-more">{all || rest.length
          ? <button type="button" className="card-kit-link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('Show fewer') : moreLabel(rest, settled)}<ChevronIcon /></button>
          : suggestFollowing && !followed && t('Tap a payment to follow it.')}</li>}
        {!settled && !paused && <li className="mempool-card-tx is-coinbase">
          <span className="mempool-card-what"><b {...term('mempool.coinbase')}><TxPath future /></b><small><span className="tx-full">{t('added when #{n} is mined', { n: nextIndex })}</span><span className="tx-short">{t('in #')}{nextIndex}</span></small></span>
          <span className="mempool-card-amt">{reward != null ? formatAmount(reward) : ''}</span>
        </li>}
      </ul>
    </section>
  );
}
