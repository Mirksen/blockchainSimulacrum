import { useEffect, useId, useRef, useState } from 'react';
import { t } from '../../i18n.js';
import { MISSIONS, activeMission, activeStep, initialProgress, missionStatus, reduce, textOf } from '../../lib/missions';
import { telemetry } from '../../lib/telemetry';
import { onResize } from '../../lib/onResize';
import { hint } from '../../lib/hints/basics';
import { ResetButton, StageHead, StagePill } from '../Stage';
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
// onLessonEvent(event) (optional), onContinue().
// Each scene draws its own stage and cards; it places the shared title with `head(pill)`.

const BRIDGE = 'bridge';
const SCENES = MISSIONS.filter(mission => mission.view === 'basics');

/**
 * @import { ReactNode } from 'react'
 * @import { LessonEvent, Mission, MissionId, Progress, Tone } from '../../lib/missions'
 * @import { SceneId } from '../../lib/learningLinks'
 * @import { Coach } from '../workbench/CoachMark'
 */

/**
 * The scene for a mission id; the Bridge for anything else.
 * @param {{ id: SceneId, onEvent?: (event: LessonEvent) => void, onPractice?: (event: LessonEvent) => void, tone: Tone,
 *   coach: Coach | null, head: (pill?: ReactNode) => ReactNode,
 *   comparisons: number, step: number, done: boolean, bridge: { block: number, welcomePending: boolean, nextMission?: Mission } }} props
 */
function SceneView({ id, onEvent, onPractice, bridge, ...sceneProps }) {
  // Free practice follows the same success rules in a disposable, scene-local model.
  // Never save it or forward the supplied evidence (hashes, text, etc.) to analytics.
  const practice = useRef(null);
  function observe(event) {
    onPractice?.(event);
    const { enabled, visit } = telemetry.getSnapshot();
    if (!enabled || id === BRIDGE) return;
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
    default: return <Bridge head={sceneProps.head} tone={sceneProps.tone} {...bridge} />;
  }
}

const LEDES = {
  'copy-problem': technical => technical
    ? t('Sending digital data creates a copy. How can a digital coin change hands without being spent twice?')
    : t('You can send a photo and still keep it. Great for photos, a disaster for money.'),
  'see-a-fingerprint': () => t('A hash is a fingerprint of data. Type anything and watch.'),
  'change-one-letter': () => t('Two almost identical texts. How similar are their fingerprints?'),
  'change-fingerprint': technical => technical
    ? t('Aim for a 0 at the start of the SHA-256 hash. Enter some text. Press “Roll” to change the number at the end.')
    : t('Can you find a text whose fingerprint starts with 0? Try different texts, like rolling a die.'),
  'why-guess': technical => technical
    ? t('Who appends the next block when there is no leader?')
    : t('The shared list is a notebook everyone may copy. Who writes the next page when nobody is in charge?'),
  'sealed-pages': technical => technical
    ? t('Each block commits to the hash of its predecessor. Can you rewrite block 1 unnoticed?')
    : t('Each page gets a seal: a fingerprint of its text and the seal before it. Can you forge page 1 unnoticed?')
};

// Free play follows the same steps as the missions, for this visit only: nothing is saved
// and no reward is given, but the scene can say what comes next and when it is done.
function practiceOf(id) {
  return { ...initialProgress(), skipped: SCENES.slice(0, SCENES.findIndex(item => item.id === id)).map(item => item.id) };
}

function Arrow() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>;
}

// A sticky bar needs its own height to know how far it may reach into the window (Basics.css).
const measureBar = bar => onResize([bar], () => bar.style.setProperty('--bar-height', `${bar.offsetHeight}px`));

const STATUS_CLASS = { done: 'done', skipped: 'skipped', active: 'now', locked: 'later' };
const STATUS_WORD = {
  done: () => t('done'), skipped: () => t('skipped'),
  active: () => t('now'), locked: () => t('later')
};

function firstShown(progress, scenes) {
  const active = activeMission(progress);
  return active?.view === 'basics' ? active.id : scenes[0].id;
}

/**
 * @param {{ scene: SceneId | null, onSceneChange: (id: SceneId | null) => void, onVisible: (mission: { id: string }, step: { id: string }) => void,
 *   onBridge: () => Promise<unknown>, progress: Progress | null, tone?: Tone, coach?: Coach | null, onLessonEvent: (event: LessonEvent) => void,
 *   saved?: boolean, destination?: string, nextMission?: Mission, block?: number, welcomePending?: boolean, onContinue: () => void }} props
 */
export function BasicsCourse({ scene, onSceneChange, onVisible, onBridge, progress, saved = true, tone = 'plain', coach = null,
  onLessonEvent, onContinue, destination = t('Panorama'), nextMission, block = 0, welcomePending = false }) {
  const scenes = SCENES;
  const current = progress ?? initialProgress();
  const headingId = useId();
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
  const [practice, setPractice] = useState({});
  const [generation, setGeneration] = useState(0);
  const heading = useRef(null);
  const navigated = useRef(false);

  // After the learner moves to another scene, focus its title so keyboard and screen
  // reader users start at the top of the new scene.
  useEffect(() => {
    if (navigated.current) heading.current?.focus();
    navigated.current = false;
  }, [shown]);

  function open(id) {
    if (id === shown) { heading.current?.focus(); return; }
    navigated.current = true;
    if (onSceneChange) onSceneChange(id);
    else setInitial(id);
  }
  function next() {
    open(following?.id ?? BRIDGE);
  }
  // The rail and the phone bar both hold the question; only one of them is visible.
  function toQuestion() {
    const answer = [...document.querySelectorAll('.mission-question button')].find(button => button.offsetWidth);
    answer?.scrollIntoView?.({ block: 'center' });
    answer?.focus();
  }
  function reset() {
    setGeneration(count => count + 1);
    if (visible) onLessonEvent?.({ type: 'lesson_reset' });
    // A finished scene stays finished; an unfinished one starts over.
    if (free && !done) setPractice(all => ({ ...all, [shown]: undefined }));
  }

  const index = scenes.findIndex(mission => mission.id === shown);
  const mission = scenes[index] ?? null;
  const free = !onLessonEvent;
  const own = free && mission ? practice[shown] ?? practiceOf(shown) : null;
  const statusOf = id => free && practice[id]?.completed.includes(id) ? 'done'
    : free && missionStatus(current, id) !== 'done' ? (id === shown ? 'active' : 'locked') : missionStatus(current, id);
  const done = mission ? statusOf(shown) === 'done' : false;
  const following = SCENES.slice(index + 1).find(candidate => free || missionStatus(current, candidate.id) !== 'skipped');
  const observePractice = event => setPractice(all => {
    const before = all[shown] ?? practiceOf(shown);
    const after = before.completed.length ? before : reduce(before, event);
    return after === before ? all : { ...all, [shown]: after };
  });

  // Only a scene that was finished just now draws attention to the way on.
  const [opened, setOpened] = useState({ shown, done });
  if (opened.shown !== shown) setOpened({ shown, done });
  const arriving = done && opened.shown === shown && !opened.done;

  const practiceId = free && mission ? `${headingId}-practice` : undefined;
  const modeId = `${headingId}-mode`;
  const head = pill => <StageHead id={headingId} headingRef={heading}
    pill={pill || (practiceId && <StagePill id={modeId}>{t('Free practice')}</StagePill>)}
    title={mission ? textOf(mission.title, tone) : t('Your words, Bitcoin\'s words')}
    lead={mission && <>
      {LEDES[mission.id](tone === 'technical')}
      {practiceId && <strong className="basics-practice">
        {pill && <span id={modeId}>{t('Free practice')} · </span>}
        <span id={practiceId}>{saved ? t('This exercise is not saved. Open Missions to follow the course.')
          : t('Only for this visit. Your browser couldn’t save mission progress.')}</span>
      </strong>}
    </>} link={{ view: 'basics', id: shown }}>
    {mission && <ResetButton label={t('Reset scene')} {...hint('basics.reset')} onClick={reset} />}
  </StageHead>;

  return (
    <section className="basics stage-view" aria-labelledby={headingId} aria-describedby={practiceId && `${modeId} ${practiceId}`}>
      <nav className="basics-stepper" aria-label={t('Basics scenes')}>
        <ol>
          {scenes.map((scene, at) => {
            const status = statusOf(scene.id);
            const word = STATUS_WORD[status]();
            const title = textOf(scene.title, tone);
            return (
              <li key={scene.id}>
                <button type="button" className={`basics-step is-${STATUS_CLASS[status]}`} aria-current={scene.id === shown ? 'step' : undefined}
                  aria-label={t('Scene {n}: {title}, {word}', { n: at + 1, title, word })}
                  {...hint('basics.scene', at + 1, title, word)} onClick={() => open(scene.id)}>
                  <span className="basics-step-number" aria-hidden="true">{status === 'done' ? '✓' : at + 1}</span>{' '}
                  <span className="basics-step-title">{title}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <SceneView key={`${shown}-${generation}`} id={shown} tone={tone} coach={coach} head={head}
        bridge={{ nextMission, block, welcomePending }}
        comparisons={(own ?? (visible ? current : null))?.data?.seen?.length} step={own ? own.step : visible ? current.step : 0}
        onEvent={visible ? onLessonEvent : undefined} onPractice={free ? observePractice : undefined}
        done={done || Boolean(mission && !free && current.review === mission.id)} />

      {mission?.id === 'sealed-pages' && <div className="basics-foot">
        <a className="btn btn-default" href="#/page-challenge">{t('Try a fresh chain: predict which seals need replacing')}</a>
      </div>}

      {/* One bar in one place says how it goes on: the step now, then the result and the way out. */}
      {mission && !free && current.review === mission.id && <div ref={measureBar} className="basics-next is-ready">
        <p role="status">{t('One question left, then this scene is done.')}</p>
        <button type="button" className="btn btn-emphasized" onClick={toQuestion}>{t('Answer the question')}<Arrow /></button>
      </div>}
      {mission && free && !done && <div className="basics-next">
        <p><b>{t('Step {p0} of {p1}', { p0: own.step + 1, p1: mission.steps.length })}</b> {textOf(mission.steps[own.step].text, tone)}</p>
        <button type="button" className="btn btn-default" {...hint('basics.continue')} onClick={next}>
          {following ? t('Skip scene') : t('See the recap')}
        </button>
      </div>}
      {mission && done && <section ref={measureBar} className={`basics-next is-done${arriving ? ' is-arriving' : ''}`} aria-labelledby={`${headingId}-result`}>
        <div role="status">
          <h3 id={`${headingId}-result`}>{t('What you learned')}</h3>
          <p>{textOf(mission.result, tone)}</p>
        </div>
        <button type="button" className="btn btn-emphasized" {...hint('basics.continue')} onClick={next}>
          {following ? t('Next: {title}', { title: textOf(following.title, tone) }) : t('See the recap')}<Arrow />
        </button>
      </section>}
      {!mission && <div className="basics-next is-ready">
        <button type="button" className="btn btn-emphasized" {...hint('basics.bridge.continue', destination)}
          onClick={() => onContinue?.()}>{t('Next: {title}', { title: destination })}<Arrow /></button>
      </div>}
    </section>
  );
}
