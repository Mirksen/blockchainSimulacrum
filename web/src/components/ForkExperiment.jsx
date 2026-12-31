import { useId, useLayoutEffect, useRef, useState } from 'react';
import { locale, t } from '../i18n.js';
import { BLOCK_WORK, ROUND_LIMIT, createForkExperiment, inspectFork, mineForkRound } from '../lib/forkLab';
import { CoachMark } from './workbench/CoachMark';
import { StageJump } from './StageJump';
import { LabReplay } from './LabReplay';
import { showArrivals, useLabReplay } from './useLabReplay';
import { ForkPicture } from './ForkPicture';
import { ResetButton, StageHead, StagePill } from './Stage';
import { hint, term } from '../lib/hints/labs';
import { percentText } from '../lib/percentText';
import './ForkExperiment.css';

const workUnits = n => n === 1 ? t('1 work unit') : t('{n} work units', { n });
const blockCount = n => n === 1 ? t('1 block') : t('{n} blocks', { n });
const nameOf = branch => branch === 'alternative' ? t('Alternative') : t('Original');

/**
 * The experiment as the status line tells it.
 * @typedef {{ type: 'found', round: number, winner: string, attempts: number, selected: string, reorganized: boolean }} RoundFound
 * @typedef {{ round?: undefined, winner?: undefined, attempts?: undefined, selected?: undefined, reorganized?: undefined }} NoRound
 * @typedef {RoundFound | { type: 'initial' | 'power' | 'stop' | 'stopped' | 'miss' | 'error' } & NoRound
 *   | { type: 'search', round: number } & Omit<NoRound, 'round'>} ForkFeedback
 */

/** @param {ForkFeedback} feedback */
function feedbackText({ type, round, winner, attempts, selected, reorganized }, check, experiment) {
  switch (type) {
    case 'power': return t('Hash power changed. Completed blocks stay; the next search uses the new split.');
    case 'stop': return t('Experiment stopped. Completed blocks stay; unfinished work was discarded.');
    case 'search': return t('Mining block {n} of {limit}…', { n: round, limit: ROUND_LIMIT });
    case 'stopped': return t('Search stopped. No block was added. Run the experiment to try again.');
    case 'miss': return t('No block found within this search limit. Run the experiment to try again.');
    case 'error': return t('The search could not finish. Completed blocks remain. Select Retry experiment to continue.');
    case 'found': {
      const proof = attempts === 1
        ? t('{winner} found a block in 1 attempt.', { winner: nameOf(winner) })
        : t('{winner} found a block in {n} attempts.', { winner: nameOf(winner), n: attempts.toLocaleString(locale()) });
      const selection = reorganized
        ? t('Selection switched to {branch}.', { branch: nameOf(selected) })
        : t('{branch} stays selected.', { branch: nameOf(selected) });
      const after = check.branches[winner].work;
      const gain = t('The new block raises work on this branch from {before} to {after}.', { before: after - BLOCK_WORK, after });
      return <>{proof} {selection} {gain}{round >= ROUND_LIMIT && <> {t('Experiment complete: {n} new blocks mined.', { n: ROUND_LIMIT })}</>}</>;
    }
    default: return check.tied
      ? t('Each branch has {blocks} worth {work} in total. The original stays selected on a tie.', {
        blocks: blockCount(experiment.branches.original.length), work: workUnits(check.branches.original.work) })
      : t('Mine a block and see which valid branch has more work.');
  }
}

// Separate from the fixed-target race: compare hypothetical valid histories
// after a target change, not blocks that arbitrarily choose their own target.
function WorkComparison() {
  const [work, setWork] = useState(16);
  const [invalid, setInvalid] = useState(false);
  const total = 2 * work;
  return <details className="stage-notes fork-work-example">
    <summary {...hint('lab.fork.compare')}>{t('Can a shorter chain win?')}</summary>
    <p>{t('Separate example: A is selected. Imagine different required targets after a split. Can you make B win with just two blocks?')}</p>
    <fieldset className="stage-field"><legend {...term('lab.fork.weight')}>{t('Work per B block')}</legend>
      <div className="stage-seg">
        {[16, 32, 48].map(n => <button key={n} type="button" aria-pressed={work === n} {...hint('lab.fork.weight')} onClick={() => setWork(n)}>{n}</button>)}
      </div>
    </fieldset>
    <label {...hint('lab.fork.invalid')}><input type="checkbox" checked={invalid} onChange={event => setInvalid(event.target.checked)} /> {t('B contains an invalid payment')}</label>
    <p>A: 4 × 16 = 64 · B: 2 × {work} = {total}</p>
    <p aria-live="polite"><strong>{invalid ? t('Keep A. Reject B before comparing work: a payment fails validation.')
      : total === 64 ? t('Keep A. Equal work does not displace the current branch here.')
      : total > 64 ? t('Switch to B. Fewer blocks, but more accumulated work.') : t('Keep A. Its four blocks contribute more work.')}</strong></p>
    <p>{t('Illustrative work units only. Bitcoin nodes check the required target. Miners cannot choose their own weight.')}</p>
  </details>;
}

export function ForkExperiment({ link, onLessonEvent, coach = null }) {
  const [experiment, setExperiment] = useState(createForkExperiment);
  const [example, setExample] = useState(0);
  const [power, setPower] = useState(50);
  const [running, setRunning] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [feedback, setFeedback] = useState(/** @type {ForkFeedback} */ ({ type: 'initial' }));
  const [error, setError] = useState(false);
  const runRef = useRef(null);
  const active = useRef(null);
  const id = useId();
  const check = inspectFork(experiment);
  const found = feedback.type === 'found' ? feedback : null;
  const { picture, replay } = useLabReplay(found, showArrivals);
  const capped = experiment.rounds >= ROUND_LIMIT;
  const shared = experiment.branches.original.slice(0, check.commonLength);

  useLayoutEffect(() => () => {
    const owner = active.current;
    if (!owner) return;
    active.current = null;
    owner.controller.abort();
    owner.cancelDelay?.();
    // A hidden free-play experiment can be revisited with its completed rounds.
    setRunning(false);
    setFeedback({ type: 'stop' });
  }, []);

  function cancel() {
    const owner = active.current;
    active.current = null;
    owner?.controller.abort();
    owner?.cancelDelay?.();
    setRunning(false);
  }

  function reset(scenario = experiment.scenario, nextPower = power) {
    cancel();
    setExperiment(createForkExperiment(scenario));
    setExample(value => value + 1);
    setPower(nextPower);
    setAttempts(0);
    setError(false);
    setFeedback({ type: 'initial' });
    onLessonEvent?.({ type: 'fork_reset' });
  }

  function changePower(nextPower) {
    cancel();
    setPower(nextPower);
    setError(false);
    setFeedback({ type: 'power' });
  }

  function stop() {
    cancel();
    setFeedback({ type: 'stop' });
  }

  async function mine(automatic) {
    if (active.current || capped) return;
    const owner = { controller: new AbortController(), cancelDelay: null };
    active.current = owner;
    const owns = () => active.current === owner && !owner.controller.signal.aborted;
    setRunning(true);
    setError(false);
    let next = experiment;
    try {
      do {
        setAttempts(0);
        setFeedback({ type: 'search', round: next.rounds + 1 });
        const result = await mineForkRound(next, power, { signal: owner.controller.signal,
          onProgress: progress => { if (owns()) setAttempts(progress.attempts); } });
        if (!owns()) return;
        setAttempts(result.attempts);
        if (result.status !== 'found') {
          setFeedback({ type: result.status === 'stopped' ? 'stopped' : 'miss' });
          break;
        }
        next = result.state;
        const nextCheck = inspectFork(next);
        setExperiment(next);
        onLessonEvent?.({ type: 'fork_round', scenario: next.scenario, rounds: next.rounds,
          originalWork: nextCheck.branches.original.work, alternativeWork: nextCheck.branches.alternative.work,
          selected: nextCheck.selected, reorganized: result.reorganized });
        setFeedback({ type: 'found', winner: result.winner, attempts: result.attempts, selected: nextCheck.selected,
          reorganized: result.reorganized, round: next.rounds });
        if (!automatic || next.rounds >= ROUND_LIMIT || !owns()) break;
        // The same owner covers the visible gap and the next search.
        const continueRun = await new Promise(resolve => {
          const timer = setTimeout(() => { owner.cancelDelay = null; resolve(true); }, 450);
          owner.cancelDelay = () => { clearTimeout(timer); owner.cancelDelay = null; resolve(false); };
        });
        if (!continueRun || !owns()) return;
      } while (next.rounds < ROUND_LIMIT);
    } catch {
      if (!owns()) return;
      setError(true);
      setFeedback({ type: 'error' });
    } finally {
      if (owns()) { active.current = null; setRunning(false); }
    }
  }

  const rewrite = experiment.scenario === 'rewrite';
  return <section className="fork-experiment stage-view" aria-labelledby={`${id}-title`}>
    <div className="stage">
      <StageHead id={`${id}-title`} title={t('Which history wins?')} link={link}
        lead={rewrite
          ? t('The original has three blocks. The alternative changes the payment in block 1, so it has to start over.')
          : t('The branches share their first two blocks. Here each valid block adds {work} units of work, however many attempts it took.', { work: BLOCK_WORK })}
        pill={<StagePill {...term('lab.fork.rounds')}>{t('{n} / {limit} new blocks', { n: experiment.rounds, limit: ROUND_LIMIT })}</StagePill>}>
        <ResetButton label={t('Reset fork experiment')} {...hint('lab.fork.reset')} onClick={() => reset()} />
      </StageHead>
      {!coach && !running && experiment.rounds === 0 && <StageJump target={runRef}>{t('Go to experiment controls')}</StageJump>}
      <div ref={picture} tabIndex={-1} className="stage-body">
        <ForkPicture branches={experiment.branches} shared={shared} check={check}
          names={[nameOf('original'), nameOf('alternative')]} arrivals={found && new Map([[experiment.branches[found.winner].at(-1).hash, 0]])} />
      </div>
      <p className={`stage-say${error ? ' is-error' : ''}`} role="status">{feedbackText(feedback, check, experiment)}</p>
    </div>

    <div className="stage-cards">
      <section className="stage-card" aria-labelledby={`${id}-scenario`}>
        <h3 id={`${id}-scenario`}>{t('Scenario')}</h3>
        <CoachMark target="chain-lab.fork-scenario" coach={coach}>
          <fieldset className="stage-seg" aria-labelledby={`${id}-scenario`}>
            <label {...hint('lab.fork.competition')}><input type="radio" name={`${id}-scenario`} value="competition" checked={!rewrite} onChange={() => reset('competition')} />{t('Competition')}</label>
            <label {...hint('lab.fork.rewrite')}><input type="radio" name={`${id}-scenario`} value="rewrite" checked={rewrite} onChange={() => reset('rewrite')} />{t('Rewrite history')}</label>
          </fieldset>
        </CoachMark>
        {found && !running && <LabReplay onShow={replay}>
          {t('New block on {winner}. Selected: {selected}.', { winner: nameOf(found.winner), selected: nameOf(check.selected) })}
        </LabReplay>}
        <CoachMark target="chain-lab.fork-mine" coach={coach} className="stage-last">
          <span className="stage-actions">
            <span className="hint-wrap" {...hint('lab.fork.run', running ? 'stop' : capped ? 'done' : error ? 'retry' : 'run')}>
              <button ref={runRef} type="button" className="btn btn-emphasized" disabled={!running && capped} onClick={running ? stop : () => mine(true)}>{running ? t('Stop experiment') : error ? t('Retry experiment') : t('Run experiment')}</button></span>
            <span className="hint-wrap" {...hint('lab.fork.mine-one', capped)}>
              <button type="button" className="btn btn-default" disabled={running || capped} onClick={() => mine(false)}>{t('Mine one block')}</button></span>
          </span>
        </CoachMark>
      </section>

      <section className="stage-card" aria-labelledby={`${id}-power-title`}>
        <h3 id={`${id}-power-title`}>{t('Hash power')}</h3>
        <div className="fork-experiment-power" aria-hidden="true">
          <span><b>{percentText(100 - power)}</b>{nameOf('original')}</span><span><b>{percentText(power)}</b>{nameOf('alternative')}</span>
        </div>
        <label className="card-kit-sr" htmlFor={`${id}-power`}>{t('Alternative hash power')}</label>
        <input id={`${id}-power`} type="range" min="0" max="100" step="1" value={power} aria-valuetext={percentText(power)} onChange={event => changePower(Number(event.target.value))} aria-describedby={`${id}-power-help`} {...hint('lab.fork.power')} />
        <p id={`${id}-power-help`}>{t('Hash power is how many guesses a branch makes. More guesses mean better odds for the next block. Above 50%, the alternative gets ahead in the long run.')}</p>
      </section>

      <section className="stage-card" aria-labelledby={`${id}-result`}>
        <h3 id={`${id}-result`}>{t('{branch} is selected.', { branch: nameOf(check.selected) })}</h3>
        <p>{check.tied
          ? t('Work is tied. The current branch stays selected.')
          : t('Only a fully valid branch with strictly more accumulated work can replace the selected history.')}</p>
        {rewrite && <p className="fork-experiment-rewrite">{experiment.rewriteSucceeded
          ? t('The alternative gained more valid work and replaced the original history. Only the toy payment text changed; no signature was forged.')
          : t('Rewrite not observed yet. Catching up to equal work is not enough to replace the original history.')}</p>}
        {['original', 'alternative'].map(branch => <article key={branch} aria-labelledby={`${id}-${branch}`} className={`fork-experiment-branch${check.selected === branch ? ' is-selected' : ''}`}>
          <h4 id={`${id}-${branch}`} {...term('lab.fork.selected', check.selected === branch)}>{nameOf(branch)}</h4>
          <span {...term('lab.fork.work')}><strong>{workUnits(check.branches[branch].work)}</strong></span>
          <span>{blockCount(experiment.branches[branch].length)} · {check.branches[branch].valid ? t('All blocks valid') : t('Invalid branch')}</span>
        </article>)}
        <p className="fork-experiment-attempts" {...term('lab.fork.attempts')}>{running ? t('Current or last search') : t('Last search')}: {attempts === 1 ? t('{n} observed attempt', { n: 1 }) : t('{n} observed attempts', { n: attempts.toLocaleString(locale()) })} · {experiment.reorganizations === 1 ? t('1 selection switch') : t('{n} selection switches', { n: experiment.reorganizations })}</p>
      </section>
    </div>

    <WorkComparison key={example} />
    <details className="stage-notes"><summary>{t('How this model works')}</summary>
      <p>{t('Both branches use the same target: one leading zero. Each valid block adds {work} work units, based on the target. Attempts vary with luck; extra zeros add no extra work.', { work: BLOCK_WORK })}</p>
      <p>{t('This is a local model with at most {limit} new blocks, not a measured Bitcoin attack probability. Changing payment text is not forging a signature. Your simulator and wallets stay unchanged.', { limit: ROUND_LIMIT })}</p>
    </details>
  </section>;
}
