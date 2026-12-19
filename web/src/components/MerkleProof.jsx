import { useEffect, useId, useRef, useState } from 'react';
import { locale, t } from '../i18n.js';
import { BLOCK_SIZES, LISTED_LIMIT, sampleBlock, txidOf, verifyProof } from '../lib/merkleLab';
import { HeaderBytes } from './HeaderBytes';
import { hint, term } from '../lib/hints/labs';
import { CoachMark } from './workbench/CoachMark';
import { telemetry } from '../lib/telemetry';
import { merkleEvidence } from '../lib/missionEvidence';
import './MerkleProof.css';

const DEFAULT_SIZE = 16;
const defaultIndex = size => Math.min(5, size - 1);
const transactions = n => n === 1 ? t('1 transaction') : t('{n} transactions', { n: n.toLocaleString(locale()) });
const hashes = n => n === 1 ? t('1 hash') : t('{n} hashes', { n: n.toLocaleString(locale()) });

// Only the summary is translated. The editable payment text is the exact hash input.
function paymentSummary(payment) {
  const match = /^Payment (\d+): demo wallet (\w+) pays shop (\d+) (\d+) virtual coins\.$/.exec(payment);
  if (!match) return payment;
  const [, index, wallet, shop, amount] = match;
  return amount === '1'
    ? t('Payment {index}: demo wallet {wallet} pays shop {shop} 1 virtual coin.', { index, wallet, shop })
    : t('Payment {index}: demo wallet {wallet} pays shop {shop} {amount} virtual coins.', { index, wallet, shop, amount });
}

// Prove a payment: an isolated Chain lab experiment. A light client holds the block header
// only; the proof is the chosen payment plus one sibling hash per tree level.
export function MerkleProof({ onLessonEvent, coach = null, source = null, onUseExample, onBack }) {
  const report = source ? undefined : onLessonEvent;
  // An unfinished proof belongs to this mounted experiment. Leaving or hiding
  // guidance discards its evidence along with the local inputs.
  useEffect(() => () => report?.({ type: 'lesson_reset' }), [report]);
  const id = useId();
  const [exampleSize, setSize] = useState(DEFAULT_SIZE);
  const size = source?.size ?? exampleSize;
  const [index, setIndex] = useState(source?.initialIndex ?? defaultIndex(DEFAULT_SIZE));
  const [text, setText] = useState(null); // null: the block's own payment text.
  const [changedTxid, setChangedTxid] = useState(null);
  const [siblings, setSiblings] = useState({}); // level -> edited sibling hash.
  const [indexInput, setIndexInput] = useState(String(source?.initialIndex ?? defaultIndex(DEFAULT_SIZE)));

  const block = source ?? sampleBlock(size);
  const proof = block.proofFor(index);
  const paymentText = text ?? block.texts[index];
  const txid = source ? changedTxid ?? block.txids[index] : txidOf(paymentText);
  const path = proof.path.map(step => ({ ...step, hash: siblings[step.level] ?? step.hash }));
  const result = verifyProof(txid, path, block.root, proof.levels);
  const top = proof.path.length;
  const edited = text !== null || changedTxid !== null || Object.keys(siblings).length > 0;

  // A selection is explicit. For live edits, count transitions between verdicts.
  const previousValid = useRef(result.valid);
  useEffect(() => {
    if (edited && previousValid.current !== result.valid) void telemetry.track('experiment_action', {
      view: 'chain-lab', experiment: 'merkle', action: 'merkle_checked', valid: result.valid
    });
    previousValid.current = result.valid;
  }, [edited, result.valid]);

  function choose(nextIndex, nextSize = size, shouldReport = true) {
    setIndex(nextIndex);
    setIndexInput(String(nextIndex));
    setText(null);
    setChangedTxid(null);
    setSiblings({});
    report?.({ type: 'lesson_reset' });
    if (shouldReport) {
      const nextBlock = source ?? sampleBlock(nextSize);
      const nextProof = nextBlock.proofFor(nextIndex);
      const evidence = merkleEvidence(nextBlock.txids[nextIndex], nextProof.path, nextBlock.root, nextProof.levels);
      void telemetry.track('experiment_action', { view: 'chain-lab', experiment: 'merkle', action: 'merkle_checked', valid: evidence.valid });
      report?.(evidence);
    }
  }
  function changeSize(nextSize) {
    setSize(nextSize);
    choose(defaultIndex(nextSize), nextSize, false);
  }
  function reset() {
    if (source) choose(source.initialIndex, source.size, false);
    else { setSize(DEFAULT_SIZE); choose(defaultIndex(DEFAULT_SIZE), DEFAULT_SIZE, false); }
  }
  function typeIndex(value) {
    setIndexInput(value);
    const parsed = /^\d+$/.test(value.trim()) ? Number(value) : NaN;
    if (Number.isInteger(parsed) && parsed >= 0 && parsed < size) {
      choose(parsed);
    }
  }
  const indexInvalid = !(/^\d+$/.test(indexInput.trim()) && Number(indexInput) < size);

  function editSibling(level, value) {
    const next = { ...siblings, [level]: value.trim() };
    setSiblings(next);
    const nextPath = proof.path.map(step => ({ ...step, hash: next[step.level] ?? step.hash }));
    // Only a sibling edit of the block's own payment can count as one.
    report?.(merkleEvidence(txid, nextPath, block.root, proof.levels, text === null ? proof.path : null));
  }

  function levelName(level) {
    if (level === 0) return t('Level 0 · transaction');
    return level === top ? t('Level {level} · root', { level }) : t('Level {level}', { level });
  }
  let verdict;
  if (result.valid) verdict = t('The computed root matches the header’s Merkle root using {hashes} from the proof.', { hashes: hashes(top) });
  else if (result.malformed) {
    verdict = result.malformed.what === 'txid' ? t('The transaction ID must contain 64 hexadecimal characters.')
      : t('The sibling at level {level} is not a 64-character hash, so level {failed} cannot be computed.', { level: result.malformed.level, failed: result.failedAt });
  } else if (source && result.computedRoot === source.treeRoot && source.treeRoot !== source.root) {
    verdict = t('The copied transactions produce a different root from the mined header. Reset proof cannot undo an edit made in the Panorama.');
  } else verdict = t('The proof fails at level {level}. From there the computed hashes differ from the block’s tree, and the computed root does not match the header’s merkle root.', { level: result.failedAt });

  return <section className="merkle-proof" aria-labelledby={`${id}-title`}>
    <header className="merkle-proof-header">
      <h2 id={`${id}-title`}>{t('Is this payment in the block?')}</h2>
      <button type="button" className="btn btn-default" {...hint(source ? 'lab.merkle.reset-proof' : 'lab.merkle.reset')} onClick={reset}>{source ? t('Reset proof') : t('Reset example')}</button>
    </header>

    {source && <section className="merkle-proof-source" aria-label={t('Panorama block copy')}>
      <h3>{t('Your block #{n} · {transactions}', { n: source.blockIndex, transactions: transactions(size) })}</h3>
      <p>{t('This copy keeps the header and transactions as they were when you opened it. Edits here leave your Panorama unchanged.')}</p>
      <div className="merkle-proof-source-actions">
        {onBack && <button type="button" className="btn btn-transparent" {...hint('lab.back')} onClick={onBack}>{t('Back to Panorama')}</button>}
        {onUseExample && <button type="button" className="btn btn-transparent" onClick={onUseExample}>{t('Use example block')}</button>}
      </div>
      {source.treeRoot !== source.root && <p className="merkle-proof-negative">{t('These transactions no longer match the mined header’s Merkle root. An edit in the Panorama changed the block after mining. Reset proof restores this copy, not the original block.')}</p>}
      {(!source.headerHashValid || !source.workValid) && <p className="merkle-proof-negative">{t('The copied header does not match its stored block hash or proof-of-work target. Inclusion alone does not make this block valid.')}</p>}
    </section>}
    <div className={`merkle-proof-controls${source ? ' is-workbench' : ''}`}>
      {!source && <fieldset className="merkle-proof-sizes"><legend>{t('Block size')}</legend>
        {BLOCK_SIZES.map(option => <label key={option} {...hint('lab.merkle.size', option)}>
          <input type="radio" name={`${id}-size`} value={option} checked={size === option} onChange={() => changeSize(option)} />
          {transactions(option)}
        </label>)}
      </fieldset>}
      <p className="merkle-proof-saving"><strong {...term('lab.merkle.saving')}>{t('{hashes} instead of {transactions}', { hashes: hashes(top), transactions: transactions(size) })}</strong>
        <span>{t('plus this transaction and the 80-byte header. The other transactions are not needed.')}</span></p>
    </div>

    <CoachMark target="chain-lab.merkle-payment" coach={coach} className="merkle-proof-coach">
    {size <= LISTED_LIMIT ? <div className="merkle-proof-list">
      <h3>{t('Transactions in the block')}</h3>
      <ol start={0}>{block.texts.map((payment, position) => <li key={position}>
        <button type="button" className="merkle-proof-tx" aria-pressed={position === index} {...hint('lab.merkle.tx', position)} onClick={() => choose(position)}>
          <span className="merkle-proof-tx-number">{t('Tx {n}', { n: position })}</span>{' '}<span>{source ? payment : paymentSummary(payment)}</span>
        </button>
      </li>)}</ol>
    </div> : <div className="merkle-proof-pick">
      <label htmlFor={`${id}-index`}>{t('Transaction number (0–{max})', { max: (size - 1).toLocaleString(locale()) })}</label>
      <input id={`${id}-index`} inputMode="numeric" value={indexInput} aria-invalid={indexInvalid} {...hint('lab.merkle.pick')}
        aria-describedby={indexInvalid ? `${id}-index-error` : undefined} onChange={event => typeIndex(event.target.value)} />
      {indexInvalid && <p id={`${id}-index-error`} className="merkle-proof-error">{t('Enter a whole number from 0 to {max}. The proof still shows transaction {index}.', { max: (size - 1).toLocaleString(locale()), index })}</p>}
      <p className="merkle-proof-hint">{t('The other {transactions} stay hidden: the proof does not need them.', { transactions: transactions(size - 1) })}</p>
    </div>}

    </CoachMark>
    <div className="merkle-proof-header-card">
      <h3 {...term('lab.merkle.header')}>{t('Block header (what the light client holds)')}</h3>
      <dl className="merkle-proof-kv">
        <dt {...term('lab.merkle.root')}>{t('Merkle root')}</dt><dd><code>{block.root}</code></dd>
        <dt {...term('lab.merkle.block-hash')}>{t('Block hash')}</dt><dd><code>{block.hash}</code></dd>
      </dl>
      <details><summary {...hint('lab.merkle.inspect')}>{t('Inspect the 80 header bytes')}</summary><HeaderBytes header={block.header} hash={source?.headerHash ?? block.hash} /></details>
    </div>

    {source ? <div className="merkle-proof-payment">
      <label htmlFor={`${id}-txid`}>{t('Transaction ID of transaction {index}', { index })}</label>
      <input id={`${id}-txid`} className="merkle-proof-hash-input" spellCheck={false} value={txid} {...hint('lab.merkle.txid')}
        aria-invalid={!/^[0-9a-f]{64}$/.test(txid)} onChange={event => setChangedTxid(event.target.value.trim().toLowerCase())} />
      <p className="merkle-proof-hint">{t('Double SHA-256 of the copied raw transaction bytes, displayed byte-reversed. Change one hex character here or in a sibling to test the proof.')}</p>
      <details><summary>{t('Copied raw transaction bytes')}</summary><code className="merkle-proof-hash">{source.transactions[index].hex}</code></details>
      {size === 1 && <p className="merkle-proof-hint">{t('A one-transaction block needs no siblings: its TXID is the Merkle root. Change the TXID to break this proof.')}</p>}
    </div> : <div className="merkle-proof-payment">
      <label htmlFor={`${id}-text`}>{t('Payment text of transaction {index}', { index })}</label>
      <textarea id={`${id}-text`} rows={2} maxLength={300} value={paymentText} {...hint('lab.merkle.text')} onChange={event => { setText(event.target.value); report?.({ type: 'lesson_reset' }); }} />
    </div>}

    <h3 className="merkle-proof-path-title" {...term('lab.merkle.path')}>{t('Proof path for transaction {index}', { index })}</h3>
    <ol className="merkle-proof-path" aria-label={t('Proof path')}>
      {result.steps.map(step => {
        const failed = step.level === result.failedAt;
        const sibling = path[step.level];
        const siblingInvalid = result.malformed?.what === 'sibling' && result.malformed.level === step.level;
        return <li key={step.level} className={`merkle-proof-level${failed ? ' is-failed' : ''}`} aria-label={levelName(step.level)}>
          <div className="merkle-proof-level-head">
            <strong>{levelName(step.level)}</strong>
            {failed && <span className="merkle-proof-negative">{!step.hash ? t('Cannot be computed here') : source && step.level === top && step.hash === source.treeRoot && source.treeRoot !== source.root ? t('Does not match the mined header’s root') : t('Differs from the block’s tree here')}</span>}
          </div>
          <p className="merkle-proof-formula">{step.level === 0
            ? (source ? t('txid = SHA-256d(raw transaction bytes)') : t('txid = SHA-256d(payment text)'))
            : path[step.level - 1].side === 'left'
              ? t('= SHA-256d(sibling ‖ level {level})', { level: step.level - 1 })
              : t('= SHA-256d(level {level} ‖ sibling)', { level: step.level - 1 })}</p>
          <code className="merkle-proof-hash">{step.hash ?? t('Cannot compute: an input below is not a hash.')}</code>
          {sibling && <CoachMark target={step.level === 0 ? 'chain-lab.merkle-sibling' : undefined} coach={coach} className="merkle-proof-coach"><div className="merkle-proof-sibling">
            <label htmlFor={`${id}-sibling-${step.level}`}>{sibling.side === 'left'
              ? t('Sibling at level {level} (on the left)', { level: step.level })
              : t('Sibling at level {level} (on the right)', { level: step.level })}</label>
            <input id={`${id}-sibling-${step.level}`} className="merkle-proof-hash-input" spellCheck={false} value={sibling.hash} {...hint('lab.merkle.sibling', sibling.side)}
              aria-invalid={siblingInvalid} aria-describedby={siblingInvalid ? `${id}-sibling-${step.level}-error` : undefined}
              onChange={event => editSibling(step.level, event.target.value)} />
            {siblingInvalid && <p id={`${id}-sibling-${step.level}-error`} className="merkle-proof-error">{t('Enter 64 hexadecimal characters.')}</p>}
          </div></CoachMark>}
        </li>;
      })}
    </ol>

    <dl className="merkle-proof-kv merkle-proof-compare">
      <dt {...term('lab.merkle.computed')}>{t('Computed root')}</dt><dd><code>{result.computedRoot ?? t('Cannot compute')}</code></dd>
      <dt {...term('lab.merkle.root')}>{t('Header’s Merkle root')}</dt><dd><code>{block.root}</code></dd>
    </dl>
    <p className={`merkle-proof-verdict ${result.valid ? 'merkle-proof-positive' : 'merkle-proof-negative'}`} role="status">
      <strong>{result.valid ? t('Inclusion proven') : t('Inclusion not proven')}</strong> · {verdict}</p>
    {edited && <p className="merkle-proof-hint">{t('An edit changes one hash; every level above it changes too.')} {source ? t('Reset proof restores the copied transaction and siblings.') : t('Reset example restores the block’s own proof.')}</p>}

    <p className="merkle-proof-note">{t('Hashes are shown byte-reversed, like block explorers; each level is the double SHA-256 of its two children in internal byte order. An odd level pairs its last hash with itself.')} {source
      ? t('These are your simulated transactions. A matching proof demonstrates inclusion only; it does not check signatures, balances or network consensus. Nothing here changes your Panorama, wallets or mining pool.')
      : t('The payment texts are toy records, not signed transactions; this experiment never changes your simulator, wallets or mining pool.')}</p>
  </section>;
}
