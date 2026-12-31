import { hint } from '../lib/hints';
import { hint as startHint } from '../lib/hints/start';
import { telemetry } from '../lib/telemetry';
import { useId } from 'react';
import { activeMission, initialProgress, MISSIONS, setSkipped } from '../lib/missions';
import { skipsOf } from '../lib/startChoice';
import { BlockModel } from './workbench/BlockModel';
import { locale, t } from '../i18n.js';
import SealDisc from './SealDisc';
import { StageHead } from './Stage';
import './StartChoice.css';

// SHA-256 of the text "Hello": the fingerprint the second Basics scene opens with.
const HELLO = '185f8db32271fe25f561a6fc938b2e264306ec304eda518007d1764826381969';

// The Starting point question (lib/startChoice.js). Rendered as the main content of the
// `start` view, not as a dialog: it takes no focus and traps nothing, so the top bar
// and the missions stay usable. The menu can open it again.
/** @type {[view: 'basics' | 'chain-lab', lesson: 'copy-problem' | 'repair' | 'nodes' | 'confirmations', title: () => string][]} */
const QUESTIONS = [
  ['basics', 'copy-problem', () => t('Can I spend the same coin twice?')],
  ['chain-lab', 'repair', () => t('Can I change an old block without anyone noticing?')],
  ['chain-lab', 'nodes', () => t('How do two computers agree on a chain?')],
  ['chain-lab', 'confirmations', () => t('Would you ship before the payment is confirmed?')]
];


function ChoiceArrow() {
  return <svg className="start-choice-arrow" viewBox="0 0 20 20" aria-hidden="true">
    <path d="M3 10h14m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

// One coin and its copy: the problem the first scene starts with.
function CoinCopies() {
  return <svg className="start-choice-coins" viewBox="0 0 150 100">
    {/** @type {[number, string][]} */ ([[96, 'is-copy'], [54, '']]).map(([x, look]) => <g key={x} className={look} transform={`translate(${x} 50)`}>
      <circle r="40" className="basics-icon-coin" /><circle r="30" className="basics-icon-coin-ring" />
      <path d="M-9-7 0-14v28m-9 0H9" className="basics-icon-coin-value" />
    </g>)}
  </svg>;
}

// Preview exactly the change made by useMissionProgress.choose, including prior completions.
function playText(progress) {
  const skips = skipsOf('play');
  const next = setSkipped(progress, skips);
  const mission = activeMission(next);
  const count = next.skipped?.length ?? 0;
  const start = mission
    ? t('Your course starts at mission {number}.', { number: MISSIONS.indexOf(mission) + 1 })
    : count ? t('You’ve finished all the missions you didn’t skip.') : t('You’ve finished the course.');
  const back = count === 0 ? '' : count === 1
    ? t('Return to the skipped mission via “Choose a starting point”.')
    : count === skips.length ? t('Return to the first {count} missions via “Choose a starting point”.', { count })
    : t('Return to {count} skipped missions via “Choose a starting point”.', { count });
  return [t('Play freely in Panorama.'), start, back].filter(Boolean).join(' ');
}

export function StartChoice({ current = null, progress = initialProgress(), onChoose, resume, onResume }) {
  const titleId = useId();
  /** @type {{ id: import('../lib/startChoice').Choice, title: string, picture: import('react').ReactNode, text: string }[]} */
  const choices = [
    {
      id: 'new', title: t('Bitcoin is new to me'), picture: <CoinCopies />,
      text: t('Start with a coin Alice can copy. In six short scenes, discover how a blockchain keeps track of who spent it. About five minutes.')
    },
    {
      id: 'hash', title: t('I know what a hash is'), picture: <SealDisc hash={HELLO} />,
      text: t('Know why a small change usually gives a very different hash? Start with the copy problem, use technical terms and skip two hash exercises.')
    },
    {
      id: 'play', title: t('Just let me play'), picture: <span className="start-choice-model"><BlockModel /></span>,
      text: playText(progress)
    }
  ];
  return (
    <section className="start-choice stage-view" aria-labelledby={titleId}>
      <div className="stage">
        <StageHead id={titleId} title={<span className="start-choice-heading">{t('Where do you want to start?')}</span>}
          lead={<>
            {!resume && <a className="start-fees" href={locale() === 'de' ? '/de/lessons/fees/' : '/lessons/fees/'} {...startHint('start.fees')}>
              {t('Why is my Bitcoin payment still waiting?')} <span aria-hidden="true">→</span>
            </a>}
            <span>{t('You can change your choice under “Choose a starting point” in the menu.')}</span>
          </>} />
        {resume && <button type="button" className="start-choice-option is-primary start-resume" {...startHint('lesson.resume')} onClick={() => {
          void telemetry.track('start_chosen', { choice: 'resume' });
          onResume();
        }}>
          <span className="start-choice-title">{t('Resume Basics ·')} {resume}</span>
          <ChoiceArrow />
        </button>}
        <ul className="start-choice-list">
          {choices.map(choice => (
            <li key={choice.id}>
              <button type="button" className={`start-choice-option${!resume && choice.id === 'new' ? ' is-primary' : ''}`}
                aria-current={current === choice.id ? 'true' : undefined} {...startHint(`start.${choice.id}`)} onClick={() => onChoose?.(choice.id)}>
                <span className="start-choice-picture" aria-hidden="true">{choice.picture}</span>
                <span className="start-choice-title">
                  {choice.title}
                  {current === choice.id && <>{' '}<span className="start-choice-current">{t('current')}</span></>}
                </span>
                <span className="start-choice-text">{choice.text}</span>
                <ChoiceArrow />
              </button>
            </li>
          ))}
        </ul>
      </div>
      <section className="stage-card start-questions" aria-labelledby={`${titleId}-questions`}>
        <h3 id={`${titleId}-questions`}><span {...startHint('lesson.questions')}>{t('Try a question without changing your starting point')}</span></h3>
        <ul>
          {QUESTIONS.map(([view, lesson, title]) => <li key={lesson}><a className="btn btn-default" href={`#/${view}/${lesson}`} {...startHint(`start.${lesson}`)}
            onClick={() => { void telemetry.track('start_chosen', { choice: 'question', view, lesson }); }}>{title()}</a></li>)}
          <li><a className="btn btn-default" href={locale() === 'de' ? '/de/lessons/' : '/lessons/'} {...hint('lesson.labs')}>{t('All Bitcoin experiments')} →</a></li>
        </ul>
      </section>
    </section>
  );
}
