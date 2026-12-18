import { hint } from '../lib/hints';
import { telemetry } from '../lib/telemetry';
import { useId } from 'react';
import './StartChoice.css';

// The first-visit question (lib/startChoice.js). Rendered as the main content of the
// `start` view, not as a dialog: it takes no focus and traps nothing, so the top bar
// and the missions stay usable. The menu item Starting point opens it again.
const QUESTIONS = [
  ['basics', 'copy-problem', 'Can I spend the same coin twice?'],
  ['chain-lab', 'repair', 'Can I change an old block without anyone noticing?'],
  ['chain-lab', 'nodes', 'How do two computers agree on a chain?'],
  ['chain-lab', 'confirmations', 'Would you ship before the payment is confirmed?']
];
const CHOICES = [
  { id: 'new', title: 'Hashes are new to me', text: 'Start with a coin Alice can copy. In six short scenes, discover how a blockchain keeps track of who spent it. About five minutes.' },
  { id: 'hash', title: 'I know what a hash is', text: 'Skip the two fingerprint exercises and try finding a hash that starts with zero.' },
  { id: 'play', title: 'Just let me play', text: 'Go straight to the workbench to mine blocks and send coins.' }
];

export function StartChoice({ current = null, onChoose, resume, onResume }) {
  const titleId = useId();
  return (
    <section className="start-choice" aria-labelledby={titleId}>
      <h2 id={titleId} className="start-choice-heading">Where do you want to start?</h2>
      {resume && <button type="button" className="start-choice-option is-primary start-resume" {...hint('lesson.resume')} onClick={() => {
        void telemetry.track('start_chosen', { choice: 'resume' });
        onResume();
      }}>
        <span className="start-choice-title">Resume Basics · {resume}</span>
      </button>}
      <ul className="start-choice-list">
        {CHOICES.map(choice => (
          <li key={choice.id}>
            {/* The beginner path is the one filled primary action of this view. */}
            <button type="button" className={`start-choice-option${!resume && choice.id === 'new' ? ' is-primary' : ''}`}
              aria-current={current === choice.id ? 'true' : undefined} onClick={() => onChoose?.(choice.id)}>
              <span className="start-choice-title">
                {choice.title}
                {current === choice.id && <>{' '}<span className="start-choice-current">current</span></>}
              </span>
              <span className="start-choice-text">{choice.text}</span>
            </button>
          </li>
        ))}
      </ul>
      <a className="start-panorama" href="#/panorama">Open Panorama <span>Watch mining and payments together →</span></a>
      <details className="start-questions">
        <summary {...hint('lesson.questions')}>Try a question</summary>
        {QUESTIONS.map(([view, lesson, title]) => <a key={lesson} href={`#/${view}/${lesson}`}
          onClick={() => { void telemetry.track('start_chosen', { choice: 'question', view, lesson }); }}>{title}</a>)}
      </details>
      <p className="start-choice-foot">To choose again, open Starting point in the menu.</p>
    </section>
  );
}
