import { useLayoutEffect, useRef, useState } from 'react';
import { useCopy } from '../hooks/useCopy.js';
import { answer, mark, topics } from './models.js';
import { catalog, url } from './catalog.js';
import { Prediction } from './Experiment.jsx';

// A language switch changes the address in place. The answer about the other address goes with its button.
export function CopyLink({ path, de }) {
  return <CopyButton key={path} path={path} de={de} />;
}

function CopyButton({ path, de }) {
  const link = new URL(path, window.location.origin).href;
  const [status, copy] = useCopy(link);
  return <div className="actions"><button className="btn" onClick={copy}>
    {de ? 'Link zur Aufgabe kopieren' : 'Copy exercise link'}
  </button><span role="status">{status === 'copied' ? (de ? 'Link kopiert' : 'Link copied') : status ? link : ''}</span></div>;
}

export function Challenge({ lang }) {
  const [code, setCode] = useState('');
  const de = lang === 'de';
  const topic = topics[code.length];
  const lesson = catalog[lang][topic];
  const result = mark(code);
  const heading = useRef(null);
  const firstChoice = useRef(null);
  const previousCode = useRef(code);
  useLayoutEffect(() => {
    if (previousCode.current === code) return;
    previousCode.current = code;
    const target = firstChoice.current ?? heading.current;
    target.focus({ preventScroll: true });
    heading.current.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    target.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  }, [code]);

  return <>
    {lesson ? <section key={topic}>
      <h2 ref={heading}>{code.length + 1} / {topics.length} · {lesson.name}</h2>
      <p>{lesson.intro}{lesson.hint && ` ${lesson.hint}`}</p><h3>{lesson.question}</h3>
      <Prediction lesson={lesson} de={de} letters="AB" firstChoice={firstChoice} submit={i => setCode(code + 'AB'[i])} />
    </section> : <section>
      <h2 tabIndex={-1} ref={heading}>{result.filter(Boolean).length} / {topics.length} {de ? 'richtig' : 'correct'}</h2>
      <p>{de ? 'Dein Antwortcode' : 'Your answer code'}: <code className="answer-code" role="img" aria-label={code.split('').join(' ')}>{code}</code></p>
      <p>{de ? 'Ein Buchstabe pro Frage: A ist die erste Antwort, B die zweite. Lies den Code vor oder zeige ihn der Lehrkraft. Er ist kein geprüfter Punktestand.' : 'One letter per question: A is the first choice, B the second. Read the code aloud or show your teacher. This is not a verified score.'}</p>
      {topics.map((id, i) => <details key={id}><summary>{catalog[lang][id].name} · {result[i] ? (de ? 'richtig' : 'correct') : (de ? 'noch einmal ansehen' : 'review')}</summary>
        <p>{catalog[lang][id].why}</p><a href={url(lang, id)}>{catalog[lang][id].title}</a>
      </details>)}
      <button className="btn btn-emphasized" onClick={() => setCode('')}>{de ? 'Neue Runde' : 'Play again'}</button>
    </section>}
    <CopyLink path={url(lang, 'challenge')} de={de} />
  </>;
}

export function Classroom({ lang }) {
  const de = lang === 'de';
  const [code, setCode] = useState('');
  const [rows, setRows] = useState([]);
  const challenge = url(lang, 'challenge');
  const parsed = mark(code);
  const counts = topics.map((_, i) => rows.filter(row => row[i]).length);
  const distances = counts.map(count => Math.abs(count - rows.length / 2));
  const closest = Math.min(...distances);
  return <>
    <h2>{de ? '1 · Vorhersagen (5 Minuten)' : '1 · Predict (5 minutes)'}</h2>
    <p>{de ? 'Jede Gruppe öffnet denselben Link. Erst einzeln überlegen, dann pro Frage eine gemeinsame Antwort abgeben.' : 'Each pair opens the same link. Think separately first, then agree on one answer per question.'}</p>
    <a href={challenge}>{new URL(challenge, window.location.origin).href}</a>
    <CopyLink path={challenge} de={de} />
    <h2>{de ? '2 · Vergleichen (5 Minuten)' : '2 · Compare (5 minutes)'}</h2>
    <p>{de ? 'Pro Gruppe genau einmal eingeben. A ist die erste Antwort einer Frage, B die zweite. Gleiche Antworten zählen mehrfach. Die Auswertung bleibt in diesem Tab und verschwindet beim Neuladen.' : 'Enter each pair once. A is the first choice of a question, B the second. Identical answers count separately. Results stay in this tab and disappear on reload.'}</p>
    <form className="actions" onSubmit={event => {
      event.preventDefault();
      if (!parsed) return;
      setRows([...rows, parsed]); setCode(''); /** @type {HTMLFormControlsCollection & { code: HTMLInputElement }} */ (event.currentTarget.elements).code.focus();
    }}>
      <label>{de ? 'Vier Buchstaben (A oder B)' : 'Four letters (A or B)'}
        <input name="code" autoComplete="off" value={code} size={6} onChange={event => setCode(event.target.value.replace(/\s/g, '').toUpperCase())} />
      </label>
      <button className="btn btn-emphasized" disabled={!parsed}>{de ? 'Gruppe zählen' : 'Add pair'}</button>
      <button className="btn" type="button" disabled={!rows.length} onClick={() => setRows(rows.slice(0, -1))}>{de ? 'Letzte entfernen' : 'Undo last'}</button>
    </form>
    <p role="status">{de ? 'Gruppen' : 'Pairs'}: {rows.length}
      <span>{parsed ? (de ? ' · Code vollständig' : ' · Code complete')
        : code && (de ? ' · Genau viermal A oder B eingeben.' : ' · Enter exactly four As or Bs.')}</span>
    </p>
    {rows.length > 0 && <table><caption>{de ? 'Richtige Vorhersagen' : 'Correct predictions'}</caption>
      <tbody>{topics.map((topic, i) => <tr key={topic}>
        <th scope="row">{catalog[lang][topic].name}
          {distances[i] === closest && <small className="discuss">{de ? 'Diskutieren' : 'Discuss'}</small>}
        </th>
        <td><span className="pair-result"><span aria-hidden="true"><i style={{ width: `${100 * counts[i] / rows.length}%` }} /></span>
          {counts[i]} / {rows.length}</span></td></tr>)}</tbody>
    </table>}
    <h2>{de ? '3 · Begründen (10 Minuten)' : '3 · Explain (10 minutes)'}</h2>
    <p>{de ? 'Wählt die Frage, bei der etwa die Hälfte richtig lag. Zwei Gruppen begründen ihre Wahl. Öffnet den Versuch und verändert eine Bedingung.' : 'Pick the question where about half the pairs were right. Hear two pairs explain their choices. Open that lab and change one condition.'}</p>
    <details><summary>{de ? 'Lösungen und Transferfragen' : 'Answers and follow-up questions'}</summary>
      {topics.map(topic => {
        const lesson = catalog[lang][topic];
        return <section key={topic}><h3><a href={url(lang, topic)}>{lesson.name}</a> · {lesson.options[answer(topic)]}</h3>
          <p>{lesson.why}</p><p>{lesson.transfer}</p></section>;
      })}
    </details>
    <button className="btn" onClick={() => window.print()}>{de ? 'Einheit drucken' : 'Print lesson'}</button>
  </>;
}
