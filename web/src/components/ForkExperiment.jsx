import { useEffect, useId, useRef, useState } from 'react';
import { locale, t } from '../i18n.js';
import { shortHash } from '../lib/shortHash';
import { BLOCK_WORK, ROUND_LIMIT, createForkExperiment, inspectFork, mineForkRound } from '../lib/forkLab';
import { CoachMark } from './workbench/CoachMark';
import { HashText } from './workbench/blockParts';
import { recordText } from './recordText';
import { ForkPicture } from './ForkPicture';
import { hint, term } from '../lib/hints/labs';
import './ForkExperiment.css';

const nameOf = branch => branch === 'alternative' ? t('Alternative') : t('Original');

function feedbackText({ type, round, winner, attempts, selected, reorganized }) {
  switch (type) {
    case 'power': return t('Hash power changed. Completed blocks stay; the next search uses the new split.');
    case 'stop': return t('Experiment stopped. Completed blocks stay; unfinished work was discarded.');
    case 'search': return t('Mining block {n} of {limit}…', { n: round, limit: ROUND_LIMIT });
    case 'stopped': return t('Search stopped. No block was added. Run the experiment to try again.');
    case 'miss': return t('No proof found within this search limit. No block was added. Run the experiment to try again.');
    case 'error': return t('The search could not finish. Completed blocks remain. Select Retry experiment to continue.');
    case 'found': {
      const proof = attempts === 1
        ? t('{winner} found a proof in 1 attempt.', { winner: nameOf(winner) })
        : t('{winner} found a proof in {n} attempts.', { winner: nameOf(winner), n: attempts.toLocaleString(locale()) });
      const selection = reorganized
        ? t('Selection switched to {branch}.', { branch: nameOf(selected) })
        : t('{branch} stays selected.', { branch: nameOf(selected) });
      return <>{proof} {selection}{round >= ROUND_LIMIT && <> {t('Experiment complete: {n} new blocks mined.', { n: ROUND_LIMIT })}</>}</>;
    }
    default: return t('Mine a block and see which valid branch has more work.');
  }
}

function BlockRecord({ block }) {
  return <li className="fork-experiment-block">
    <strong>{t('Block {n}', { n: block.number })}</strong>
    <p>{recordText(block)}</p>
    <code className="fork-experiment-short-hash"><HashText hash={shortHash(block.hash)} /></code>
    <details><summary {...hint('lab.fork.inspect', block.number)}>{t('Inspect block {n}', { n: block.number })}</summary>
      <dl><dt>{t('Nonce')}</dt><dd>{block.nonce}</dd><dt>{t('Stored hash')}</dt><dd><code>{block.hash}</code></dd>
        <dt>{t('Previous hash')}</dt><dd><code>{block.previousHash}</code></dd></dl>
    </details>
  </li>;
}

// Separate from the fixed-target race: compare hypothetical valid histories
// after a target change, not blocks that arbitrarily choose their own target.
function WorkComparison() {
  const [work, setWork] = useState(16);
  const [invalid, setInvalid] = useState(false);
  const total = 2 * work;
  return <details className="fork-work-example">
    <summary {...hint('lab.fork.compare')}>{t('Can a shorter chain win?')}</summary>
    <p>{t('Separate example: A is selected. Imagine different required targets after a split. Can you make B win with just two blocks?')}</p>
    <div className="fork-experiment-actions">
      <label {...hint('lab.fork.weight')}>{t('Work per B block')}{' '}
        <select value={work} onChange={event => setWork(Number(event.target.value))}>
          {[16, 32, 48].map(n => <option key={n}>{n}</option>)}
        </select>
      </label>
      <label {...hint('lab.fork.invalid')}><input type="checkbox" checked={invalid} onChange={event => setInvalid(event.target.checked)} /> {t('B contains an invalid payment')}</label>
    </div>
    <p>A: 4 × 16 = 64 · B: 2 × {work} = {total}</p>
    <p aria-live="polite">{invalid ? t('Keep A. Reject B before comparing work: a payment fails validation.')
      : total === 64 ? t('Keep A. Equal work does not displace the current branch here.')
      : total > 64 ? t('Switch to B. Fewer blocks, but more accumulated work.') : t('Keep A. Its four blocks contribute more work.')}</p>
    <p className="fork-experiment-note">{t('Illustrative work units only. Bitcoin nodes check the required target. Miners cannot choose their own weight.')}</p>
  </details>;
}

export function ForkExperiment({ onLessonEvent, coach = null }) {
  const [experiment, setExperiment] = useState(createForkExperiment);
  const [example, setExample] = useState(0);
  const [power, setPower] = useState(50);
  const [running, setRunning] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [feedback, setFeedback] = useState({ type: 'initial' });
  const [error, setError] = useState(false);
  const active = useRef(null);
  const id = useId();
  const check = inspectFork(experiment);
  const capped = experiment.rounds >= ROUND_LIMIT;
  const shared = experiment.branches.original.slice(0, check.commonLength);

  useEffect(() => () => {
    const owner = active.current;
    active.current = null;
    owner?.controller.abort();
    owner?.cancelDelay?.();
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

  return <section className="fork-experiment" aria-labelledby={`${id}-title`}>
    <header className="fork-experiment-header"><div>
      <h2 id={`${id}-title`}>{t('Which history wins?')}</h2>
    </div><span className="fork-experiment-rounds" {...term('lab.fork.rounds')}>{t('{n} / {limit} new blocks', { n: experiment.rounds, limit: ROUND_LIMIT })}</span></header>

    <div className="fork-experiment-controls">
      <CoachMark target="chain-lab.fork-scenario" coach={coach}>
        <fieldset className="fork-experiment-scenarios"><legend>{t('Scenario')}</legend>
          <label {...hint('lab.fork.competition')}><input type="radio" name={`${id}-scenario`} value="competition" checked={experiment.scenario === 'competition'} onChange={() => reset('competition')} />{t('Competition')}</label>
          <label {...hint('lab.fork.rewrite')}><input type="radio" name={`${id}-scenario`} value="rewrite" checked={experiment.scenario === 'rewrite'} onChange={() => reset('rewrite')} />{t('Rewrite history')}</label>
        </fieldset>
      </CoachMark>
      <div className="fork-experiment-power">
        <label htmlFor={`${id}-power`} {...term('lab.fork.power')}>{t('Alternative hash power')}</label>
        <input id={`${id}-power`} type="range" min="0" max="100" step="1" value={power} onChange={event => changePower(Number(event.target.value))} aria-describedby={`${id}-power-help`} {...hint('lab.fork.power')} />
        <div className="fork-experiment-power-values"><span>{t('Original {n}%', { n: 100 - power })}</span><span>{t('Alternative {n}%', { n: power })}</span></div>
        <p id={`${id}-power-help`}>{t('Power changes the odds. Completed blocks stay.')}</p>
      </div>
    </div>

    <p className="fork-experiment-scenario-note">{experiment.scenario === 'competition'
      ? t('The branches share two blocks, then record different histories with equal starting work.')
      : t('The original has three blocks. The alternative starts from the same anchor with one changed payment. It must gain more valid work to replace the original.')}</p>
    <CoachMark target="chain-lab.fork-mine" coach={coach}>
      <div className="fork-experiment-actions">
        <span className="hint-wrap" {...hint('lab.fork.run', running ? 'stop' : capped ? 'done' : error ? 'retry' : 'run')}>
          <button className="btn btn-emphasized" disabled={!running && capped} onClick={running ? stop : () => mine(true)}>{running ? t('Stop experiment') : error ? t('Retry experiment') : t('Run experiment')}</button></span>
        <span className="hint-wrap" {...hint('lab.fork.mine-one', capped)}>
          <button className="btn btn-default" disabled={running || capped} onClick={() => mine(false)}>{t('Mine one block')}</button></span>
        <button className="btn btn-transparent" {...hint('lab.fork.reset')} onClick={() => reset()}>{t('Reset fork experiment')}</button>
      </div>
    </CoachMark>
    <p className={`fork-experiment-feedback${error ? ' is-error' : ''}`} role="status">{feedbackText(feedback)}</p>
    <p className="fork-experiment-attempts" {...term('lab.fork.attempts')}>{running ? t('Current or last search') : t('Last search')}: {attempts === 1 ? t('{n} observed attempt', { n: 1 }) : t('{n} observed attempts', { n: attempts.toLocaleString(locale()) })} · {experiment.reorganizations === 1 ? t('1 selection switch') : t('{n} selection switches', { n: experiment.reorganizations })}</p>
    <div className="fork-experiment-diagram" aria-label={t('Competing branch diagram')}>
      <ForkPicture branches={experiment.branches} shared={shared} check={check} />
      <div className="fork-experiment-ancestor"><h3 {...term('lab.fork.ancestor', shared.length > 0)}>{shared.length ? t('Shared ancestor') : t('Shared starting anchor')}</h3>
        {shared.length ? <ol className="fork-experiment-blocks">{shared.map(block => <BlockRecord key={block.hash} block={block} />)}</ol>
          : <p>{t('Both histories begin at the same root hash.')}</p>}
      </div>
      <div className="fork-experiment-branches">
        {['original', 'alternative'].map(branch => <article key={branch} aria-labelledby={`${id}-${branch}`} className={`fork-experiment-branch${check.selected === branch ? ' is-selected' : ''}`}>
          <header><h3 id={`${id}-${branch}`}>{nameOf(branch)}</h3><span {...term('lab.fork.selected', check.selected === branch)}>{check.selected === branch ? t('Selected history') : t('Competing history')}</span></header>
          <p className="fork-experiment-work"><strong {...term('lab.fork.work')}>{t('{n} work units', { n: check.branches[branch].work })}</strong> · {experiment.branches[branch].length === 1 ? t('1 block') : t('{n} blocks', { n: experiment.branches[branch].length })} · {check.branches[branch].valid ? t('All proofs valid') : t('Invalid branch')}</p>
          <ol className="fork-experiment-blocks" start={check.commonLength + 1}>{experiment.branches[branch].slice(check.commonLength).map(block => <BlockRecord key={block.hash} block={block} />)}</ol>
        </article>)}
      </div>
    </div>

    <p className="fork-experiment-selection"><strong>{t('{branch} is selected.', { branch: nameOf(check.selected) })}</strong> {check.tied
      ? t('Work is tied. The current branch stays selected.')
      : t('Only a fully valid branch with strictly more accumulated work can replace the selected history.')}</p>
    {experiment.scenario === 'rewrite' && <p className="fork-experiment-rewrite">{experiment.rewriteSucceeded
      ? t('The alternative gained more valid work and replaced the original history. Only the toy payment text changed; no signature was forged.')
      : t('Rewrite not observed yet. Catching up to equal work is not enough to replace the original history.')}</p>}

    <p className="fork-experiment-note">{t('Both branches use the same target: one leading hex zero. Each valid block adds')} {BLOCK_WORK} {t('work units, based on the target. Actual attempts vary with luck. Extra zeros add no extra work.')}</p>
    <WorkComparison key={example} />
    <p className="fork-experiment-note">{t('This is a local network model with a')} {ROUND_LIMIT}{t('-new-block limit, not a measured Bitcoin attack probability. Changing payment text is not forging a signature. Your simulator, wallets and mining pool stay untouched.')}</p>
  </section>;
}
