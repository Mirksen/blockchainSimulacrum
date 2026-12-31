import { useEffect, useId, useRef, useState } from 'react';
import { locale, t } from '../i18n.js';
import { BLOCK_SIZES, LISTED_LIMIT, sampleBlock, txidOf, verifyProof } from '../lib/merkleLab';
import { HeaderBytes } from './HeaderBytes';
import { hint, term } from '../lib/hints/labs';
import { localDecimal } from './workbench/blockView';
import { CoachMark } from './workbench/CoachMark';
import { LabReplay } from './LabReplay';
import { useLabReplay } from './useLabReplay';
import { MerkleTree } from './MerkleTree';
import { ResetButton, StageBlock, StageHead, StagePill } from './Stage';
import { shortHash } from '../lib/shortHash';
import { telemetry } from '../lib/telemetry';
import { merkleEvidence } from '../lib/missionEvidence';
import './MerkleProof.css';

const DEFAULT_SIZE = 16;
const defaultIndex = size => Math.min(5, size - 1);
const transactions = n => n === 1 ? t('1 transaction') : t('{n} transactions', { n: n.toLocaleString(locale()) });
const neighbors = n => n === 1 ? t('1 neighbor hash') : t('{n} neighbor hashes', { n: n.toLocaleString(locale()) });

// Only the summary is translated. The editable payment text is the exact hash input.
function paymentSummary(payment) {
  const match = /^Payment (\d+): demo wallet (\w+) pays shop (\d+) (\d+) virtual coins\.$/.exec(payment);
  if (!match) return payment;
  const [, index, wallet, shop, amount] = match;
  return amount === '1'
    ? t('Payment {index}: demo wallet {wallet} pays shop {shop} 1 virtual coin.', { index, wallet, shop })
    : t('Payment {index}: demo wallet {wallet} pays shop {shop} {amount} virtual coins.', { index, wallet, shop, amount });
}

// The SVG draws edges from the leaves upwards. The HTML rows read top down.
function traceProof(root, animate) {
  const levels = [...root.querySelectorAll('.merkle-tree-level')].reverse();
  const wires = root.querySelectorAll('path[data-lit="true"]');
  const stop = Number(root.dataset.failed ?? levels.length);
  const duration = Math.min(290, 2000 / levels.length);
  for (const [level, row] of levels.entries()) {
    const delay = level * duration;
    const failed = level === stop;
    for (const node of row.querySelectorAll(failed ? '[data-role="path"]' : '[data-role="path"], [data-role="sibling"]')) {
      animate(node, [{ opacity: .4 }, { opacity: 1, boxShadow: '0 0 0 3px var(--blue-bg)' }, { opacity: 1 }], { delay, duration });
    }
    if (failed) break;
    const wire = wires[level];
    if (wire) {
      const { width, height } = wire.getBoundingClientRect();
      const length = Math.ceil(Math.hypot(width, height));
      animate(wire, [{ strokeDasharray: length, strokeDashoffset: length }, { strokeDasharray: length, strokeDashoffset: 0 }],
        { delay: delay + duration / 3, duration: duration * 2 / 3 });
    }
  }
}

// Prove a payment: an isolated Chain lab experiment. A light client holds the block header
// only; the proof is the chosen payment plus one sibling hash per tree level.
export function MerkleProof({ link, onLessonEvent, coach = null, source = null, onUseExample, onBack }) {
  const report = source ? undefined : onLessonEvent;
  // An unfinished proof belongs to this mounted experiment. Leaving or hiding
  // guidance discards its evidence along with the local inputs.
  useEffect(() => () => report?.({ type: 'lesson_reset' }), [report]);
  const id = useId();
  const [exampleSize, setSize] = useState(DEFAULT_SIZE);
  const size = source?.size ?? exampleSize;
  const [index, setIndex] = useState(() => source?.initialIndex ?? defaultIndex(DEFAULT_SIZE));
  const [text, setText] = useState(null); // null: the block's own payment text.
  const [changedTxid, setChangedTxid] = useState(null);
  const [siblings, setSiblings] = useState({}); // level -> edited sibling hash.
  const [selection, setSelection] = useState(null);
  const { picture, replay, finish } = useLabReplay(selection, traceProof);
  const [indexInput, setIndexInput] = useState(() => String(source?.initialIndex ?? defaultIndex(DEFAULT_SIZE)));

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
    finish();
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
  if (result.valid && !top) verdict = t('The TXID matches the Merkle root in the header. This check does not verify a signature.');
  else if (result.valid) verdict = source
    ? t('The computed Merkle root matches the copied header. This proves inclusion. This check does not verify a signature.')
    : t('Both roots match. This proves that the entry is in the example block. This check does not verify a signature.');
  else if (result.malformed) {
    verdict = result.malformed.what === 'txid' ? t('The transaction ID must contain 64 hexadecimal characters.')
      : t('The sibling at level {level} is not a 64-character hash, so level {failed} cannot be computed.', { level: result.malformed.level, failed: result.failedAt });
  } else if (source && result.computedRoot === source.treeRoot && source.treeRoot !== source.root) {
    verdict = t('The copied transactions produce a different root from the mined header. Reset proof cannot undo an edit made in the Panorama.');
  } else if (!source && result.failedAt === 0) {
    verdict = t('The change starts at entry {index} on level 0. The new fingerprint at the top no longer matches the stored value. The block is unchanged.', { index });
  } else verdict = t('The proof fails at level {level}. From there the computed hashes differ from the block’s tree, and the computed root does not match the header’s Merkle root.', { level: result.failedAt });

  const review = <LabReplay onShow={replay}>{result.valid
    ? t('Transaction {index} matches the header.', { index })
    : t('First mismatch at level {level}.', { level: result.failedAt })}</LabReplay>;
  const describe = position => `${t('Tx {n}', { n: position })} ${source ? localDecimal(block.texts[position]) : paymentSummary(block.texts[position])}`;
  const max = (size - 1).toLocaleString(locale());

  return <section onChangeCapture={finish} className="merkle-proof stage-view" aria-labelledby={`${id}-title`}>
    <div className="stage">
      <StageHead id={`${id}-title`} title={t('Is this payment in the block?')} link={link}
        lead={size === 1 ? t('Only the coinbase is in this block. Its TXID is already the Merkle root, so no sibling hashes are needed.')
          : t('The wallet combines the transaction hash with only {hashes}. The result is the Merkle root, the shared fingerprint of all {transactions}.', {
          hashes: <strong {...term('lab.merkle.saving')}>{neighbors(top)}</strong>, transactions: transactions(size) })}
        pill={<StagePill tone={result.valid ? 'ok' : 'bad'}>{result.valid ? t('Inclusion proven') : t('Inclusion not proven')}</StagePill>}>
        <ResetButton label={source ? t('Reset proof') : t('Reset example')} {...hint(source ? 'lab.merkle.reset-proof' : 'lab.merkle.reset')} onClick={reset} />
      </StageHead>
      <div ref={picture} tabIndex={-1} data-failed={result.failedAt} className="stage-body merkle-proof-picture">
        <MerkleTree levels={block.levels} index={index} path={path} result={result} full={size <= LISTED_LIMIT} onChoose={position => { choose(position); setSelection({ position }); }} describe={describe} />
        <div className="merkle-proof-block">
          <StageBlock hash={block.hash}>{source ? `#${source.blockIndex}` : <i>{shortHash(block.hash, 3)}</i>}</StageBlock>
          <div className="merkle-proof-roots">
            <p>{t('Header’s Merkle root')} <code>{shortHash(block.root, 8)}</code></p>
            <p className={result.valid ? 'is-positive' : 'is-negative'}>{t('Computed root')} <code>{result.computedRoot ? shortHash(result.computedRoot, 8) : t('Cannot compute')}</code></p>
          </div>
        </div>
      </div>
      {top > 0 && <ul className="merkle-proof-legend">
        <li><span className="merkle-tree-node" data-role="path" aria-hidden="true" />{t('Way from your payment to the root')}</li>
        <li><span className="merkle-tree-node" data-role="sibling" aria-hidden="true" />{t('Neighbor hashes from the proof')}</li>
        {size <= LISTED_LIMIT && <li><span className="merkle-tree-node" data-role="rest" aria-hidden="true" />{t('Not needed')}</li>}
      </ul>}
      <p className={`stage-say${result.valid ? '' : ' is-error'}`} role="status">{verdict}</p>
    </div>

      {source && <section className="stage-card" aria-label={t('Panorama block copy')}>
        <h3>{t('Your block #{n} · {transactions}', { n: source.blockIndex, transactions: transactions(size) })}</h3>
        <p>{t('This copy keeps the header and transactions as they were when you opened it. Edits here leave your Panorama unchanged.')}</p>
        {source.treeRoot !== source.root && <p className="is-negative">{t('These transactions no longer match the mined header’s Merkle root. An edit in the Panorama changed the block after mining. Reset proof restores this copy, not the original block.')}</p>}
        {(!source.headerHashValid || !source.workValid) && <p className="is-negative">{t('The copied header does not match its stored block hash or proof-of-work target. Inclusion alone does not make this block valid.')}</p>}
        <div className="merkle-proof-source-actions">
          {onBack && <button type="button" className="btn btn-default" {...hint('lab.back')} onClick={onBack}>{t('Back to Panorama')}</button>}
          {onUseExample && <button type="button" className="btn btn-default" onClick={onUseExample}>{t('Use example block')}</button>}
        </div>
      </section>}
    <div className="stage-cards">
      <section className="stage-card" aria-labelledby={`${id}-payment`}>
        <h3 id={`${id}-payment`}>{t('Payment to prove')}</h3>
        {!source && <fieldset className="stage-field"><legend>{t('Transactions in the block')}</legend>
          <div className="stage-seg">
            {BLOCK_SIZES.map(option => <label key={option} {...hint('lab.merkle.size', option)}>
              <input type="radio" name={`${id}-size`} value={option} aria-label={transactions(option)} checked={size === option} onChange={() => changeSize(option)} />
              {option.toLocaleString(locale())}
            </label>)}
          </div>
        </fieldset>}
        <CoachMark target="chain-lab.merkle-payment" coach={coach}>
          <div className="stage-field merkle-proof-pick">
            <label htmlFor={`${id}-index`}>{t('Transaction number (0–{max})', { max })}</label>
            <input id={`${id}-index`} inputMode="numeric" value={indexInput} aria-invalid={indexInvalid} {...hint('lab.merkle.pick')}
              aria-describedby={indexInvalid ? `${id}-index-error` : undefined} onChange={event => typeIndex(event.target.value)} />
            {indexInvalid && <p id={`${id}-index-error`} className="is-negative" role="alert">{t('Enter a whole number from 0 to {max}. The proof still shows transaction {index}.', { max, index })}</p>}
          </div>
        </CoachMark>
        {source ? <div className="stage-field">
          <label htmlFor={`${id}-txid`}>{t('Transaction ID of transaction {index}', { index })}</label>
          <input id={`${id}-txid`} className="merkle-proof-hash-input" spellCheck={false} value={txid} {...hint('lab.merkle.txid')}
            aria-invalid={!/^[0-9a-f]{64}$/.test(txid)} onChange={event => setChangedTxid(event.target.value.trim().toLowerCase())} />
          <p>{t('Double SHA-256 of the copied raw transaction bytes, displayed byte-reversed. Change one hex character here or in a sibling to test the proof.')}</p>
          <details><summary>{t('Copied raw transaction bytes')}</summary><code className="merkle-proof-hash">{source.transactions[index].hex}</code></details>
          {size === 1 && <p>{t('A one-transaction block needs no siblings: its TXID is the Merkle root. Change the TXID to break this proof.')}</p>}
        </div> : <div className="stage-field">
          <label htmlFor={`${id}-text`}>{t('Payment text of transaction {index}', { index })}</label>
          <textarea id={`${id}-text`} rows={2} maxLength={300} value={paymentText} {...hint('lab.merkle.text')} onChange={event => { setText(event.target.value); report?.({ type: 'lesson_reset' }); }} />
        </div>}
        {review}
      </section>

      <section className="stage-card" aria-labelledby={`${id}-header`}>
        <h3 id={`${id}-header`} {...term('lab.merkle.header')}>{t('What the light wallet holds')}</h3>
        <dl className="merkle-proof-header">
          <dt {...term('lab.merkle.root')}>{t('Merkle root')}</dt><dd><code>{block.root}</code></dd>
          <dt {...term('lab.merkle.block-hash')}>{t('Block hash')}</dt><dd><code>{block.hash}</code></dd>
        </dl>
        <p>{t('Of this block it keeps only the 80-byte header. A full node sends it the sibling hashes for its payment. The other transactions are not needed.')}</p>
        <details><summary {...hint('lab.merkle.inspect')}>{t('Inspect the 80 header bytes')}</summary><HeaderBytes header={block.header} hash={source?.headerHash ?? block.hash} /></details>
      </section>

    </div>
    <section className="stage-card" aria-labelledby={`${id}-path`}>
        <h3 id={`${id}-path`} {...term('lab.merkle.path')}>{t('Proof path for transaction {index}', { index })}</h3>
        <ol className="merkle-proof-path" aria-label={t('Proof path')}>
          {result.steps.map(step => {
            const failed = step.level === result.failedAt;
            const sibling = path[step.level];
            const siblingInvalid = result.malformed?.what === 'sibling' && result.malformed.level === step.level;
            return <li key={step.level} className={`merkle-proof-level${failed ? ' is-failed' : ''}`} aria-label={levelName(step.level)}>
              <strong>{levelName(step.level)}</strong>
              {/* eslint-disable-next-line pow/announced-outcome -- the verdict above, role="status", says the result */}
              {failed && <span className="is-negative">{!step.hash ? t('Cannot be computed here') : source && step.level === top && step.hash === source.treeRoot && source.treeRoot !== source.root ? t('Does not match the mined header’s root') : t('Differs from the block’s tree here')}</span>}
              <p className="merkle-proof-formula">{step.level === 0
                ? (source ? t('txid = SHA-256d(raw transaction bytes)') : t('txid = SHA-256d(payment text)'))
                : path[step.level - 1].side === 'left'
                  ? t('= SHA-256d(sibling ‖ level {level})', { level: step.level - 1 })
                  : t('= SHA-256d(level {level} ‖ sibling)', { level: step.level - 1 })}</p>
              <code className="merkle-proof-hash">{step.hash ?? t('Cannot compute: an input below is not a hash.')}</code>
              {sibling && <CoachMark target={step.level === 0 ? 'chain-lab.merkle-sibling' : undefined} coach={coach}><div className="stage-field merkle-proof-sibling">
                <label htmlFor={`${id}-sibling-${step.level}`}>{sibling.side === 'left'
                  ? t('Sibling at level {level} (on the left)', { level: step.level })
                  : t('Sibling at level {level} (on the right)', { level: step.level })}</label>
                {result.failedAt === step.level + 1 && <span className="is-negative">{t('First mismatch at level {level}.', { level: result.failedAt })}</span>}
                <input id={`${id}-sibling-${step.level}`} className="merkle-proof-hash-input" spellCheck={false} value={sibling.hash} {...hint('lab.merkle.sibling', sibling.side)}
                  aria-invalid={siblingInvalid} aria-describedby={siblingInvalid ? `${id}-sibling-${step.level}-error` : undefined}
                  onChange={event => editSibling(step.level, event.target.value)} />
                {siblingInvalid && <p id={`${id}-sibling-${step.level}-error`} className="is-negative" role="alert">{t('Enter 64 hexadecimal characters.')}</p>}
                {siblings[step.level] !== undefined && (result.failedAt === step.level + 1 ? <LabReplay onShow={replay} /> : review)}
              </div></CoachMark>}
            </li>;
          })}
        </ol>
        {edited && <p>{t('An edit changes one hash; every level above it changes too.')} {source ? t('Reset proof restores the copied transaction and siblings.') : t('Reset example restores the block’s own proof.')}</p>}
      </section>

    <details className="stage-notes"><summary>{t('How this model works')}</summary>
      <p>{t('Hashes are shown byte-reversed, like block explorers; each level is the double SHA-256 of its two children in internal byte order. An odd level pairs its last hash with itself.')}</p>
      <p>{t('SHA-256d means SHA-256 applied twice. The sign ‖ joins two hashes into one input.')}</p>
      <p>{source
        ? t('These are your simulated transactions. A matching proof demonstrates inclusion only; it does not check signatures, balances or network consensus. Nothing here changes your Panorama, wallets or mining pool.')
        : t('The payment texts are toy records, not signed transactions; this experiment never changes your simulator, wallets or mining pool.')}</p>
    </details>
  </section>;
}
