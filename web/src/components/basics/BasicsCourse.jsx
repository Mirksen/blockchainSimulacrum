import { useEffect, useId, useRef, useState } from 'react';
import { t } from '../../i18n.js';
import { MISSIONS, activeMission, activeStep, initialProgress, missionStatus, reduce, textOf } from '../../lib/missions';
import { telemetry } from '../../lib/telemetry';
import { hint } from '../../lib/hints/basics';
import { LessonLink } from '../LessonLink';
import { CopyProblemScene } from './scenes/CopyProblemScene';
import { FingerprintScene } from './scenes/FingerprintScene';
import { OneLetterScene } from './scenes/OneLetterScene';
import { GuessScene } from './scenes/GuessScene';
import { WhyGuessScene } from './scenes/WhyGuessScene';
import { SealedPagesScene } from './scenes/SealedPagesScene';
import { Bridge } from './scenes/Bridge';
import './Basics.css';

// The Basics course: six one-screen scenes (the missions with view 'basics', in track
// order) and a closing Bridge. The learner opens any scene at any time from the stepper;
// the course never switches scenes on its own when progress changes. A done scene shows
// "What you learned" with the one filled Continue, which passes over skipped scenes, then opens the
// Bridge, whose Continue leaves the course (onContinue).
//
// Props: progress (mission progress), tone ('plain' | 'technical'), coach (for CoachMark),
// onLessonEvent(event) (optional), onContinue(), onClose() ("Back to Panorama").

const BRIDGE = 'bridge';
const SCENES = MISSIONS.filter(mission => mission.view === 'basics');

// The scene for a mission id; the Bridge for anything else.
function SceneView({ id, onEvent, ...sceneProps }) {
  // Free practice follows the same success rules in a disposable, scene-local model.
  // Never save it or forward the supplied evidence (hashes, text, etc.) to analytics.
  const practice = useRef(null);
  function observe(event) {
    const { enabled, visit } = telemetry.getSnapshot();
    if (!enabled) return;
    if (practice.current?.visit !== visit) {
      const earlier = SCENES.slice(0, SCENES.findIndex(item => item.id === id));
      practice.current = { visit, progress: { ...initialProgress(), skipped: earlier.map(item => item.id) } };
    }
    const before = practice.current.progress;
    if (before.completed.length) return;
    const after = reduce(before, event);
    if (after === before) return;
    practice.current.progress = after;
    if (before.step === 0 && (after.step > 0 || after.completed.length)) void telemetry.track('practice_started', { mission: id });
    if (after.completed.includes(id)) void telemetry.track('practice_completed', { mission: id });
  }
  const props = { ...sceneProps, onEvent: onEvent ?? observe };
  switch (id) {
    case 'copy-problem': return <CopyProblemScene {...props} />;
    case 'see-a-fingerprint': return <FingerprintScene {...props} guided={Boolean(onEvent)} />;
    case 'change-one-letter': return <OneLetterScene {...props} />;
    case 'change-fingerprint': return <GuessScene {...props} />;
    case 'why-guess': return <WhyGuessScene {...props} />;
    case 'sealed-pages': return <SealedPagesScene {...props} />;
    default: return <Bridge />;
  }
}

const LEDES = {
  'copy-problem': technical => technical
    ? t('Sending digital data creates a copy. How can a digital coin change hands without being spent twice?')
    : t('You can send a photo and still keep it. Great for photos, a disaster for money.'),
  'see-a-fingerprint': () => t('A hash is a fingerprint of data. Type anything and watch.'),
  'change-one-letter': () => t('Two almost identical texts. How similar are their fingerprints?'),
  'change-fingerprint': technical => technical
    ? t('Find a text whose SHA-256 hash starts with 0. Try different inputs until you find a match.')
    : t('Can you find a text whose fingerprint starts with 0? Try different texts, like rolling a die.'),
  'why-guess': technical => technical
    ? t('Who appends the next block when there is no leader?')
    : t('The shared list is a notebook everyone may copy. Who writes the next page when nobody is in charge?'),
  'sealed-pages': technical => technical
    ? t('Each block commits to the hash of its predecessor.')
    : t('Each page gets a seal: a fingerprint of its text and the seal before it.')
};

const STATUS_CLASS = { done: 'done', skipped: 'skipped', active: 'now', locked: 'later' };
const STATUS_WORD = {
  done: () => t('done'), skipped: () => t('skipped'),
  active: () => t('now'), locked: () => t('later')
};

function firstShown(progress, scenes) {
  const active = activeMission(progress);
  return active?.view === 'basics' ? active.id : scenes[0].id;
}

export function BasicsCourse({ scene, onSceneChange, onVisible, onBridge, progress, tone = 'plain', coach = null, onLessonEvent, onContinue, onClose }) {
  const scenes = SCENES;
  const current = progress ?? initialProgress();
  const headingId = useId();
  const outlineId = useId();
  const outlineButton = useRef(null);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [initial, setInitial] = useState(() => firstShown(current, SCENES));
  const shown = scene ?? initial;
  const step = activeStep(current);
  const visible = !current.review && step?.mission.id === shown ? step : null;
  const visibleMission = visible?.mission;
  const visibleStep = visible?.step;
  useEffect(() => {
    if (visibleMission) onVisible?.(visibleMission, visibleStep);
  }, [onVisible, visibleMission, visibleStep]);
  useEffect(() => {
    if (shown === BRIDGE && onBridge && !navigator.connection?.saveData) {
      // A failed warm-up must never interrupt reading or leave the course.
      void onBridge().catch(() => {});
    }
  }, [shown, onBridge]);
  const [generation, setGeneration] = useState(0);
  const heading = useRef(null);
  const navigated = useRef(false);
  const result = useRef(null);

  // After the learner moves to another scene, focus its title so keyboard and screen
  // reader users start at the top of the new scene.
  useEffect(() => {
    if (navigated.current) heading.current?.focus();
    navigated.current = false;
  }, [shown]);

  function open(id) {
    setOutlineOpen(false);
    if (id === shown) { heading.current?.focus(); return; }
    navigated.current = true;
    if (onSceneChange) onSceneChange(id);
    else setInitial(id);
  }
  function dismissOutline(event) {
    if (event.key === 'Escape' && outlineOpen && outlineButton.current?.offsetWidth) {
      setOutlineOpen(false);
      outlineButton.current.focus();
    }
  }

  function next() {
    const scene = SCENES.slice(index + 1).find(candidate => !onLessonEvent || missionStatus(current, candidate.id) !== 'skipped');
    open(scene?.id ?? BRIDGE);
  }
  function reset() {
    setGeneration(count => count + 1);
    if (visible) onLessonEvent?.({ type: 'lesson_reset' });
  }

  const index = scenes.findIndex(mission => mission.id === shown);
  const mission = scenes[index] ?? null;
  const done = mission ? missionStatus(current, mission.id) === 'done' : false;

  const previous = useRef({ shown, done });
  useEffect(() => {
    if (shown === 'copy-problem' && previous.current.shown === shown && !previous.current.done && done) {
      result.current?.scrollIntoView?.({ block: 'nearest' });
    }
    previous.current = { shown, done };
  }, [shown, done]);

  return (
    <section className="basics" aria-labelledby={headingId}>
      <nav className="basics-stepper" aria-label={t('Basics scenes')} onKeyDown={dismissOutline}>
        <button type="button" ref={outlineButton} className="basics-outline-toggle"
          aria-expanded={outlineOpen} aria-controls={outlineId} {...hint('basics.outline')}
          onClick={() => setOutlineOpen(value => !value)}>
          {t('Course outline')}
          <span className="basics-outline-track" aria-hidden="true">
            {SCENES.map(item => <span key={item.id} className={item.id === shown ? 'is-current' : undefined} />)}
          </span>
          <span aria-hidden="true">{outlineOpen ? '−' : '+'}</span>
        </button>
        <ol id={outlineId}>
          {scenes.map((scene, at) => {
            const status = missionStatus(current, scene.id);
            const word = STATUS_WORD[status]();
            const title = textOf(scene.title, tone);
            return (
              <li key={scene.id}>
                <button type="button" className={`basics-step is-${STATUS_CLASS[status]}`} aria-current={scene.id === shown ? 'step' : undefined}
                  aria-label={t('Scene {n}: {title}, {word}', { n: at + 1, title, word })}
                  {...hint('basics.scene', at + 1, title, word)} onClick={() => open(scene.id)}>
                  <span className="basics-step-number" aria-hidden="true">{at + 1}</span>
                  <span className="basics-visually-hidden">{t('Scene {n}:', { n: at + 1 })} </span>
                  <span className="basics-step-title">{title}</span>
                  <span className="basics-step-status">{word}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <header className="basics-header">
        <div>
          <p className="basics-kicker">{mission
            ? t('Basics · Scene {n} of {total}', { n: index + 1, total: scenes.length })
            : t('Basics · The end')}</p>
          <h2 id={headingId} ref={heading} tabIndex={-1}>{mission ? textOf(mission.title, tone) : t('Your words, Bitcoin\'s words')}</h2>
          {mission && <p className="basics-lede">{LEDES[mission.id](tone === 'technical')}</p>}
        </div>
        <div className="basics-header-actions">
          <LessonLink key={shown} view="basics" id={shown} />
          {mission && <button type="button" className="btn btn-transparent" {...hint('basics.reset')} onClick={reset}>{t('Reset scene')}</button>}
          <button type="button" className="btn btn-transparent" {...hint('basics.back')} onClick={() => onClose?.()}>{t('Back to Panorama')}</button>
        </div>
      </header>

      <SceneView key={`${shown}-${generation}`} id={shown} tone={tone} coach={coach}
        comparisons={visible && current.data?.seen?.length} onEvent={visible ? onLessonEvent : undefined} done={done} />

      {mission && current.review === mission.id && <p className="basics-status" role="status">{t('One question left. Answer it under Missions to finish this scene.')}</p>}

      {mission?.id === 'sealed-pages' && <p><a className="btn btn-transparent" href="#/page-challenge">{t('Try a fresh chain: predict which seals need replacing')}</a></p>}

      {mission && !done && !onLessonEvent && <div className="basics-actions">
        <button type="button" className="btn btn-transparent" {...hint('basics.continue')} onClick={next}>
          {index === SCENES.length - 1 ? t('See the recap') : t('Next scene')}
        </button>
      </div>}
      {mission && done && <section ref={result} className="basics-result" aria-labelledby={`${headingId}-result`}>
        <h3 id={`${headingId}-result`}>{t('What you learned')}</h3>
        <p>{textOf(mission.result, tone)}</p>
        <button type="button" className="btn btn-emphasized" {...hint('basics.continue')} onClick={next}>{t('Continue')}</button>
      </section>}
      {!mission && <div className="basics-actions basics-bridge-actions">
        <button type="button" className="btn btn-emphasized" {...hint('basics.bridge.continue')} onClick={() => onContinue?.()}>{t('Continue')}</button>
      </div>}
    </section>
  );
}
