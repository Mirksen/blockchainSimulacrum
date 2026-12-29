import { useLayoutEffect, useRef, useState } from 'react';
import { answer, intervalMinutes, payouts } from './models.js';
import { NetworkLab } from './NetworkLab.jsx';
import { percent } from './percent.js';
import { catalog } from './catalog.js';
import { Transfer } from './Transfer.jsx';

export function Prediction({ lesson, de, submit, letters = undefined, firstChoice }) {
  const [picked, setPicked] = useState(null);
  return <form className="prediction" onSubmit={event => {
    event.preventDefault();
    if (picked !== null) submit(picked);
  }}>
    <fieldset aria-label={lesson.question}>
      {lesson.options.map((option, i) => <label key={i}>
        <input type="radio" ref={i === 0 ? firstChoice : undefined} name="choice" checked={picked === i} onChange={() => setPicked(i)} />
        {letters && <b>{letters[i]}</b>}{option}
      </label>)}
    </fieldset>
    <button className="btn btn-emphasized" disabled={picked === null}>{de ? 'Vorhersage abgeben' : 'Submit prediction'}</button>
  </form>;
}

function Measure({ title, amount, max, unit }) {
  return <div className="measure">
    <span>{title}</span><strong>{amount} {unit}</strong>
    <meter aria-label={title} min="0" max={max} value={amount} />
  </div>;
}

function MiningPower({ de }) {
  const [power, setPower] = useState(50);
  const [adjust, setAdjust] = useState(false);
  return <section className="experiment">
    <h2>{de ? 'Mittlere Wartezeit' : 'Expected wait'}</h2>
    <Measure title={de ? 'Vorher' : 'Before'} amount={10} max={40} unit="min" />
    <Measure title={de ? 'Jetzt' : 'Now'} amount={adjust ? 10 : intervalMinutes(power)} max={40} unit="min" />
    <label>{de ? 'Versuche pro Sekunde' : 'Attempts per second'} · {percent(power, de)}
      <select value={power} onChange={event => setPower(Number(event.target.value))}>
        {[25, 50, 100, 200].map(value => <option key={value} value={value}>{percent(value, de)}</option>)}
      </select>
    </label>
    <label><input type="checkbox" checked={adjust} onChange={event => setAdjust(event.target.checked)} />
      {de ? 'Schwierigkeit proportional anpassen' : 'Adjust difficulty proportionally'}</label>
    <p role="status">{de ? 'Schwierigkeit' : 'Difficulty'}: {percent(adjust ? power : 100, de)} · {de ? 'Wartezeit' : 'Wait'}: {adjust ? 10 : intervalMinutes(power)}&nbsp;min</p>
    <p>{de ? 'Eine ideale Anpassung stellt den Mittelwert wieder her. Bitcoin passt die Schwierigkeit nicht sofort an, sondern alle 2.016 Blöcke.' : 'An ideal adjustment restores the average. Bitcoin adjusts every 2,016 blocks, not instantly.'}</p>
  </section>;
}

function Halving({ de }) {
  const [fees, setFees] = useState(2);
  return <section className="experiment">
    <h2>{de ? 'Ertrag pro Block' : 'Earnings per block'}</h2>
    {payouts(fees).map(({ subsidy, total }, i) => <Measure key={subsidy} title={`${(de ? ['Vorher', 'Danach'] : ['Before', 'After'])[i]} · ${subsidy} + ${fees}`} amount={total} max={16} unit={de ? 'Münzen' : 'coins'} />)}
    <label>{de ? 'Gebühren pro Block' : 'Fees per block'} · {fees}
      <input type="range" min="0" max="8" value={fees} onChange={event => setFees(Number(event.target.value))} />
    </label>
  </section>;
}

export function Experiment({ lang, topic }) {
  const de = lang === 'de';
  const lesson = catalog[lang][topic];
  const [guess, setGuess] = useState(null);
  const step = useRef(null);
  const previousGuess = useRef(guess);
  useLayoutEffect(() => {
    if (previousGuess.current === guess) return;
    previousGuess.current = guess;
    // Focus a real choice without selecting it. Some browsers skip radio groups on Tab.
    step.current.focus({ preventScroll: guess === null });
    if (guess === null) step.current.scrollIntoView?.({ block: 'center', behavior: 'instant' });
  }, [guess]);

  if (guess === null) return <Prediction lesson={lesson} de={de} submit={setGuess} firstChoice={step} />;
  const correct = answer(topic);
  return <>
    <div className="verdict" role="status" tabIndex={-1} ref={step}>
      <strong>{guess === correct ? (de ? 'Richtig' : 'Correct') : (de ? 'Nicht ganz' : 'Not quite')} · {lesson.options[correct]}</strong>
      <p>{lesson.why}</p>
    </div>
    {lesson.steps ? <NetworkLab lang={lang} topic={topic} /> : topic === 'power' ? <MiningPower de={de} /> : <Halving de={de} />}
    <Transfer topic={topic} lang={lang} />
    <button className="btn" onClick={() => setGuess(null)}>{de ? 'Erneut vorhersagen' : 'Predict again'}</button>
  </>;
}
