import { useTrackedScreen } from '../hooks/useTrackedScreen';
import { telemetry } from '../lib/telemetry';
import { useLayoutEffect, useReducer, useRef, useState } from 'react';
import { locale, t } from '../i18n.js';
import { MAX_NONCE } from '../lib/blockHeader';
import { HashReadout, TargetChoice, TextHashLab } from './TextHashLab';
import { ResetButton, StageHead, StagePill } from './Stage';
import { changedPositions, createTrial, findNonce, INITIAL_MESSAGE, meetsTarget, parseNonce, SEARCH_LIMIT } from '../lib/hashLab';
import { CoachMark } from './workbench/CoachMark';
import { HeaderBytes } from './HeaderBytes';
import { hint, term } from '../lib/hints/labs';
import { useSlidingChoice } from './segMotion';
import './HashLab.css';

const initialState = ({ difficulty = 2, comparison = null } = {}) => ({ message: INITIAL_MESSAGE, nonce: '0', difficulty,
  trial: createTrial(INITIAL_MESSAGE, 0, difficulty), previousHash: null, status: 'idle', attempts: 0, error: '', comparison });

function withTrial(state, trial) {
  return { ...state, trial, previousHash: trial.hash === state.trial.hash ? state.previousHash : state.trial.hash };
}

function reducer(state, action) {
  switch (action.type) {
    case 'edit': {
      const targetChanged = action.patch.difficulty != null && action.patch.difficulty !== state.difficulty;
      const next = { ...state, ...action.patch, status: targetChanged ? 'target' : 'idle', attempts: 0 };
      try {
        return withTrial({ ...next, error: '' }, createTrial(next.message, next.nonce, next.difficulty));
      } catch (error) {
        return { ...next, error: error.message };
      }
    }
    case 'start': return { ...state, status: 'searching', attempts: 0 };
    case 'stopped': return { ...state, status: 'stopped' };
    case 'stopping': return { ...state, status: 'stopping' };
    case 'progress':
    case 'result': {
      const next = { ...state, attempts: action.attempts, status: action.type === 'progress' ? 'searching' : action.status,
        comparison: action.comparison ?? state.comparison };
      return action.trial ? withTrial({ ...next, nonce: String(action.trial.nonce) }, action.trial) : next;
    }
    case 'reset': return initialState({ difficulty: action.difficulty });
    default: return state;
  }
}

function trialError(message) {
  if (message === `Enter a whole number from 0 to ${MAX_NONCE}.`) {
    return t('Enter a whole number from 0 to {max}.', { max: MAX_NONCE });
  }
  if (message === 'Choose 1, 2 or 3 leading zeros.') {
    return t('Choose 1, 2 or 3 leading zeros.');
  }
  return message;
}

function SearchComparison({ comparison }) {
  if (!comparison) return null;
  return <section className="stage-card hash-lab-results" aria-label={t('Proof-of-work search comparison')}>
    <h3 {...term('lab.hash.searches')}>{t('Your proof-of-work searches')}</h3>
    <p>{t('Recorded searches use the same message {message} and start at nonce {nonce}.', { message: <code>{comparison.message}</code>, nonce: comparison.startNonce })}</p>
    <table>
      <caption>{t('Successful searches in this experiment')}</caption>
      <thead><tr><th scope="col">{t('Target')}</th><th scope="col">{t('Attempts')}</th><th scope="col">{t('Winning nonce')}</th></tr></thead>
      <tbody>{[1, 2].map(target => {
        const result = comparison.results[target];
        return <tr key={target}>
          <th scope="row">{target === 1 ? t('One zero') : t('Two zeros')} <code>({'0'.repeat(target)})</code></th>
          <td>{result ? result.attempts.toLocaleString(locale()) : t('Not found yet')}</td>
          <td>{result ? <>{result.nonce.toLocaleString(locale())}<details><summary {...hint('lab.hash.result-hash')}>{t('Hash')}</summary><code>{result.hash}</code></details></> : '—'}</td>
        </tr>;
      })}</tbody>
    </table>
    <p>{t('Each extra hex zero makes a match about 16 times less likely per attempt. Individual searches can take more or fewer attempts than the average.')}</p>
    <p>{t('These results remain until you reset or reload the lab. Free-play searches leave them unchanged.')}</p>
  </section>;
}

function headerQuestion(difficulty) {
  if (difficulty === 1) return t('Which number gives you one leading zero?');
  if (difficulty === 2) return t('Which number gives you two leading zeros?');
  return t('Which number gives you three leading zeros?');
}

export function BlockHeaderLab({ fromText = false, lesson, onLessonEvent, coach = null, workComparison = null, onWorkComparison, visible = true, headingRef }) {
  const [state, dispatch] = useReducer(reducer, { difficulty: lesson === 'work' ? 1 : 2, comparison: workComparison }, initialState);
  const activeSearch = useRef(null);
  function invalidateSearch() {
    activeSearch.current?.abort();
    activeSearch.current = null;
  }
  useLayoutEffect(() => {
    if (!visible) return;
    return () => {
      if (!activeSearch.current) return;
      invalidateSearch();
      dispatch({ type: 'stopped' });
    };
  }, [visible]);
  if (!visible) return null;

  const { message, nonce, difficulty, trial, previousHash, status, attempts, error } = state;
  const searching = status === 'searching' || status === 'stopping';
  const changed = changedPositions(trial.hash, previousHash);
  const changedCount = changed.filter(Boolean).length;
  const targetMet = !error && meetsTarget(trial.hash, difficulty);

  function edit(patch) {
    invalidateSearch();
    dispatch({ type: 'edit', patch });
  }
  function reset() {
    invalidateSearch();
    dispatch({ type: 'reset', difficulty: lesson === 'work' ? 1 : 2 });
    onWorkComparison?.(null);
    onLessonEvent?.({ type: 'lesson_reset' });
  }
  async function search() {
    invalidateSearch();
    const controller = new AbortController();
    activeSearch.current = controller;
    dispatch({ type: 'start' });
    const result = await findNonce({ message, startNonce: lesson === 'work' ? 0 : parseNonce(nonce), difficulty, signal: controller.signal,
      onProgress: progress => {
        if (activeSearch.current === controller && !controller.signal.aborted) dispatch({ type: 'progress', ...progress });
      } });
    if (activeSearch.current === controller) {
      activeSearch.current = null;
      /** @type {typeof result} */
      const accepted = controller.signal.aborted ? { ...result, status: 'stopped' } : result;
      const comparison = lesson === 'work' && accepted.status === 'found'
        ? { message, startNonce: 0, results: { ...state.comparison?.results,
          [difficulty]: { attempts: accepted.attempts, nonce: accepted.trial.nonce, hash: accepted.trial.hash } } }
        : state.comparison;
      dispatch({ type: 'result', ...accepted, comparison });
      void telemetry.track('experiment_action', { view: 'hash-lab', experiment: 'header',
        action: /** @type {const} */ (`work_${accepted.status}`), difficulty, attempt_count: accepted.attempts });
      if (lesson === 'work' && accepted.status === 'found') {
        // Persist before the mission event can remount this lab in free play.
        onWorkComparison?.(comparison);
        onLessonEvent?.({ type: 'work_found', difficulty, attempts: accepted.attempts });
      }
    }
  }

  const n = attempts.toLocaleString(locale());
  let feedback = targetMet ? t('Match: this hash starts with {target}.', { target: '0'.repeat(difficulty) })
    : !lesson && !error && !previousHash ? t('The target is part of the block header. Keep the message and nonce the same. Switch from 00 to 0 below.')
    : t('Change one letter or the nonce. See how much of the fingerprint changes.');
  if (!lesson && !error && status === 'target') {
    feedback = difficulty === 2 && message === INITIAL_MESSAGE && trial.nonce === 0
      ? t('Two zeros again. The block header is the same as at the start, and the first hash is back.')
      : t('Only the target changed. It belongs to the block header, so the computer hashed different data.');
  }
  if (status === 'searching') feedback = attempts === 1 ? t('Searching… 1 candidate checked.') : t('Searching… {n} candidates checked.', { n });
  if (status === 'stopping') feedback = t('Stopping search…');
  if (status === 'found') feedback = attempts === 1
    ? t('Valid hash found after {n} attempt in this search.', { n })
    : t('Valid hash found after {n} attempts in this search.', { n });
  if (status === 'stopped') feedback = attempts === 1 ? t('Stopped after one attempt. You can keep experimenting.')
    : t('Stopped after {n} attempts. You can keep experimenting.', { n });
  if (status === 'exhausted') feedback = attempts === 1 ? t('No match in 1 attempt. Try another message or require fewer zeros.')
    : t('No match in {n} attempts. Try another message or require fewer zeros.', { n });

  const work = lesson === 'work';
  return <section className="hash-lab" aria-labelledby="hash-lab-title">
    <div className="stage">
      <StageHead id="hash-lab-title" headingRef={headingRef} title={work ? t('Same message. A stricter target.') : headerQuestion(difficulty)}
        lead={work ? t('Compare two searches, each beginning at nonce 0.')
          : fromText ? t('New example, same idea. The number at the end of the text has its own field in the block header. It’s called the nonce.')
          : t('A block header holds a hash of the message, the target and a number you may change freely: the nonce.')}
        pill={<StagePill tone={error ? 'warn' : targetMet ? 'ok' : 'quiet'} {...term('lab.hash.target', targetMet, difficulty, !!error)}>{error ? t('Waiting for valid input') : targetMet ? t('Target met') : t('Looking for {target}', { target: '0'.repeat(difficulty) })}</StagePill>}>
        <ResetButton label={t('Reset lab')} {...hint('lab.hash.reset')} onClick={reset} />
      </StageHead>
      <div className="stage-body">
        <HashReadout hash={trial.hash} label={t('Double SHA-256 hash')} changed={changed} zeros={error ? 0 : difficulty}
          input={<div className="hash-lab-inputs">
            <div className="stage-field">
              <label htmlFor="hash-lab-message">{t('Message')}</label>
              <CoachMark target="hash-lab.message" coach={coach}>
                <textarea id="hash-lab-message" className="stage-input" value={message} readOnly={work} maxLength={1000} rows={1} {...hint('lab.hash.message', work)}
                  onChange={work ? undefined : event => edit({ message: event.target.value })} />
              </CoachMark>
            </div>
            <div className="stage-field">
              <label htmlFor="hash-lab-nonce" {...term('lab.hash.nonce', work)}>{t('Nonce')}</label>
              <div className="hash-lab-nonce-row">
                <input id="hash-lab-nonce" className="stage-input" inputMode="numeric" value={nonce} readOnly={work} onChange={work ? undefined : event => edit({ nonce: event.target.value })}
                  aria-invalid={!!error} aria-describedby={error ? 'hash-lab-error' : undefined} {...hint('lab.hash.nonce', work)} />
                {!work && <span className="hint-wrap is-fixed" {...hint('lab.hash.next-nonce')}><button type="button" className="btn btn-default" disabled={!!error || Number(nonce) >= MAX_NONCE}
                  onClick={() => edit({ nonce: String(parseNonce(nonce) + 1) })}>{t('Nonce +1')}</button></span>}
              </div>
            </div>
            {error && <p id="hash-lab-error" className="is-negative" role="alert">{trialError(error)} {t('The hash below keeps the last valid input.')}</p>}
          </div>}>
          <span className="stage-label" {...term('lab.hash.fingerprint')}>{t('Double SHA-256 fingerprint')}</span>
          {previousHash && <span className="hash-lab-comparison">{t('{n} of 64 characters changed', { n: <strong>{changedCount}</strong> })}</span>}
        </HashReadout>
      </div>
      <p className="stage-say" role="status">{feedback}</p>
    </div>

    <div className="stage-cards">
      <section className="stage-card" aria-labelledby="hash-lab-search">
        <h3 id="hash-lab-search">{t('Let the computer try')}</h3>
        <TargetChoice value={difficulty} options={work ? [1, 2] : [1, 2, 3]} hintProps={hint('lab.hash.target-select')}
          onChange={zeros => edit({ difficulty: zeros, ...(work ? { nonce: '0' } : {}) })} />
        <p>{t('The search starts at {start} and checks up to {limit} candidates.', { start: work ? t('nonce 0') : t('the displayed nonce'), limit: SEARCH_LIMIT.toLocaleString(locale()) })}</p>
        <CoachMark target="hash-lab.search" coach={coach} className="stage-last">
          <span className="stage-actions">
            {/* One wrapper in both states, so the button stays the same node and keeps its focus. */}
            <span className="hint-wrap" {...(searching ? hint('lab.hash.stop') : hint('lab.hash.find', work))}>
              <button type="button" className="btn btn-emphasized" disabled={!searching && !!error}
                onClick={searching ? () => { activeSearch.current?.abort(); dispatch({ type: 'stopping' }); } : search}>{searching ? t('Stop search') : t('Find a nonce')}</button>
            </span>
          </span>
        </CoachMark>
      </section>
      <section className="stage-card" aria-labelledby="hash-lab-zeros">
        <h3 id="hash-lab-zeros">{t('What one more zero costs')}</h3>
        <p>{t('Each extra zero makes a match about 16 times less likely per attempt. The target is part of the header, so each target tests different hashes and a stricter one can occasionally get lucky.')}</p>
        <details><summary {...hint('lab.hash.preimage')}>{t('What exactly are we hashing?')}</summary>
          <p>{t('These 80 bytes use Bitcoin’s block header format. Your message represents the transactions; its double SHA-256 becomes the Merkle root. Spaces and punctuation count. The bits field encodes the target, so changing the target changes the hash.')}</p>
          <HeaderBytes header={trial.header} hash={trial.hash} />
        </details>
        {previousHash && <details className="hash-lab-previous"><summary {...hint('lab.hash.previous')}>{t('Previous hash')}</summary><code>{previousHash}</code></details>}
      </section>
    </div>
    <SearchComparison comparison={state.comparison} />
    <details className="stage-notes"><summary>{t('How this model works')}</summary>
      <p>{t('Same message, target and nonce = same hash.')} {t('Blocks in the simulator use the same 80-byte format with a real Merkle root and the previous block’s hash. Your lab experiments never change the chain.')}</p>
      <p>{t('Counting zeros is a simplification. Bitcoin’s target is a number, and the hash must not be larger. That allows finer steps than whole zeros.')}</p>
    </details>
  </section>;
}

// Text comes first; Bitcoin's header is the next experiment.
export function HashLab(props) {
  const { onTextDraft } = props;
  const [text, setText] = useState('');
  const hasText = text.length > 0;
  // The rail only needs to know whether switching into guidance would discard a draft.
  useLayoutEffect(() => {
    onTextDraft?.(hasText);
    return () => onTextDraft?.(false);
  }, [hasText, onTextDraft]);
  const [headers, setHeaders] = useState(Boolean(props.workComparison));
  const heading = useRef(null);
  const continuing = useRef(false);
  const tabs = useSlidingChoice(Number(headers));
  useLayoutEffect(() => {
    if (!headers || !continuing.current) return;
    continuing.current = false;
    heading.current.focus({ preventScroll: true });
    // On phones the Missions button sits above the tabs. Starting at the tabs hides it under the ticker.
    if (window.scrollY) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [headers]);
  useTrackedScreen('hash-lab', props.lesson || headers ? 'header' : 'text');
  // Only the work lesson guides this lab; text hashing is free play (the Basics course
  // teaches fingerprints).
  if (props.lesson) return <div className="stage-view"><BlockHeaderLab {...props} /></div>;
  return <div className="stage-view">
    <nav {...tabs} className="stage-seg hash-lab-tabs" aria-label={t('Hash lab experiment')}>
      <button type="button" aria-pressed={!headers} {...hint('lab.text.back')} onClick={() => setHeaders(false)}>{t('Text')}</button>
      <button type="button" aria-pressed={headers} {...hint('lab.text.headers')} onClick={() => setHeaders(true)}>{t('Block header')}</button>
    </nav>
    {/* Keep both drafts in this visit, but only render and run the selected experiment. */}
    <TextHashLab text={text} setText={setText} visible={!headers} onHeaders={() => { continuing.current = true; setHeaders(true); }} />
    <BlockHeaderLab {...props} fromText={/\d$/.test(text)} visible={headers} headingRef={heading} />
  </div>;
}
