import { locale, t } from '../i18n.js';
import { useId, useRef, useState } from 'react';
import { CONFIRMATIONS, GIVE_UP_BEHIND, SHARES, reversalChance, runAttempt, runBatch } from '../lib/doubleSpendLab';
import { createHints } from '../lib/hints';
import { StageJump } from './StageJump';
import { LabReplay } from './LabReplay';
import { useLabReplay } from './useLabReplay';
import { LabBlock } from './LabBlock';
import { ShippingQuestion } from './ShippingQuestion';
import { StageHead, StagePill } from './Stage';
import { percentText } from '../lib/percentText';
import { CoachMark } from './workbench/CoachMark';
import './DoubleSpendExperiment.css';

const BATCH = 100;
// A row longer than this shows its first and last blocks around a count of the hidden ones.
const ROW_LIMIT = 16;
const ROW_HEAD = 6; // Covers the ship marker, which comes after at most 6 honest blocks.
const ROW_TAIL = 8;

const blocksText = count => `${count} ${count === 1 ? t('block') : t('blocks')}`;
function waitingFor(count) {
  switch (count) {
    case 0: return t('With zero confirmations, the payment has been sent but is not in a block yet.');
    case 1: return t('The block containing the payment counts as the first confirmation.');
    case 2: return t('For two confirmations, wait for the block containing the payment and one more block.');
    case 3: return t('For three confirmations, wait for the block containing the payment and two more blocks.');
    case 6: return t('For six confirmations, wait for the block containing the payment and five more blocks.');
  }
}

const confirmationsText = count => `${count} ${count === 1 ? t('confirmation') : t('confirmations')}`;
const percent = value => percentText((value * 100).toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

const { hint, term } = createHints({
  share: { get title() { return t('Attacker hash share'); }, get text() { return t('The attacker’s part of all hash power. Each new block goes to the attacker with this chance, otherwise to the honest network.'); } },
  'share-option': share => ({ text: t('Give the attacker {p0}% of the hash power. The next runs use this share; results for each setting are kept apart in the table.', { p0: share }) }),
  confirmations: { get title() { return t('Confirmations'); }, get text() { return t('The number of honest blocks that hold or build on the payment. The merchant ships the goods once the honest chain has this many.'); } },
  'confirmations-option': count => ({ text: count === 0
    ? t('The merchant ships as soon as the payment is broadcast, before any block holds it.')
    : t('The merchant ships once {p0} on the honest chain.', { p0: count === 1 ? t('the block holding the payment is') : t('{p0} honest blocks are', { p0: count }) }) }),
  run: { get text() { return t('Draw blocks one by one until the attacker wins or gives up {p0} blocks behind. The attempt is drawn below and added to the table.', { p0: GIVE_UP_BEHIND }); } },
  batch: { get text() { return t('Run {p0} attempts with these settings and add them to the table. The drawing keeps your last single attempt.', { p0: BATCH }); } },
  clear: { get text() { return t('Remove every row from the results table. Your settings and the last attempt stay.'); } },
  honest: { get title() { return t('Honest chain'); }, get text() { return t('The chain the merchant sees. Its first block holds the payment to the merchant.'); } },
  attacker: { get title() { return t('Attacker’s secret chain'); }, get text() { return t('Blocks the attacker mines without showing them. Its first block pays the same coin back to the attacker, so only one of the two chains can count.'); } },
  ship: { get title() { return t('Merchant ships'); }, get text() { return t('The moment the merchant hands over the goods. From here on, a secret chain with more work would undo the payment.'); } },
  hidden: { get text() { return t('Blocks in the middle of a long row are not drawn. The row’s count includes them.'); } },
  reversed: { get title() { return t('Reversed'); }, get text() { return t('Attempts in which the secret chain got more work than the honest chain after the merchant shipped. The payment was then undone.'); } },
  observed: { get title() { return t('Observed'); }, get text() { return t('Reversed attempts divided by all attempts at this setting. It wobbles with luck and settles as attempts add up.'); } },
  model: { get title() { return t('Model estimate'); }, get text() { return t('The calculated chance for an attacker who never gives up. Here the attacker stops {p0} blocks behind, so observed values can be a little lower.', { p0: GIVE_UP_BEHIND }); } }
});

function defaultRandom() {
  return globalThis.crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
}

function rowItems(count, kind, shipAt) {
  const numbers = count > ROW_LIMIT
    ? [...Array.from({ length: ROW_HEAD }, (_, index) => index + 1), null,
      ...Array.from({ length: ROW_TAIL }, (_, index) => count - ROW_TAIL + index + 1)]
    : Array.from({ length: count }, (_, index) => index + 1);
  const items = [];
  if (shipAt === 0) items.push({ key: 'ship', ship: true });
  for (const number of numbers) {
    if (number === null) {
      items.push({ key: 'gap', hidden: count - ROW_HEAD - ROW_TAIL });
      continue;
    }
    items.push({ key: number, number, kind });
    if (shipAt === number) items.push({ key: 'ship', ship: true });
  }
  return items;
}

// The last block both chains share, with one line to each chain.
function SharedStart() {
  return <div className="double-spend-start">
    <LabBlock context={t('Shared start')} start={t('start')}>
      <p>{t('Up to this block, both chains are the same. The attacker’s coin comes from this shared history.')}</p>
      <p>{t('Each chain spends that coin in its own Block 1. Only the chain with more work counts, so only one of the two payments does.')}</p>
    </LabBlock>
    <span className="double-spend-fork" aria-hidden="true" />
  </div>;
}

// The two visible rows share the original draw order. Even an abbreviated
// row keeps the merchant's exact place in it.
function timing({ blocks, shippedAfter, reversed }) {
  const interval = Math.min(275, 2300 / blocks.length);
  const at = { honest: [], attacker: [], ship: shippedAfter * interval };
  blocks.forEach((side, i) => {
    const afterShip = i >= shippedAfter;
    const breaksTie = afterShip && reversed && i === blocks.length - 1;
    at[side].push(i * interval + (afterShip ? 600 : 0) + (breaksTie ? 300 : 0));
  });
  return at;
}

function showAttempt(root, animate) {
  let end = 0;
  for (const tile of root.querySelectorAll('[data-at]')) {
    const delay = Number(tile.dataset.at);
    end = Math.max(end, delay);
    animate(tile, [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { delay, duration: 220 });
  }
  // The ship marker or the overtaking block may be beyond the edge of a
  // narrow track. Keep the two turning points readable above the controls.
  for (const caption of root.querySelectorAll('[data-moment]')) {
    const delay = Number(caption.dataset.moment);
    const duration = Number(caption.dataset.hold);
    animate(caption, [{ opacity: 0 }, { opacity: 1, offset: .15 }, { opacity: 1, offset: .9 }, { opacity: 0 }],
      { delay, duration, fill: 'none' });
    end = Math.max(end, delay + duration - 180);
  }
  for (const label of root.querySelectorAll('.double-spend-count, .double-spend-summary')) {
    animate(label, [{ opacity: 0 }, { opacity: 1 }], { delay: end + 180, duration: 200 });
  }
}

function ChainRow({ id, kind, label, count, shipAt, at }) {
  const drawn = count !== null;
  const items = drawn ? rowItems(count, kind, shipAt) : [];
  return <div className={`double-spend-row is-${kind}`}>
    <h3><span id={id} {...term(kind)}>{label}</span> {drawn && <span className="double-spend-count">{blocksText(count)}</span>}</h3>
    {drawn && items.length > 0 ? <ol className="double-spend-chips" aria-labelledby={id}>
      {items.map(item => item.ship
        ? <li key={item.key} data-at={at.ship} className="double-spend-ship"><span {...term('ship')}>{t('Merchant ships')}</span></li>
        : item.hidden !== undefined
          ? <li key={item.key} data-at={at[kind][ROW_HEAD]} className="double-spend-gap"><span {...term('hidden')}>{t('{n} more', { n: item.hidden })}</span></li>
          : <li key={item.key} data-at={at[kind][item.number - 1]} className={`double-spend-chip${item.number === 1 ? ' is-payment' : ''}`}
            aria-label={item.number === 1 ? t('Block 1, {p0}', { p0: kind === 'honest' ? t('pays the merchant') : t('pays the coin back') }) : t('Block {p0}', { p0: item.number })}>
            <LabBlock context={label} position={item.number}>
              <p>{kind === 'honest' ? t('Block 1 pays the merchant.') : t('Block 1 pays the coin back to the attacker.')}</p>
              <p>{count === 1 ? t('This is the only block on this branch.')
                : t('From here to the end of this chain: {remaining} of {count} blocks, including this one. On this chain, the block has that many confirmations.', { remaining: count - item.number + 1, count })}</p>
            </LabBlock>
          </li>)}
    </ol> : <div className="double-spend-chips" aria-hidden="true">
      {drawn ? <span className="double-spend-none">{t('No blocks')}</span> : [1, 2, 3, 4].map(slot => <span key={slot} className="double-spend-slot" />)}
    </div>}
  </div>;
}

export function DoubleSpendExperiment({ link, onLessonEvent, coach = null, random = defaultRandom }) {
  const id = useId();
  const runRef = useRef(null);
  const [share, setShare] = useState(25);
  const [confirmations, setConfirmations] = useState(0);
  const [last, setLast] = useState(null);
  const [batch, setBatch] = useState(null);
  const batchShown = batch !== null;
  // Clearing a later batch must not play the old single attempt again.
  const { picture, replay, finish } = useLabReplay(last, showAttempt);
  const [results, setResults] = useState([]);
  // Keep the most recent batch separate from the totals (which include single attempts).
  function feedback() {
    const shown = batch ?? last;
    if (!shown) return waitingFor(confirmations);
    if (shown.share !== share || shown.confirmations !== confirmations) {
      if (!batch) return t('New setting · {wait} Run one attempt to try this choice.', { wait: waitingFor(confirmations) });
      if (share === batch.share && confirmations === 6 && batch.confirmations === 0) {
        return t('New setting · The payment block plus five more. The last batch used immediate shipping. Run {count} attempts again.', { count: BATCH });
      }
      return t('New setting · {share}% and {wait}. The last batch used {previous}% and {before}. Run {count} attempts again.',
        { share, wait: confirmationsText(confirmations), previous: batch.share, before: confirmationsText(batch.confirmations), count: BATCH });
    }
    if (!batch) return last.reversed
      ? t('Payment reversed: the secret chain had more work after the merchant shipped.')
      : t('The attacker gave up {p0} blocks behind. The payment stays.', { p0: GIVE_UP_BEHIND });
    const { reversed } = batch;
    if (confirmations === 0) {
      return t('Shipped immediately · At {share}% hash power, the model reversed {reversed} of {count} payments.', { share, reversed, count: BATCH });
    }
    const immediate = results.find(row => row.share === share && row.confirmations === 0)?.latestBatch;
    const wait = confirmationsText(confirmations);
    return immediate == null
      ? t('At {share}% hash power and {wait}, the model reversed {reversed} of {count} payments. One sample gives no guarantee.', { share, reversed, count: BATCH, wait })
      : t('At {share}% hash power and {wait}, the model reversed {reversed} of {count} payments, compared with {immediate} of {count} with immediate shipping. One sample gives no guarantee.', { share, reversed, count: BATCH, wait, immediate });
  }

  function record(attempts, reversed) {
    setResults(rows => {
      const latest = attempts === BATCH ? { latestBatch: reversed } : {};
      const known = rows.some(row => row.share === share && row.confirmations === confirmations);
      const next = known
        ? rows.map(row => row.share === share && row.confirmations === confirmations
          ? { ...row, ...latest, attempts: row.attempts + attempts, reversed: row.reversed + reversed } : row)
        : [...rows, { share, confirmations, attempts, reversed, ...latest }];
      return [...next].sort((a, b) => a.share - b.share || a.confirmations - b.confirmations);
    });
    onLessonEvent?.({ type: 'double_spend_run', share, confirmations, attempts, reversed });
  }

  function runOne() {
    const attempt = runAttempt({ share, confirmations, random });
    setBatch(null);
    setLast({ ...attempt, share, confirmations, at: timing(attempt) });
    record(1, attempt.reversed ? 1 : 0);
  }

  function runMany() {
    finish();
    const sample = runBatch({ share, confirmations, count: BATCH, random });
    setBatch({ share, confirmations, reversed: sample.reversed });
    record(sample.attempts, sample.reversed);
  }

  const atShip = last ? last.blocks.slice(0, last.shippedAfter).filter(block => block === 'attacker').length : 0;

  const overtakes = last?.reversed && last.shippedAfter < last.blocks.length;
  // Both rows share one scale, so their lengths compare. The ship marker takes about a block,
  // the shared start with its lines a little more.
  const columns = 1.4 + (last ? Math.max(6, rowItems(last.honest, 'honest', last.confirmations).length + .5, rowItems(last.attacker, 'attacker', null).length) : 6);

  return <section className="double-spend stage-view" aria-labelledby={`${id}-title`}>
    <div className="stage">
      <StageHead id={`${id}-title`} title={t('What difference does waiting make?')} link={link}
        lead={t('An attacker pays the merchant, then secretly mines a second chain from the same start that pays the coin back. If it gets more work than the honest chain, the payment disappears.')}
        pill={last && <StagePill tone={last.reversed ? 'bad' : 'ok'}>{last.reversed ? t('Payment reversed') : t('Payment stays')}</StagePill>} />
      {!coach && !last && !batchShown && <StageJump target={runRef}>{t('Go to first attempt')}</StageJump>}
      <div ref={picture} tabIndex={-1} className="stage-body double-spend-tracks" role="group" aria-label={t('Last attempt')}>
        <div className="double-spend-chains" style={{ '--cols': columns }}>
          <SharedStart />
          <ChainRow at={last?.at} id={`${id}-honest`} kind="honest" label={t('Honest chain · pays the merchant')} count={last ? last.honest : null} shipAt={last?.confirmations} />
          <ChainRow at={last?.at} id={`${id}-attacker`} kind="attacker" label={t('Attacker’s secret chain · pays the coin back')} count={last ? last.attacker : null} shipAt={null} />
        </div>
        {last && <div className="double-spend-moments">
          <p className="double-spend-summary"><strong>{t('Last single attempt')} · </strong>{t('{share}% attacker · merchant waits for {confirmations}. The secret chain had {blocks} when the goods were shipped.', {
            share: last.share, confirmations: confirmationsText(last.confirmations), blocks: blocksText(atShip) })}</p>
          <strong aria-hidden="true" data-moment={last.at.ship} data-hold="600">
            {t('At shipment · honest {honest}, secret {secret}', { honest: last.confirmations, secret: atShip })}
          </strong>
          {overtakes && last.honest > 0 && <strong aria-hidden="true" data-moment={last.at.attacker.at(-1) - 300} data-hold="300">
            {t('Tie · {n} to {n}', { n: last.honest })}
          </strong>}
        </div>}
      </div>
      <p className="stage-say" role="status">{feedback()}</p>
      <div className="double-spend-bar" role="group" aria-label={t('Try your own settings')}>
        <fieldset className="stage-field">
          <legend><span {...term('share')}>{t('Attacker hash share')}</span></legend>
          <div className="stage-seg">
            {SHARES.map(value => <button key={value} type="button" aria-pressed={share === value}
              {...hint('share-option', value)} onClick={() => setShare(value)}>{percentText(value)}</button>)}
          </div>
        </fieldset>
        <fieldset className="stage-field">
          <legend><span {...term('confirmations')}>{t('The merchant waits for this many confirmations')}</span></legend>
          <div className="stage-seg">
            {CONFIRMATIONS.map(value => <button key={value} type="button" aria-pressed={confirmations === value}
              aria-label={confirmationsText(value)} {...hint('confirmations-option', value)} onClick={() => setConfirmations(value)}>{value}</button>)}
          </div>
        </fieldset>
        <div className="stage-actions">
          <CoachMark target="chain-lab.confirmations-run" coach={coach}>
            <button ref={runRef} type="button" className="btn btn-emphasized" {...hint('run')} onClick={runOne}>{t('Run one attempt')}</button>
          </CoachMark>
          <CoachMark target="chain-lab.confirmations-batch" coach={coach}>
            <button type="button" className="btn btn-default" {...hint('batch')} onClick={runMany}>{t('Run {n} attempts', { n: BATCH })}</button>
          </CoachMark>
        </div>
      </div>
      {last && <LabReplay onShow={replay}>
        {batchShown ? t('Last single attempt') : overtakes
          ? t('A tie keeps the payment. The next secret block reverses it.')
          : last.reversed ? t('The secret chain already led at shipment.') : t('The payment stands. The attacker gave up.')}
      </LabReplay>}
    </div>

    <ShippingQuestion random={random} guided={coach?.mission === 'wait-for-confirmations'} />
    {results.length > 0 && <section className="stage-card" aria-labelledby={`${id}-results`}>
        <h3 id={`${id}-results`}>{t('Results this visit')}</h3>
        <div className="double-spend-results">
          <table aria-labelledby={`${id}-results`}>
            <thead><tr>
              <th scope="col"><span {...term('share')}>{t('Attacker hash share')}</span></th>
              <th scope="col"><span {...term('confirmations')}>{t('Confirmations')}</span></th>
              <th scope="col">{t('Attempts')}</th>
              <th scope="col"><span {...term('reversed')}>{t('Reversed')}</span></th>
              <th scope="col"><span {...term('observed')}>{t('Observed')}</span></th>
              <th scope="col"><span {...term('model')}>{t('Model estimate')}</span></th>
            </tr></thead>
            <tbody>{results.map(row => <tr key={`${row.share}-${row.confirmations}-${row.attempts}`}>
              <th scope="row">{percentText(row.share)}</th>
              <td>{row.confirmations}</td>
              <td>{row.attempts.toLocaleString(locale())}</td>
              <td>{row.reversed.toLocaleString(locale())}</td>
              <td>{percent(row.reversed / row.attempts)}</td>
              <td>{percent(reversalChance(row.share, row.confirmations))}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <button type="button" className="btn btn-default double-spend-clear" {...hint('clear')} onClick={() => { setResults([]); setBatch(null); onLessonEvent?.({ type: 'lesson_reset' }); }}>{t('Clear results')}</button>
      </section>}

    <details className="stage-notes"><summary>{t('How this model works')}</summary>
      <p>{t('Each new block goes to the attacker with the chance of their share. Nothing is hashed, and no real coins or network are involved. The model estimate assumes an attacker who never gives up; here they give up {n} blocks behind. It adapts section 11 of the Bitcoin white paper. Here the attacker must get ahead, not just draw level, so the values differ from the paper’s. Replacing an unconfirmed payment without mining is not modeled.', { n: GIVE_UP_BEHIND })}</p>
    </details>
  </section>;
}
