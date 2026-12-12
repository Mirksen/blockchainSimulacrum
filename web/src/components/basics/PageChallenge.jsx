import { useState } from 'react';
import { createHints } from '../../lib/hints';
import { telemetry } from '../../lib/telemetry';
import { inspectPages, repairPages } from '../../lib/sealedPages';
import './Basics.css';

const texts = ['Open the notebook', 'Pack three boxes', 'Close the notebook'];
const original = repairPages(texts.map(text => ({ text, number: 0 })), 2).pages;
const changedText = 'Pack four boxes';
const edited = original.map((page, i) => i === 1 ? { ...page, text: changedText } : page);
const predictionChecks = inspectPages(edited, 2).pages;
const observations = {
  fits: 'The original seal still fits.',
  broken: 'The edited text no longer fits its stored seal.',
  'built-on-broken': 'Its own seal still fits the stored link, but the preceding page has changed.'
};

const { hint } = createHints({
  predict: { text: 'Select each page you think will need a new seal.' },
  none: { text: 'Choose this if you think the whole chain will still be valid after the edit.' },
  reveal: ready => ({ text: ready
    ? 'Change the text on page 2 and see which seals need replacing.'
    : 'Choose at least one page or No pages to check your prediction.' }),
});

export function PageChallenge() {
  // An empty selection means "No pages". Null means the learner has yet to answer.
  const [prediction, setPrediction] = useState(null);
  const [reason, setReason] = useState('');
  const [pages, setPages] = useState(original);
  const revealed = pages !== original;
  const checks = inspectPages(pages, 2);
  const nextBroken = checks.pages.findIndex(page => page.status === 'broken');
  const ready = prediction !== null;
  const matched = ready && predictionChecks.every(({ status }, i) => prediction.includes(i) === (status !== 'fits'));

  function repairNext() {
    const end = nextBroken + 1;
    const prefix = repairPages(pages.slice(0, end), 2).pages;
    setPages([...prefix, ...pages.slice(end)]);
    if (end === pages.length) void telemetry.track('experiment_action', { view: 'page-challenge', action: 'pages_repaired' });
  }

  function togglePage(i) {
    setPrediction(previous => {
      const selected = previous ?? [];
      const next = selected.includes(i) ? selected.filter(n => n !== i) : [...selected, i];
      return next.length ? next : null;
    });
  }

  function reset() {
    setPrediction(null);
    setReason('');
    setPages(original);
  }
  return <section className="basics page-challenge" aria-labelledby="challenge-heading">
    <h2 id="challenge-heading">Which seals need replacing?</h2>
    <p>Page 2 will change from “Pack three boxes” to “Pack four boxes”. Predict which pages need new seals to make the chain valid again.</p>
    <ol>
      {pages.map((page, i) => <li key={i}><span className="challenge-page">Page {i + 1}</span> <strong>{page.text}</strong>
        {revealed && <p>{page.seal !== original[i].seal ? 'The replacement seal fits.' :
          i === 2 && checks.pages[i].status === 'broken' ? 'This page still points to the old seal on page 2.' :
          observations[checks.pages[i].status]}</p>}</li>)}
    </ol>
    <fieldset disabled={revealed}>
      <legend>Choose every page that needs a new seal</legend>
      {texts.map((_, i) => <label key={i} {...hint('predict')}>
        <input type="checkbox" checked={prediction?.includes(i) ?? false} onChange={() => togglePage(i)} /> Page {i + 1}
      </label>)}
      <label {...hint('none')}>
        <input type="checkbox" checked={prediction?.length === 0}
          onChange={event => setPrediction(event.target.checked ? [] : null)} /> No pages
      </label>
    </fieldset>
    <label htmlFor="page-reason">Why? Give your reason here or say it aloud.</label>
    <textarea id="page-reason" maxLength={500} rows={2} value={reason} readOnly={revealed}
      onChange={event => setReason(event.target.value)} placeholder="Your explanation stays on this page." />
    {!revealed && <span className="hint-wrap" {...hint('reveal', ready)}>
      <button type="button" className="btn btn-emphasized" disabled={!ready} onClick={() => {
        setPages(edited);
        void telemetry.track('experiment_action', { view: 'page-challenge', action: 'prediction_revealed', correct: matched });
      }}>Change page 2 and check</button>
    </span>}
    {revealed && <section className="challenge-comparison" aria-label="Compare your prediction">
      <p role="status">{matched ? 'Your prediction matches the checks.' : 'Your selection differed from the pages that needed new seals.'}</p>
      <p role="status">{checks.valid ? 'All three pages fit together again. Page 1 kept its original seal.' :
        nextBroken === 1 ? 'Start by sealing the changed text on page 2.' :
        'Page 2 now fits. Update the link on page 3 and seal it again.'}</p>
      {!checks.valid && <button type="button" className="btn btn-emphasized" onClick={repairNext}>
        {nextBroken === 1 ? 'Reseal page 2' : 'Relink and reseal page 3'}
      </button>}
      <button type="button" className="btn btn-default" onClick={reset}>Try again</button>
    </section>}
    <p><a className="btn btn-transparent" href="#/basics/sealed-pages">Back to Sealed pages</a></p>
  </section>;
}
