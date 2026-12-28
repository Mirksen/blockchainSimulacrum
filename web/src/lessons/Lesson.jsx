import { lazy, Suspense } from 'react';
import { Experiment } from './Experiment.jsx';
import { Challenge, Classroom, CopyLink } from './Classroom.jsx';
import { catalog, other, pages, url } from './catalog.js';

const PackageChallenge = lazy(() => import('./PackageChallenge.jsx').then(module => ({ default: module.PackageChallenge })));

function Exercise({ lang, page }) {
  const de = lang === 'de';
  if (page === 'challenge') return <Challenge lang={lang} />;
  if (page === 'classroom') return <Classroom lang={lang} />;
  if (page === 'fee-boost') return <Suspense fallback={<p role="status" data-loading>{de ? 'Aufgabe wird geladen…' : 'Loading exercise…'}</p>}>
    <PackageChallenge lang={lang} lesson={catalog[lang][page]} />
    <CopyLink key={lang} path={url(lang, page)} de={de} />
  </Suspense>;
  if (!page) return <a className="btn btn-emphasized" href={url(lang, 'challenge')}>
    {catalog[lang][''].challenge} →
  </a>;
  return <>
    <Experiment lang={lang} topic={page} />
    <CopyLink path={url(lang, page)} de={de} />
    {catalog[lang][page].steps && <details>
      <summary>{de ? 'Ablauf als Video und Text' : 'Watch the steps or read the transcript'}</summary>
      {/* eslint-disable-next-line jsx-a11y-x/media-has-caption -- the clips are silent, and the list below says each step */}
      <video controls playsInline preload="none" width="920" height="500"
        aria-label={catalog[lang][page].title} src={`/clips/${page}-${lang}.mp4`} />
      <ol>{catalog[lang][page].steps.map(step => <li key={step}>{step}</li>)}</ol>
    </details>}
  </>;
}

// Keep real links (and the generated HTML) for sharing and non-JS navigation.
// A language change alone updates props, not the exercise or its answer state.
export function Lesson({ lang, page, onLanguage }) {
  const { title, intro, question, hint, hintLabel, choose, teachers } = catalog[lang][page];
  const next = other(lang);
  return <>
    <header><a href={`/?lang=${lang}`}>proofofwork.fyi</a>
      <a href={url(next, page)} lang={next} onClick={event => {
        if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        history.pushState(null, '', url(next, page));
        onLanguage(next);
      }}>{next === 'de' ? 'Deutsch' : 'English'}</a></header>
    <main tabIndex={-1}><h1>{title}</h1><p>{intro}</p>
      {hint && <details><summary>{hintLabel}</summary><p>{hint}</p></details>}
      {question && <h2>{question}</h2>}
      <div id="exercise"><Exercise lang={lang} page={page} /></div>
      {!page && <h2>{choose}</h2>}
      <nav>{pages.filter(key => key !== page && (page || (key !== 'challenge' && key !== 'classroom'))).map(key =>
        <a key={key} href={url(lang, key)}>{catalog[lang][key].title}</a>)}</nav>
      {!page && <a className="teacher-link" href={url(lang, 'classroom')}>{teachers}</a>}
    </main>
  </>;
}
