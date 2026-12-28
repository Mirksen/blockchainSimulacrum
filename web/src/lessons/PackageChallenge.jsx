import { useLayoutEffect, useRef, useState } from 'react';
import { Prediction } from './Experiment.jsx';
import { bids, feeRound } from './feeRound.js';
import './PackageChallenge.css';

const correct = bids.findIndex(rate => feeRound(rate).success);
const bytesText = n => `${n} ${n === 1 ? 'byte' : 'bytes'}`;

function Payments({ title, rows }) {
  return <div className="fee-row">
    <strong>{title}</strong>
    <ul aria-label={title}>
      {rows.map(({ id, bid }) => <li key={id} data-payment={id}>
        <b>{id}</b> <span>{bid} sat/B</span>
      </li>)}
    </ul>
  </div>;
}

function Result({ round, de }) {
  const { pair, y, success, space, bytes, x } = round;
  const free = space - bytes;
  const rate = pair && (pair.fee / pair.size).toLocaleString(de ? 'de' : 'en', { maximumFractionDigits: 2 });
  return <div className="fee-outcome" role="status" aria-atomic="true">
    <strong>{success
      ? (de ? 'X und Y kommen zusammen in den Block.' : 'X and Y go into the block together.')
      : (de ? 'X wartet weiter.' : 'X still waits.')}</strong>
    {!y ? <p>{de ? `Die anderen bieten mehr pro Byte. Für X bleiben ${free} Byte frei. X braucht ${x.size} Byte.`
      : `The others bid more per byte. Only ${bytesText(free)} remain for X, which needs ${bytesText(x.size)}.`}</p>
      : pair ? <>
        <p>{success
          ? (de ? 'Y verwendet Münzen aus X. Um die hohe Gebühr zu bekommen, nimmt der Miner zuerst X und danach Y auf.'
            : 'Y spends coins from X. To collect the high fee, the miner includes X first and then Y.')
          : (de ? 'Y braucht X. Zusammen bieten sie weniger pro Byte als die anderen Zahlungen. Danach reicht der Platz für beide nicht mehr.'
            : 'Y needs X. Together they pay less per byte than the other payments. After those, there is too little space for the pair.')}</p>
        <p className="fee-math">X + Y · {pair.fee} sat ÷ {pair.size} {de ? 'Byte' : 'bytes'} ≈ {rate} sat/B</p>
      </> : <p>{de ? 'Y kann jetzt allein in den Block. Die Gebühr von Y hilft X nur, wenn Y die Münzen aus X braucht.'
        : 'Y can now go in alone. Its fee only helps X if Y needs the coins from X.'}</p>}
  </div>;
}

export function PackageChallenge({ lang, lesson }) {
  const de = lang === 'de';
  const [guess, setGuess] = useState(null);
  const [bid, setBid] = useState(0);
  const [linked, setLinked] = useState(true);
  const step = useRef(null);
  const previous = useRef(guess);
  useLayoutEffect(() => {
    if (previous.current === guess) return;
    previous.current = guess;
    step.current.focus({ preventScroll: true });
    step.current.scrollIntoView?.({ block: 'center', behavior: 'instant' });
  }, [guess]);

  const round = feeRound(bid, linked);
  return <>
    {guess === null
      ? <Prediction lesson={lesson} de={de} firstChoice={step} submit={index => {
          setGuess(index);
          setBid(bids[index]);
        }} />
      : <div className="verdict" tabIndex={-1} ref={step}>
          <strong>{guess === correct ? (de ? 'Richtig' : 'Correct') : (de ? 'Nicht ganz' : 'Not quite')}</strong>
          <p>{de ? `Dein Tipp war ${bids[guess]} sat/B.` : `You predicted ${bids[guess]} sat/B.`}{' '}
            {guess === correct
              ? (de ? 'Damit überholt das Paar alle sechs anderen Zahlungen.' : 'That puts the pair ahead of all six other payments.')
              : (de ? `Erhöhe das Gebot für Y auf ${bids[correct]} sat/B und vergleiche die Reihenfolge.`
                : `Raise the bid for Y to ${bids[correct]} sat/B and compare the order.`)}</p>
        </div>}
    <section className="experiment fee-round">
      {guess !== null && <>
        <div className="actions" role="group" aria-label={de ? 'Gebot für Y' : 'Bid for Y'}>
          <h3>{de ? 'Gebot für Y' : 'Bid for Y'}</h3>
          {[0, ...bids].map(value => <button key={value} className="btn" type="button" aria-pressed={bid === value}
            onClick={() => setBid(value)}>{value ? `${value} sat/B` : (de ? 'Ohne Y' : 'No Y')}</button>)}
        </div>
        {bid !== 0 && <label>
          <input type="checkbox" checked={linked} onChange={event => setLinked(event.target.checked)} />
          {de ? 'Y verwendet Münzen aus X' : 'Y spends coins from X'}
        </label>}
      </>}
      <div className="fee-board">
        {guess === null && <h3>{de ? 'Ausgangslage ohne Y' : 'Starting point without Y'}</h3>}
        <Payments title={de ? 'Im Blockvorschlag' : 'Proposed block'} rows={round.included} />
        <Payments title={de ? 'Wartet weiter' : 'Still waiting'} rows={round.waiting} />
        <p>{de ? `${round.bytes} von ${round.space} Byte belegt` : `${round.bytes} of ${round.space} bytes used`}</p>
      </div>
      <Result round={round} de={de} />
      {guess !== null && <p className="transfer">{bid === bids[correct] && !linked
        ? (de ? 'Warum kann Y jetzt ohne X in den Block?' : 'Why can Y get in without X now?')
        : (de ? 'Was passiert bei 20 sat/B mit X, wenn Alice für Y andere Münzen verwendet?'
          : 'At 20 sat/B, what happens to X if Alice uses other coins for Y?')}</p>}
    </section>
    {guess !== null && <button className="btn" onClick={() => { setGuess(null); setBid(0); setLinked(true); }}>
      {de ? 'Erneut vorhersagen' : 'Predict again'}
    </button>}
    <details>
      <summary>{de ? 'Wie kommt die Reihenfolge zustande?' : 'How does the miner choose?'}</summary>
      <p>{de ? `In Panorama haben Zahlungen ${round.space} Byte Platz. Für die Gebühr rechnet jede Wallet hier mit 226 Byte. Tatsächlich sind die Zahlungen 225 oder 226 Byte groß. Deshalb können bei gleichem Gebot die kürzeren zuerst drankommen.`
        : `Panorama allows ${bytesText(round.space)} for payments in this model. Each fee uses an estimate of 226 bytes. The payments here take 225 or 226 bytes, so shorter ones can go first even with the same bid.`}</p>
      <p>{de ? 'Die Aufgabe nutzt die Auswahlregel aus Panorama. Sie verändert weder deine Kette noch deinen Rang. Über den Link bekommen alle dieselbe Aufgabe ohne deine Antwort.'
        : 'The exercise uses Panorama’s selection rule. Your chain and rank stay unchanged. The link gives everyone the same exercise without your answer.'}</p>
    </details>
  </>;
}
