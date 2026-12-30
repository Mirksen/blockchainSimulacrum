import { lazy, Suspense, useState } from 'react';
import { locale, t } from '../../i18n.js';
import { meetsTarget } from '../../../../shared/bitcoin-block.mjs';
import { CoachMark } from './CoachMark';
import { formatAmount, formatInterval, isBrokenStatus, issueText, localDecimal, personName, statusKind, statusLabel, zerosOf } from './blockView';
import { Avatar, CheckIcon, CopyButton } from './blockParts';
import './cardKit.css';
import { hint, term } from '../../lib/hints/stepped';
import './SelectedBlockCard.css';
import './InspectorDetails.css';

// Keep the course artwork outside the initial workbench bundle.
const SealDisc = lazy(() => import('../SealDisc'));

function HashPrint({ hash }) {
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
  return <span className="selected-block-print" aria-hidden="true">
    <Suspense fallback={null}><SealDisc hash={hash} /></Suspense>
  </span>;
}

// Block card (web/DESIGN.md, "Card grid"): the newest block, or the block held by a click
// on the chain. Presentational: the parent passes the block as a view model with names
// already resolved, its check from `inspectBlocks()` and the stored hash of its
// predecessor. Its transactions come in as children.
//
// block:  { index, hash, previousHash, nonce, bits, difficulty, isNewest?, miner?,
//           volume, fees, time, seconds?, tries?, reward?, txRoot?, transactions: [{ from, to, amount, reference?, spentIn? }] }
//         (`from: null` is the coinbase; `spentIn` is the block that spends its first output)
// status: inspectBlocks() entry { status, storedHash?, computedHash?, linkIntact? }
//         or just the status string; missing means 'valid'
// edit:   tamperedEdits entry { txIndex, from, to } for this block (or a list), null when unchanged

// Prefer breaking the hash in the middle, with extra wrap points on narrow screens.
function FullHash({ hash, struck = false }) {
  if (!hash) return <span className="card-kit-mono card-kit-t3">{t('none')}</span>;
  // A struck (no longer valid) hash shows no highlighted zeros.
  const zeros = struck ? 0 : zerosOf(hash);
  const half = Math.ceil(hash.length / 2);
  const part = (from, to) => {
    const lead = Math.max(0, Math.min(zeros, to) - from);
    return <span>{lead > 0 && <span className="card-kit-zero">{hash.slice(from, from + lead)}</span>}{hash.slice(from + lead, to)}</span>;
  };
  const body = <>{part(0, half)}<wbr />{part(half, hash.length)}</>;
  return <span className="selected-block-hash">{struck ? <s>{body}</s> : body}</span>;
}

const ExternalIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5h5v5M9.5 2.5L3 9" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
const PenIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 10l1-3 5.5-5.5 2 2L5 9z" stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinejoin="round" /></svg>
);
const UndoIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 7a4 4 0 1 0 1.2-2.9M2.5 2v2.3h2.3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

const txLabel = tx => `${personName(tx.from ?? 'Coinbase')} → ${personName(tx.to ?? 'Unknown')}`;
const MAX_MONEY = 21000000;

// Today's blocks need only the time. An older block, such as Genesis, also needs its date.
function minedAt(seconds) {
  const time = new Date(seconds * 1000);
  return time.toDateString() === new Date().toDateString() ? time.toLocaleTimeString(locale())
    : time.toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
}

// What an edit of this transaction will do, before the learner makes it.
function editConsequence(tx) {
  if (tx?.from != null) return t('Signed by its sender: any change breaks the signature, and re-mining cannot fix that.');
  if (tx?.spentIn != null) return t('Block #{n} spends this coin. Your edit changes its ID, so block #{n} no longer finds it. Only Undo fixes that.', { n: tx.spentIn });
  if (tx?.spentIn === null) return t('Waiting payments already spend this reward. Your edit changes its ID, so they become invalid until you undo it.');
  return t('This mining reward is still unspent. You can reduce it and re-mine the block because the coinbase needs no sender signature. Claiming more than the new coins plus fees is invalid.');
}

// Keep only the reason in state so an open alert follows a language switch.
const errors = {
  transaction: () => t('Choose a transaction to change.'),
  amount: () => t('Enter an amount, for example 2.00.'),
  negative: () => t('Enter an amount of 0 or more.'),
  supply: () => t('Enter no more than 21,000,000 coins, Bitcoin’s limit for a single amount.'),
  precision: () => t('Use at most 8 decimal places. One satoshi is the smallest unit.'),
  unchanged: () => t('That is the current amount. Enter a different one.')
};

function TamperEditor({ block, onSubmit, onCancel }) {
  const transactions = block.transactions;
  const [txIndex, setTxIndex] = useState('0');
  const [amount, setAmount] = useState(() => String(transactions[0]?.amount ?? ''));
  const [error, setError] = useState('');
  const pickTx = value => {
    setTxIndex(value);
    setAmount(String(transactions[Number(value)]?.amount ?? ''));
    setError('');
  };
  const submit = event => {
    event.preventDefault();
    const tx = transactions[Number(txIndex)];
    const trimmed = amount.trim();
    const value = Number(trimmed);
    if (!tx) return setError('transaction');
    if (!trimmed || !Number.isFinite(value)) return setError('amount');
    if (value < 0) return setError('negative');
    if (value > MAX_MONEY) return setError('supply');
    if (Number(value.toFixed(8)) !== value) return setError('precision');
    if (value === tx.amount) return setError('unchanged');
    onSubmit(Number(txIndex), value);
  };
  const errorId = `selected-block-${block.index}-tamper-error`;
  return (
    <form className="card-kit-form selected-block-editor" onSubmit={submit} aria-label={t('Change a transaction amount in block {n}', { n: block.index })} noValidate>
      <div className="selected-block-editor-fields">
        <label className="card-kit-field">{t('Transaction')}
          <select className="card-kit-select" value={txIndex} onChange={event => pickTx(event.target.value)}>
            {transactions.map((tx, i) => (
              <option key={i} value={String(i)}>{t('tx {n} · {parties} {amount}', { n: i + 1, parties: txLabel(tx), amount: formatAmount(tx.amount) })}</option>
            ))}
          </select>
        </label>
        <label className="card-kit-field">{t('New amount')}
          <input className="card-kit-input is-mono" inputMode="decimal" value={localDecimal(amount)}
            aria-invalid={error ? 'true' : 'false'} aria-describedby={error ? errorId : undefined}
            onChange={event => {
              const draft = event.target.value;
              setAmount(locale() === 'de' ? draft.replace(',', '.') : draft);
              setError('');
            }} />
        </label>
      </div>
      {error && <p className="card-kit-error" role="alert" id={errorId}>{errors[error]()}</p>}
      <div className="card-kit-form-actions">
        <button type="submit" className="card-kit-btn" {...hint('block.change-amount')}>{t('Change amount')}</button>
        <button type="button" className="card-kit-btn is-ghost" onClick={onCancel}>{t('Cancel')}</button>
        <span className="card-kit-t3 selected-block-editor-hint">{editConsequence(transactions[Number(txIndex)])}</span>
      </div>
    </form>
  );
}

function jumpTo(heading) {
  heading.current.focus({ preventScroll: true });
  heading.current.scrollIntoView({ block: 'center' });
}

export function SelectedBlockCard({ checks, evidence, block, status, txHeading, headerHeading, prevHash, edit, onOpenChainLab, onTamper, onUndo, coach = null, children = null }) {
  // The editor belongs to one block; selecting another block closes it.
  const [editorFor, setEditorFor] = useState(null);

  if (!block) {
    return (
      <section className="card-kit selected-block" aria-label="Block">
        <div className="card-kit-head"><h2 className="card-kit-title">Block</h2></div>
        <p className="card-kit-empty">{t('No block selected.')}<small>{t('Select a block in the chain to see its hash, link and transactions.')}</small></p>
      </section>
    );
  }

  const check = typeof status === 'string' ? { status } : (status ?? {});
  const kind = statusKind(check.status);
  // The pill's tone: green when valid, red when broken, amber when built on a broken block.
  const pillClass = kind === 'valid' ? 'is-valid' : isBrokenStatus(kind) ? 'is-err' : 'is-warn';
  const edits = Array.isArray(edit) ? edit : (edit ? [edit] : []);
  const transactions = block.transactions ?? [];
  const difficulty = block.difficulty ?? 0;
  const target = '0'.repeat(difficulty);
  const isGenesis = block.index === 0;
  const linkIntact = isGenesis ? true
    : (prevHash != null ? block.previousHash === prevHash : check.linkIntact !== false);
  const storedHash = check.storedHash ?? block.hash;
  const computedHash = check.computedHash ?? block.hash;
  const currentHashMeetsTarget = kind === 'hash-mismatch' && meetsTarget(computedHash, block.bits);
  const minerName = block.miner ?? null;
  const editorOpen = editorFor === block.index;
  const numberLocale = locale() === 'de' ? 'de-DE' : 'en-US';
  const copyHash = { look: 'card', label: t('Copy hash'), copiedLabel: t('hash copied'), about: hint('block.copy') };
  const remined = t('re-mined after an edit');

  const aside = {
    // An intact block needs no aside: the Miner row names who mined it.
    valid: null,
    'hash-mismatch': [edits.length ? t('edited after mining') : t('content changed'),
      minerName && t('mined by {name}', { name: minerName })].filter(Boolean).join(' · '),
    'link-broken': t('stores an old hash of #{n}', { n: block.index - 1 }),
    'built-on-broken': t('its own link is intact'),
    'signature-invalid': remined,
    'transaction-invalid': remined
  }[kind];

  const hashRow = kind === 'hash-mismatch' ? (
    <>
      <div className="card-kit-kv is-wrap"><dt tabIndex={0} {...term('block.hash-now')}>{t('Hash now')}<HashPrint hash={computedHash} /></dt><dd>
        <FullHash hash={computedHash} /><CopyButton key={`${block.index}:${computedHash}`} text={computedHash} {...copyHash} />
        <span className="card-kit-t3">{t('{count}/{total} zeros', { count: Math.min(zerosOf(computedHash), difficulty), total: difficulty })}</span>
        <span className={currentHashMeetsTarget ? 'card-kit-ok' : 'card-kit-bad'}>
          {currentHashMeetsTarget ? t('Meets mining target') : t('Misses mining target')}
        </span>
        {computedHash !== storedHash && <span className="card-kit-t3">{t('Differs from the stored hash.')}</span>}
      </dd></div>
      <div className="card-kit-kv is-wrap"><dt tabIndex={0} {...term('block.as-mined')}>{t('As mined')}<HashPrint hash={storedHash} /></dt><dd>
        <FullHash hash={storedHash} struck />
        <span className="card-kit-t3">{block.isNewest ? t('the hash stored when it was mined') : t('what #{n} still stores as its previous hash', { n: block.index + 1 })}</span>
      </dd></div>
    </>
  ) : (
    <div className="card-kit-kv"><dt tabIndex={0} {...term('block.hash')}>Hash<HashPrint hash={block.hash} /></dt><dd {...hint('block.hash')}>
      <FullHash hash={block.hash} /><CopyButton key={`${block.index}:${block.hash}`} text={block.hash} {...copyHash} />
    </dd></div>
  );

  const previousRow = (
    <div data-fact="previous" className={`card-kit-kv${linkIntact && !block.anchor ? '' : ' is-wrap'}`}><dt tabIndex={0} {...term('block.previous', isGenesis)}>{t('Previous')}<HashPrint hash={isGenesis ? block.anchor?.hash : block.previousHash} /></dt><dd {...hint('block.previous', isGenesis)}>
      {isGenesis ? (block.anchor
        ? <><FullHash hash={block.anchor.hash} /><span className="card-kit-t3">{t('= Bitcoin block #{height}', { height: block.anchor.height })}</span></>
        : <span className="card-kit-t3">{t('none · Genesis is the first block')}</span>) : linkIntact ? (
        <>
          <FullHash hash={block.previousHash} />
          <span className="card-kit-ok" {...hint('block.link-intact', block.index - 1)}>
            <CheckIcon />= #{block.index - 1}<span className="card-kit-sr">{t(', the hash of the block before, link intact')}</span>
          </span>
        </>
      ) : (
        <>
          <FullHash hash={block.previousHash} struck />
          <span className="card-kit-t3">{t('#{n} is now {hash}', { n: block.index - 1, hash: <FullHash hash={prevHash} /> })}</span>
          <span className="card-kit-bad">{t('link broken')}</span>
        </>
      )}
    </dd></div>
  );

  const nonceRow = kind === 'hash-mismatch' ? null : (
    <div className="card-kit-kv"><dt tabIndex={0} {...term('block.nonce')}>Nonce</dt><dd {...hint('block.nonce')}>
      <span>{Number(block.nonce ?? 0).toLocaleString(numberLocale)}</span>
      <span className="card-kit-t3">{t('· with this number the block’s hash starts with {target}', { target })}</span>
    </dd></div>
  );

  const took = formatInterval(block.seconds);
  const minerFacts = [
    block.signedBy && t('leaderboard name {name}', { name: block.signedBy }),
    took && t('took {time}', { time: took }),
    block.tries == null ? null : Number(block.tries) === 1 ? t('1 try by all miners')
      : t('{n} tries by all miners', { n: Number(block.tries).toLocaleString(numberLocale) }),
    block.reward != null ? t('reward incl. fees {amount}', { amount: formatAmount(block.reward) }) : null
  ].filter(Boolean);
  const minerRow = (
    <div data-fact="miner" className="card-kit-kv"><dt tabIndex={0} {...term('block.miner')}>Miner</dt><dd {...hint('block.miner')}>
      {minerName ? (
        <><Avatar name={minerName} colorKey={block.minerKey} className="card-kit-av is-xs" /><span>{minerName}</span>{minerFacts.length > 0 && <span className="card-kit-t3">· {minerFacts.join(' · ')}</span>}</>
      ) : <span className="card-kit-t3">{isGenesis ? t('none · Genesis was mined once before launch') : t('unknown')}</span>}
    </dd></div>
  );

  const firstEdit = edits[0];
  const editedTx = firstEdit ? transactions[firstEdit.txIndex] : null;
  const lastRow = firstEdit ? (
    <div className="card-kit-kv"><dt tabIndex={0} {...term('block.your-edit')}>{t('Your edit')}</dt><dd>
      <span className="selected-block-edit">{editedTx ? txLabel(editedTx) : t('tx {n}', { n: firstEdit.txIndex + 1 })}{' '}
        <span className="card-kit-t3">{formatAmount(firstEdit.from)}</span> → <b>{formatAmount(firstEdit.to)}</b></span>
      <span className="card-kit-t3">· {t('tx {n} of {total}', { n: firstEdit.txIndex + 1, total: transactions.length })}{edits.length > 1 ? t(' · {n} more', { n: edits.length - 1 }) : ''}</span>
    </dd></div>
  ) : (
    <div className="card-kit-kv"><dt tabIndex={0} {...term('block.merkle-root')}>{t('Merkle root')}</dt><dd {...hint('block.merkle-root')}>
      <FullHash hash={block.txRoot} />
      <span className="card-kit-ok" {...hint('block.tx-count')}>{t('{n} tx', { n: transactions.length })}</span>
    </dd></div>
  );

  const canTamper = !isGenesis && transactions.length > 0 && typeof onTamper === 'function';

  return (
    <section className={`card-kit selected-block is-${kind}`} aria-label={`Block ${block.index}`}>
      <div className="card-kit-head">
        <h2 className="card-kit-title">Block #{block.index}</h2>
        <span className={`card-kit-pill ${pillClass}`} {...hint('block.status', kind)}>{kind === 'valid' ? <CheckIcon /> : <i aria-hidden="true" />}{statusLabel(kind)}</span>
        {aside && <span className="card-kit-aside">{aside}</span>}
      </div>
      {txHeading && headerHeading && <div className="selected-block-jumps">
        {!isGenesis && checks && <button type="button" className="card-kit-btn" aria-expanded={checks.index === block.index}
          onClick={() => checks.index === block.index ? checks.close() : checks.open(block.index)}>{t('Checks')}</button>}
        <button type="button" className="card-kit-btn" onClick={() => jumpTo(txHeading)}>{t('Transactions')} · {transactions.length}</button>
        <button type="button" className="card-kit-btn" onClick={() => jumpTo(headerHeading)}>{t('Header · 80 bytes')}</button>
      </div>}
      {evidence}
      <dl className="selected-block-facts">
        <div>
          <dt tabIndex={0} {...term('block.volume')}>{t('Volume')}</dt><dd>{block.volume == null ? '—' : formatAmount(block.volume)}</dd>
        </div>
        <div>
          <dt tabIndex={0} {...term('block.fees')}>{t('Total fees')}</dt><dd>{block.fees == null ? '—' : formatAmount(block.fees)}</dd>
        </div>
        <div>
          <dt tabIndex={0} {...term('block.mined-at')}>{t('Mined at')}</dt><dd>{block.time == null ? '—' : minedAt(block.time)}</dd>
        </div>
      </dl>
      <dl className="card-kit-kv-list selected-block-rows">
        {hashRow}
        {previousRow}
        {nonceRow}
        {minerRow}
        {lastRow}
      </dl>
      {kind === 'signature-invalid' && (
        <p className="selected-block-note" role="note">{t('Re-mining fixes the hash, not the signature. Undo the edit.')}</p>
      )}
      {kind === 'transaction-invalid' && (
        <p className="selected-block-note" role="note">{issueText(check.issue?.reason, block.index)} {t('Undo the edit.')}</p>
      )}
      {editorOpen ? (
        <TamperEditor key={block.index} block={{ ...block, transactions }}
          onCancel={() => setEditorFor(null)}
          onSubmit={(txIndex, amount) => { setEditorFor(null); onTamper(block.index, txIndex, amount); }} />
      ) : (
        <div className="selected-block-actions">
          <button type="button" className="card-kit-btn" {...hint('block.chain-lab')} onClick={() => onOpenChainLab?.(block.index)}>
            {t('Try a sample chain')}<ExternalIcon />
          </button>
          {edits.length > 0 ? (
            <button type="button" className="card-kit-btn" {...hint('block.undo')} onClick={() => onUndo?.(block.index)}><UndoIcon />{t('Undo edit')}</button>
          ) : (
            <CoachMark target="workbench.selected-block.tamper" coach={coach} placement="above" className="selected-block-coach">
              <span className="hint-wrap" {...hint('block.tamper', canTamper)}>
                <button type="button" className="card-kit-btn" disabled={!canTamper}
                  onClick={() => setEditorFor(block.index)}><PenIcon />{t('Tamper with this block')}</button>
              </span>
            </CoachMark>
          )}
        </div>
      )}
      {children}
    </section>
  );
}
