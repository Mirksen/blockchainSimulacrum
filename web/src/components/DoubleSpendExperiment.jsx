import { useId, useState } from 'react';
import { CONFIRMATIONS, GIVE_UP_BEHIND, SHARES, reversalChance, runAttempt, runBatch } from '../lib/doubleSpendLab';
import { createHints } from '../lib/hints';
import { ShippingQuestion } from './ShippingQuestion';
import { LabBlock } from './LabBlock';
import { CoachMark } from './workbench/CoachMark';
import './DoubleSpendExperiment.css';

const BATCH = 100;
// A row longer than this shows its first and last blocks around a count of the hidden ones.
const ROW_LIMIT = 16;
const ROW_HEAD = 6; // Covers the ship marker, which comes after at most 6 honest blocks.
const ROW_TAIL = 8;

const blocksText = count => `${count} ${count === 1 ? 'block' : 'blocks'}`;
const confirmationsText = count => `${count} ${count === 1 ? 'confirmation' : 'confirmations'}`;
const percent = value => `${(value * 100).toFixed(2)} %`;

const { hint, term } = createHints({
  share: { title: 'Attacker hash share', text: 'The attacker’s part of all hash power. Each new block goes to the attacker with this chance, otherwise to the honest network.' },
  'share-option': share => ({ text: `Give the attacker ${share} % of the hash power. The next runs use this share; results for each setting are kept apart in the table.` }),
  confirmations: { title: 'Confirmations', text: 'The number of honest blocks that hold or build on the payment. The merchant ships the goods once the honest chain has this many.' },
  'confirmations-option': count => ({ text: count === 0
    ? 'The merchant ships as soon as the payment is broadcast, before any block holds it.'
    : `The merchant ships once ${count === 1 ? 'the block holding the payment is' : `${count} honest blocks are`} on the honest chain.` }),
  run: { text: `Draw blocks one by one until the attacker wins or gives up ${GIVE_UP_BEHIND} blocks behind. The attempt is drawn below and added to the table.` },
  batch: { text: `Run ${BATCH} attempts with these settings and add them to the table. The drawing keeps your last single attempt.` },
  clear: { text: 'Remove every row from the results table. Your settings and the last attempt stay.' },
  honest: { title: 'Honest chain', text: 'The chain the merchant sees. Its first block holds the payment to the merchant.' },
  attacker: { title: 'Attacker’s secret chain', text: 'Blocks the attacker mines without showing them. Its first block pays the same coin back to the attacker, so only one of the two chains can count.' },
  ship: { title: 'Merchant ships', text: 'The moment the merchant hands over the goods. From here on, a secret chain with more work would undo the payment.' },
  hidden: { text: 'Blocks in the middle of a long row are not drawn. The row’s count includes them.' },
  reversed: { title: 'Reversed', text: 'Attempts in which the secret chain got more work than the honest chain after the merchant shipped. The payment was then undone.' },
  observed: { title: 'Observed', text: 'Reversed attempts divided by all attempts at this setting. It wobbles with luck and settles as attempts add up.' },
  model: { title: 'Model estimate', text: `The calculated chance for an attacker who never gives up. Here the attacker stops ${GIVE_UP_BEHIND} blocks behind, so observed values can be a little lower.` }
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

function ChainRow({ id, kind, label, count, shipAt }) {
  return <div className={`double-spend-row is-${kind}`}>
    <h4><span id={id} {...term(kind)}>{label}</span> <span className="double-spend-count">{blocksText(count)}</span></h4>
    {count === 0 && shipAt === null ? <p className="double-spend-empty">No blocks</p>
      : <ol className="double-spend-chips" aria-labelledby={id}>
        {rowItems(count, kind, shipAt).map(item => item.ship
          ? <li key={item.key} className="double-spend-ship"><span {...term('ship')}>Merchant ships</span></li>
          : item.hidden !== undefined
            ? <li key={item.key} className="double-spend-gap"><span {...term('hidden')}>{item.hidden} more</span></li>
            : <li key={item.key} className={`double-spend-chip${item.number === 1 ? ' is-payment' : ''}`}
              aria-label={item.number === 1 ? `Block 1, ${kind === 'honest' ? 'pays the merchant' : 'pays the coin back'}` : `Block ${item.number}`}>
              <LabBlock context={label} position={item.number}>
                <p>{kind === 'honest' ? 'Block 1 pays the merchant.' : 'Block 1 pays the coin back to the attacker.'}</p>
                <p>{count - item.number + 1} of {count} blocks from here to the tip, including this one.</p>
              </LabBlock>
            </li>)}
      </ol>}
  </div>;
}

export function DoubleSpendExperiment({ onLessonEvent, coach = null, random = defaultRandom }) {
  const id = useId();
  const [share, setShare] = useState(25);
  const [confirmations, setConfirmations] = useState(0);
  const [last, setLast] = useState(null);
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState('Choose the settings, then run one attempt.');

  function record(attempts, reversed) {
    setResults(rows => {
      const known = rows.some(row => row.share === share && row.confirmations === confirmations);
      const next = known
        ? rows.map(row => row.share === share && row.confirmations === confirmations
          ? { ...row, attempts: row.attempts + attempts, reversed: row.reversed + reversed } : row)
        : [...rows, { share, confirmations, attempts, reversed }];
      return [...next].sort((a, b) => a.share - b.share || a.confirmations - b.confirmations);
    });
    onLessonEvent?.({ type: 'double_spend_run', share, confirmations, attempts, reversed });
  }

  function runOne() {
    const attempt = runAttempt({ share, confirmations, random });
    setLast({ ...attempt, share, confirmations });
    setStatus(attempt.reversed
      ? 'Payment reversed: the secret chain had more work after the merchant shipped.'
      : `The attacker gave up ${GIVE_UP_BEHIND} blocks behind. The payment stays.`);
    record(1, attempt.reversed ? 1 : 0);
  }

  function runMany() {
    const batch = runBatch({ share, confirmations, count: BATCH, random });
    setStatus(`${BATCH} attempts at ${share} % and ${confirmationsText(confirmations)}: ${batch.reversed} reversed.`);
    record(batch.attempts, batch.reversed);
  }

  const atShip = last ? last.blocks.slice(0, last.shippedAfter).filter(block => block === 'attacker').length : 0;

  return <div className="double-spend">
    <ShippingQuestion random={random} guided={coach?.mission === 'wait-for-confirmations'} />
    <h3>Try your own settings</h3>
    <div className="double-spend-settings">
      <fieldset className="double-spend-group">
        <legend><span {...term('share')}>Attacker hash share</span></legend>
        <div className="double-spend-options">
          {SHARES.map(value => <button key={value} type="button" className="btn btn-default" aria-pressed={share === value}
            {...hint('share-option', value)} onClick={() => setShare(value)}>{value} %</button>)}
        </div>
      </fieldset>
      <fieldset className="double-spend-group">
        <legend><span {...term('confirmations')}>Merchant waits for</span></legend>
        <div className="double-spend-options">
          {CONFIRMATIONS.map(value => <button key={value} type="button" className="btn btn-default" aria-pressed={confirmations === value}
            aria-label={confirmationsText(value)} {...hint('confirmations-option', value)} onClick={() => setConfirmations(value)}>{value}</button>)}
          <span className="double-spend-unit" aria-hidden="true">confirmations</span>
        </div>
      </fieldset>
    </div>

    <div className="double-spend-actions">
      <CoachMark target="chain-lab.confirmations-run" coach={coach}>
        <button type="button" className="btn btn-emphasized" {...hint('run')} onClick={runOne}>Run one attempt</button>
      </CoachMark>
      <CoachMark target="chain-lab.confirmations-batch" coach={coach}>
        <button type="button" className="btn btn-default" {...hint('batch')} onClick={runMany}>Run {BATCH} attempts</button>
      </CoachMark>
    </div>
    <p className="double-spend-status" role="status">{status}</p>

    <section className="double-spend-last" aria-labelledby={`${id}-last`}>
      <h3 id={`${id}-last`}>Last attempt</h3>
      {last ? <>
        <p className="double-spend-summary">{last.share} % attacker · merchant waits for {confirmationsText(last.confirmations)} ·{' '}
          <strong className={last.reversed ? 'is-reversed' : 'is-kept'}>{last.reversed ? 'Payment reversed' : 'Payment stays'}</strong></p>
        <ChainRow id={`${id}-honest`} kind="honest" label="Honest chain · pays the merchant" count={last.honest} shipAt={last.confirmations} />
        <ChainRow id={`${id}-attacker`} kind="attacker" label="Attacker’s secret chain · pays the coin back" count={last.attacker} shipAt={null} />
        <p className="double-spend-summary">When the merchant shipped, the secret chain had {blocksText(atShip)}.</p>
      </> : <p className="double-spend-empty">No attempt yet.</p>}
    </section>

    {results.length > 0 && <div className="double-spend-results">
      <table>
        <caption>Results this visit</caption>
        <thead><tr>
          <th scope="col"><span {...term('share')}>Attacker hash share</span></th>
          <th scope="col"><span {...term('confirmations')}>Confirmations</span></th>
          <th scope="col">Attempts</th>
          <th scope="col"><span {...term('reversed')}>Reversed</span></th>
          <th scope="col"><span {...term('observed')}>Observed</span></th>
          <th scope="col"><span {...term('model')}>Model estimate</span></th>
        </tr></thead>
        <tbody>{results.map(row => <tr key={`${row.share}-${row.confirmations}`}>
          <th scope="row">{row.share} %</th>
          <td>{row.confirmations}</td>
          <td>{row.attempts.toLocaleString('en')}</td>
          <td>{row.reversed.toLocaleString('en')}</td>
          <td>{percent(row.reversed / row.attempts)}</td>
          <td>{percent(reversalChance(row.share, row.confirmations))}</td>
        </tr>)}</tbody>
      </table>
      <button type="button" className="btn btn-transparent" {...hint('clear')} onClick={() => { setResults([]); onLessonEvent?.({ type: 'lesson_reset' }); }}>Clear results</button>
    </div>}

    <p className="chain-lab-note">Blocks are drawn by hash share: each new block goes to the attacker with the chance of its share. Nothing is hashed, and no real coins or network are involved. The model estimate assumes an attacker who never gives up; here the attacker gives up {GIVE_UP_BEHIND} blocks behind.</p>
  </div>;
}
