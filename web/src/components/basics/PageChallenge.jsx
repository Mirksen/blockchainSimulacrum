import { useState } from 'react';
import { createHints } from '../../lib/hints';
import { telemetry } from '../../lib/telemetry';
import { inspectPages, repairPages } from '../../lib/sealedPages';
import SealDisc from '../SealDisc';
import './Basics.css';
import './PageChallenge.css';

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

const { hint, term } = createHints({
  seal: { text: 'The print comes from the seal saved on this page. The characters show the start and end of that seal.' },
  link: { text: 'This is the copy of the preceding page’s seal stored on this page.' },
  reason: { text: 'You can write your prediction in your own words or leave this blank. Try again clears your answer.' },
  repair: relink => ({ text: relink
    ? 'Copy the new seal from page 2 into page 3, then find a fitting seal for page 3.'
    : 'Find a seal for the edited text. Leave the other pages as they are.' }),
  retry: { text: 'Restore the three original pages and clear your prediction and reason.' },
  back: { text: 'Return to the Sealed pages lesson. Your answer stays only in this exercise.' },
  predict: { text: 'Select each page you think will need a new seal.' },
  none: { text: 'Choose this if you think the whole chain will still be valid after the edit.' },
  reveal: ready => ({ text: ready
    ? 'Change the text on page 2 and see which seals need replacing.'
    : 'Choose at least one page or No pages to check your prediction.' }),
});

function SealValue({ value }) {
  return <code title={value}>{value.slice(0, 6)}…{value.slice(-2)}</code>;
}

function NotebookPage({ page, index, before, check, revealed }) {
  const first = original[index];
  const replaced = page.seal !== first.seal;
  const stale = before && page.previous !== before.seal;
  const observation = stale ? `This page still points to the old seal on page ${index}.`
    : replaced ? 'The replacement seal fits.' : observations[check.status];

  return <li className="challenge-sheet" data-check={revealed ? check.status : undefined}>
    {before && <span className={`challenge-link${stale ? ' is-stale' : ''}`} aria-hidden="true">
      {stale && <svg viewBox="0 0 16 16" width="16" height="16"><path d="M4 4l8 8m0-8-8 8" /></svg>}
    </span>}
    <div className="challenge-copy">
      <span className="challenge-page">Page {index + 1}</span>
      <strong>{page.text}</strong>
    </div>
    <div className="challenge-imprint"><SealDisc hash={page.seal} /></div>
    <dl className="challenge-values">
      <div><dt {...term('seal')}>Stored seal</dt><dd><SealValue value={page.seal} /></dd></div>
      {before ? <div className={stale ? 'is-stale' : undefined}>
        <dt {...term('link')}>From page {index}</dt><dd><SealValue value={page.previous} /></dd>
      </div> : <div><dt>Previous page</dt><dd>None</dd></div>}
      {revealed && check.current !== page.seal && <div className="is-stale">
        <dt>With the edit</dt><dd><SealValue value={check.current} /></dd>
      </div>}
      {replaced && <div><dt>Replaced</dt><dd><s><SealValue value={first.seal} /></s></dd></div>}
    </dl>
    {revealed && <p className="challenge-observation">{observation}</p>}
  </li>;
}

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
    <p className="challenge-prompt">Page 2 {revealed ? 'changed' : 'will change'} from “{texts[1]}” to <strong>“{changedText}”</strong>.
      {!revealed && ' Predict which pages need new seals to make the chain valid again.'}</p>
    <ol className="challenge-notebook" aria-label="Notebook pages">
      {pages.map((page, i) => <NotebookPage key={i} page={page} index={i} before={pages[i - 1]}
        check={checks.pages[i]} revealed={revealed} />)}
    </ol>
    {revealed && <section className="challenge-comparison" aria-label="Compare your prediction">
      <p role="status">{matched ? 'Your prediction matches the checks.' : 'Your selection differed from the pages that needed new seals.'}</p>
      <p role="status">{checks.valid ? 'All three pages fit together again. Page 1 kept its original seal.' :
        nextBroken === 1 ? 'Start by sealing the changed text on page 2.' :
        'Page 2 now fits. Update the link on page 3 and seal it again.'}</p>
      <div className="challenge-actions">
        {!checks.valid && <button type="button" className="btn btn-emphasized" onClick={repairNext} {...hint('repair', nextBroken === 2)}>
          {nextBroken === 1 ? 'Reseal page 2' : 'Relink and reseal page 3'}
        </button>}
        <button type="button" className={`btn ${checks.valid ? 'btn-emphasized' : 'btn-default'}`} onClick={reset} {...hint('retry')}>Try again</button>
      </div>
    </section>}
    <div className="challenge-response">
      <fieldset disabled={revealed}>
        <legend>Choose every page that needs a new seal</legend>
        <div className="challenge-choices">
          {texts.map((_, i) => <label key={i} {...hint('predict')}>
            <input type="checkbox" checked={prediction?.includes(i) ?? false} onChange={() => togglePage(i)} /> Page {i + 1}
          </label>)}
          <label {...hint('none')}>
            <input type="checkbox" checked={prediction?.length === 0}
              onChange={event => setPrediction(event.target.checked ? [] : null)} /> No pages
          </label>
        </div>
      </fieldset>
      <div className="challenge-reason">
        <label htmlFor="page-reason">Why? Give your reason here or say it aloud.</label>
        <textarea id="page-reason" maxLength={500} rows={2} value={reason} readOnly={revealed} {...hint('reason')}
          onChange={event => setReason(event.target.value)} placeholder="Your explanation stays on this page." />
      </div>
    </div>
    <div className="challenge-actions">
      {!revealed && <span className="hint-wrap" {...hint('reveal', ready)}>
        <button type="button" className="btn btn-emphasized" disabled={!ready} onClick={() => {
          setPages(edited);
          void telemetry.track('experiment_action', { view: 'page-challenge', action: 'prediction_revealed', correct: matched });
        }}>Change page 2 and check</button>
      </span>}
      <a className="btn btn-transparent" href="#/basics/sealed-pages" {...hint('back')}>Back to Sealed pages</a>
    </div>
  </section>;
}
