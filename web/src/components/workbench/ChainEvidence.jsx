import { useLayoutEffect, useRef, useState } from 'react';
import { targetOf } from '../../../../shared/bitcoin-block.mjs';
import { t } from '../../i18n.js';
import { brokenBefore, formatAmount, issueText, zerosOf } from './blockView';
import { CheckIcon } from './blockParts';
import { CloseButton } from '../CloseButton';
import './ChainEvidence.css';

/**
 * @import { BlockModel, CheckKind, Checks } from './blockView'
 * One answer. Checks without `rows` compare no hashes.
 * @typedef {{ label: string, pass: boolean, title: string, text: string, rows?: string[][] }} Fact  A row is a label and a hash.
 */

// Every check answers for itself: a block can fail several, and mining it again repairs only some.
// The first two rows are the comparison. A third, when present, explains
// why the predecessor failed even though both stored values still agree.
/** @type {(block: BlockModel, previous: BlockModel) => Record<CheckKind, Fact>} */
function evidenceFor(block, previous) {
  const n = block.index;
  const p = previous.index;
  const changed = !previous.hashMatches;
  const dependent = block.status === 'built-on-broken';
  const payments = block.txCount - 1;
  const issue = block.issue;
  return {
    link: {
      label: t('Link'), pass: block.linkIntact,
      title: !block.linkIntact ? t('#{n} stores a different hash', { n })
        : changed ? t('The link still matches') : dependent ? t('Intact link, invalid chain')
          : t('#{n} stores the hash of #{p}', { n, p }),
      text: !block.linkIntact ? t('The hash now stored in #{p} differs from the one #{n} recorded.', { n, p })
        : changed ? t('The contents of #{p} changed, but its stored hash did not. #{n} still refers to that value.', { n, p })
          : t('The previous hash in #{n} must match all 64 digits of the stored hash of #{p}.', { n, p }),
      rows: [
        [t('#{p} · Stored hash', { p }), previous.storedHash],
        [t('#{n} · Previous hash', { n }), block.prevHash],
        ...(changed ? [[t('#{p} · Recalculated', { p }), previous.computedHash]] : [])
      ]
    },
    content: {
      label: t('Contents'), pass: block.hashMatches,
      title: block.hashMatches ? t('The contents match the hash') : t('The contents no longer match the hash'),
      text: block.hashMatches ? t('The current contents of #{n} produce the hash stored in the block.', { n })
        : t('Recalculating the hash of #{n} gives a different value. Its stored hash has not changed.', { n }),
      rows: [[t('Stored hash'), block.storedHash], [t('Recalculated'), block.computedHash]]
    },
    target: {
      label: t('Target'), pass: block.meetsTarget,
      title: block.meetsTarget ? t('The stored hash meets its target') : t('The stored hash is too large'),
      text: t('The stored hash must be at most the target in this header. The first different digit decides which number is smaller.'),
      rows: [[t('Stored hash'), block.storedHash], [t('Target'), targetOf(block.bits).toString(16).padStart(64, '0')]]
    },
    tx: {
      label: t('Transactions'), pass: !issue && block.signaturesValid,
      title: issue ? t('Transaction {i} fails a check', { i: issue.txIndex + 1 })
        : payments ? t('Payments and reward are valid') : t('Only the reward is recorded'),
      text: issue ? issueText(issue.reason, n) + ' ' + t('Re-mining leaves transactions unchanged, so it cannot fix this.')
        : payments ? t('Signatures match and no coin is spent twice. The miner may claim at most the subsidy plus fees.')
          : t('No payments to check. The miner may take less than the allowed reward.')
    }
  };
}

// Keep pointer movement local to the comparison. A row/list switch remounts
// the comparison but retains the same inspection until a different check opens.
const positions = new WeakMap();
function Comparison({ rows, target, inspection }) {
  const [, a] = rows[0];
  const [, b] = rows[1];
  const first = [...a].findIndex((c, i) => c !== b[i]);
  const differences = [...a].filter((c, i) => c !== b[i]).length;
  const [pos, setPos] = useState(() => positions.get(inspection) ?? (first < 0 ? 63 : first));
  function select(index) {
    const next = Math.max(0, Math.min(63, index));
    positions.set(inspection, next);
    setPos(next);
  }
  function inspect(event) {
    const index = event.target.dataset.digit;
    if (index != null) select(Number(index));
  }
  function step(event) {
    const next = { ArrowLeft: pos - 1, ArrowRight: pos + 1, ArrowUp: pos + 1, ArrowDown: pos - 1, Home: 0, End: 63 }[event.key];
    if (next == null) return;
    event.preventDefault();
    select(next);
  }
  const position = t('Digit {i}', { i: pos + 1 });
  const result = target && first >= 0 ? t('First difference: digit {i}', { i: first + 1 })
    : differences ? t('{n} of 64 digits differ', { n: differences }) : t('64 of 64 digits match');
  const operator = a[pos] === b[pos] ? '=' : !target ? '≠' : a[pos] < b[pos] ? '<' : '>';
  return <div className="paired" role="slider" tabIndex={0} aria-label={t('Compare digits')}
    aria-valuemin={1} aria-valuemax={64} aria-valuenow={pos + 1}
    aria-valuetext={`${position}. ${rows.map(([label, hash]) => `${label}: ${hash[pos]}`).join(', ')}. ${result}`}
    onKeyDown={step} onPointerMove={event => { if (event.pointerType === 'mouse') inspect(event); }} onClick={inspect}>
    {rows.map(([label, hash], r) => {
      const zeros = zerosOf(hash);
      return <div className="hashline" key={label}><span>{label}</span><code>
        {Array.from({ length: 8 }, (_, k) => <span className="octet" key={k} style={{ '--seq': k }}>
          {[...hash.slice(k * 8, k * 8 + 8)].map((c, j) => {
            const i = k * 8 + j;
            const different = !target && c !== (r === 0 ? b : a)[i];
            const classes = [i < zeros && 'zero', different && 'different', i === pos && 'here', target && i === first && 'decisive'];
            return <span key={j} className={classes.filter(Boolean).join(' ')} data-digit={i}>{c}</span>;
          })}
        </span>)}
      </code></div>;
    })}
    <div className="readout"><b>{rows.length === 3 && `${t('Link')}: `}{result}</b>
      <span>{position} <strong>{a[pos]} {operator} {b[pos]}{rows.length === 3 && ` · ${t('Now')} ${rows[2][1][pos]}`}</strong></span>
    </div>
  </div>;
}

function Amounts({ block }) {
  const amount = n => Number.isFinite(n) ? formatAmount(n / 1e8) : '—';
  return <div className="money">
    <div><span>{t('Payments')}</span><strong>{block.txCount - 1}</strong></div>
    <div><span>{t('Miner received')}</span><strong>{amount(block.payout)}</strong></div>
    <div><span>{t('Maximum incl. fees')}</span><strong>{amount(block.allowance)}</strong></div>
  </div>;
}

/** @param {{ views: BlockModel[], checks: Checks, focus: boolean | undefined }} props */
export default function ChainEvidence({ views, checks, focus }) {
  const { index, kind, close, choose, inspection } = checks;
  const panel = useRef(null);
  const block = views[index];
  const facts = evidenceFor(block, views[index - 1]);
  const selected = facts[kind];
  const cause = block.status === 'built-on-broken' ? brokenBefore(views, index) : null;
  useLayoutEffect(() => {
    if (!focus) return;
    panel.current.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
    panel.current.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [focus, inspection]);
  return <section className="chain-evidence" ref={panel} aria-label={t('Checks for block #{n}', { n: index })}
    onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    }}>
    <div className="lens-head">
      <h3>#{index} <span>· {t('Checks')}</span></h3>
      <div className="checks" role="group" aria-label={t('Select check')}>
        {Object.entries(facts).map(([id, fact]) => <button key={id} type="button" aria-pressed={kind === id}
          aria-label={`${fact.label}: ${fact.pass ? t('Valid') : t('Invalid')}`} onClick={() => choose(/** @type {CheckKind} the keys of evidenceFor() */ (id))}>
          <span className={fact.pass ? 'pass' : 'fail'} aria-hidden="true">{fact.pass ? <CheckIcon size={14} /> : '×'}</span>{fact.label}
        </button>)}
      </div>
      <CloseButton className="close-lens" aria-label={t('Close checks for this block')} onClick={close} />
    </div>
    <div className={`proof-detail${!selected.pass ? ' problem' : cause != null ? ' caution' : ''}`} key={kind}>
      <div className="reason" aria-live="polite"><h4>{selected.title}</h4><p>{selected.text}</p>
        {kind === 'tx' && block.issue && <button type="button" className="chain-cause is-payment" onClick={() => checks.payment(block.issue.txIndex)}>{t('View transaction')}</button>}
        {cause != null && <button className="chain-cause" onClick={() => checks.open(cause)}>{t('See cause in #{n}', { n: cause })}</button>}
      </div>
      {selected.rows ? <Comparison key={selected.rows.map(row => row[1]).join()} rows={selected.rows} inspection={inspection} target={kind === 'target'} />
        : <Amounts block={block} />}
    </div>
  </section>;
}
