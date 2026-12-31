import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { telemetry } from '../lib/telemetry';
import { locale, t } from '../i18n.js';
import { averageTries, searchText, textHash, textSearchLimit, textTargetMet } from '../lib/textHash';
import { changedPositions } from '../lib/hashLab';
import { hint, term } from '../lib/hints/labs';
import { shortHash } from '../lib/shortHash';
import { ResetButton, StageBlock, StageHead, StagePill } from './Stage';

// Both experiments draw the block and all 64 characters from the same value.
// The housing counts leading zeros. Announce the full hash rather than each digit.
export function HashReadout({ hash, label, changed, zeros, input, children }) {
  return <div className="hash-lab-readout">
    <div className="hash-lab-block" aria-hidden="true"><StageBlock hash={hash}><i>{shortHash(hash, Math.max(3, zeros))}</i></StageBlock></div>
    <div className="hash-lab-values">
      {input}
      <div className="hash-lab-hash-label">{children}</div>
      <div className="hash-lab-fingerprint" role="img" aria-label={`${label}: ${hash}`}>
        {[...hash].map((character, index) => <span key={index} aria-hidden="true"
          className={[index < zeros ? 'hash-lab-required' : '', changed[index] ? 'hash-lab-changed' : '', index < zeros && hash.slice(0, index + 1) === '0'.repeat(index + 1) ? 'text-hash-zero' : ''].join(' ')}>{character}</span>)}
      </div>
    </div>
  </div>;
}

// Required leading zeros. Both experiments ask for them the same way.
export function TargetChoice({ value, options, hintProps, onChange }) {
  const labels = [t('One zero'), t('Two zeros'), t('Three zeros'), t('Four zeros'), t('Five zeros')];
  return <fieldset className="stage-field"><legend>{t('The hash must start with')}</legend>
    <div className="stage-seg">
      {options.map(zeros => <button key={zeros} type="button" aria-pressed={value === zeros} {...hintProps}
        aria-label={`${'0'.repeat(zeros)} · ${labels[zeros - 1]}`}
        onClick={() => { if (zeros !== value) onChange(zeros); }}><span className="is-zeros">{'0'.repeat(zeros)}</span></button>)}
    </div>
  </fieldset>;
}

// The free "Mine by hand" experiment. It counts the distinct non-empty texts hashed by hand,
// so the first proof can say on which try it was found.
const LUCKY_TRIES = 3;

const TEXT_LIMIT = 1000;

// No automatic search. Keep the prefix and padding even for numbers too long for Number.
function nextText(text) {
  if (!text) return { value: t('Hello 1'), label: t('Try Hello 1') };
  if (!/\d$/.test(text)) return { value: text + (/\s$/.test(text) ? '1' : ' 1'), label: t('Append 1') };
  return { value: text.replace(/\d+$/, digits => String(BigInt(digits) + 1n).padStart(digits.length, '0')), label: t('Number +1') };
}

function ManualFeedback({ tries, first }) {
  const count = tries === 1 ? t('1 try') : t('{n} tries', { n: tries.toLocaleString(locale()) });
  const result = t('The hash starts with {first}. You need 0.', { first });
  const message = `${count} · ${result}`;
  // Show every keystroke. Speak only the latest short result after a pause.
  const [spoken, setSpoken] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSpoken(message), 400);
    return () => clearTimeout(timer);
  }, [message]);
  return <p className="stage-say">
    <span aria-hidden="true">{message}</span>
    <span className="card-kit-sr" role="status">{spoken}</span>
    <br />
    <span className="text-hash-average">{t('It takes {n} tries on average. It can take longer.', { n: averageTries(1) })}</span>
  </p>;
}

export function TextHashLab({ text, setText, onHeaders, visible = true }) {
  const [tries, setTries] = useState(0);
  const [previous, setPrevious] = useState(null);
  const [zeros, setZeros] = useState(1);
  const [proof, setProof] = useState(null);
  const [status, setStatus] = useState('idle');
  const [attempts, setAttempts] = useState(0);
  const active = useRef(null);
  const tried = useRef(new Set());
  function cancel() {
    const running = active.current;
    active.current = null;
    running?.abort();
  }
  useLayoutEffect(() => {
    if (!visible) return;
    return () => {
      if (!active.current) return;
      cancel();
      setStatus('stopped');
    };
  }, [visible]);
  if (!visible) return null;

  const hash = textHash(text);
  const next = nextText(text);
  const changed = changedPositions(hash, previous);
  const met = textTargetMet(hash, zeros);
  const searching = status === 'searching';

  function edit(next) {
    cancel();
    setPrevious(hash);
    setText(next);
    setStatus('idle');
    setAttempts(0);
    if (next.length && !proof) {
      tried.current.add(next);
      setTries(tried.current.size);
    }
    if (next.length && textTargetMet(textHash(next), 1) && !proof) {
      setProof({ text: next, hash: textHash(next), tries: tried.current.size });
      void telemetry.track('experiment_action', { view: 'hash-lab', experiment: 'text', action: 'manual_hash_found', attempt_count: tried.current.size });
    }
  }
  function reset() {
    cancel();
    tried.current = new Set();
    setTries(0);
    setText(''); setPrevious(null); setZeros(1); setProof(null); setStatus('idle'); setAttempts(0);
  }
  function changeTarget(next) {
    cancel();
    setZeros(next); setStatus('idle'); setAttempts(0);
  }
  function stopSearch() {
    cancel();
    setStatus('stopped');
    void telemetry.track('experiment_action', { view: 'hash-lab', experiment: 'text',
      action: 'work_stopped', difficulty: zeros, attempt_count: attempts });
  }
  async function automate() {
    cancel();
    const controller = new AbortController();
    active.current = controller;
    setStatus('searching'); setAttempts(0);
    function display(result) {
      const trial = result.entrants.text;
      setAttempts(result.attempts);
      if (trial?.nonce != null) setText(`${result.prefix}${trial.nonce}`);
    }
    try {
      const result = await searchText({ text, zeros, signal: controller.signal, onProgress: progress => {
        if (active.current === controller && !controller.signal.aborted) display(progress);
      } });
      if (active.current !== controller || controller.signal.aborted) return;
      active.current = null;
      display(result);
      setPrevious(hash);
      setStatus(result.status);
      void telemetry.track('experiment_action', { view: 'hash-lab', experiment: 'text',
        action: `work_${result.status}`, difficulty: zeros, attempt_count: result.attempts });
    } catch {
      if (active.current !== controller) return;
      active.current = null;
      setStatus('error');
    }
  }
  const n = attempts.toLocaleString(locale());
  const target = '0'.repeat(zeros);
  const feedback = searching ? (attempts === 1 ? t('Trying numbers… 1 hash checked.') : t('Trying numbers… {n} hashes checked.', { n }))
    : status === 'found' ? (attempts === 1
      ? t('The computer found a match in {n} attempt. Check the text and its hash above.', { n })
      : t('The computer found a match in {n} attempts. Check the text and its hash above.', { n }))
    : status === 'stopped' ? (attempts === 1 ? t('Stopped after one attempt. The last text stays above.')
      : t('Stopped after {n} attempts. The last text stays above.', { n }))
    : status === 'exhausted' ? (attempts === 1 ? t('No match in 1 attempt. Try another message or require fewer zeros.')
      : t('No match in {n} attempts. Try another message or require fewer zeros.', { n }))
    : status === 'error' ? t('The search could not finish. Your text is safe. Try again or keep editing by hand.')
    : met && text.length ? t('Match: this hash starts with {target}.', { target })
    : t('Change the text until its hash starts with {target}.', { target });

  const digit = <strong className="is-zeros">{target}</strong>;
  return <section className="hash-lab text-hash-lab" aria-labelledby="text-hash-title">
    <div className="stage">
      <StageHead id="text-hash-title" title={t('Can you mine by hand?')}
        lead={t('Every text has a SHA-256 hash of 64 characters. The same text always gives the same hash.')}
        pill={<StagePill tone={met ? 'ok' : 'quiet'}>{met ? t('Target met') : t('Looking for {target}', { target })}</StagePill>}>
        <ResetButton label={t('Reset text experiment')} {...hint('lab.text.reset')} onClick={reset} />
      </StageHead>
      <div className="stage-body">
        <HashReadout hash={hash} label={t('SHA-256 hash')} changed={changed} zeros={zeros}
          input={<div className="stage-field">
            <label htmlFor="text-hash-input">{t('Your text')}</label>
            <div className="hash-lab-nonce-row">
              <textarea id="text-hash-input" className="stage-input" value={text} maxLength={TEXT_LIMIT} rows={1} placeholder={t('e.g. Hello')}
                aria-describedby={proof ? undefined : 'text-hash-help'} {...hint('lab.text.input')} onChange={event => edit(event.target.value)} />
              <span className="hint-wrap is-fixed" {...hint('lab.text.next')}>
                <button type="button" className="btn btn-default" disabled={searching || next.value.length > TEXT_LIMIT}
                  onClick={() => edit(next.value)}>{next.label}</button>
              </span>
            </div>
          </div>}>
          <span className="stage-label" {...term('lab.text.hash')}>{t('SHA-256 hash')}</span>
          <span className="text-hash-target">{t('Target: start with {target}', { target })}</span>
        </HashReadout>
      </div>
      {!proof && text.length > 0 ? <ManualFeedback tries={tries} first={hash[0]} />
        : <p className="stage-say" role="status">{feedback}</p>}
    </div>

    <div className="stage-cards">
      {proof ? <section className="stage-card text-hash-proof" aria-label={t('Your first proof of work')}>
        <h3>{t('You mined by hand')}</h3>
        <p>{t('Found on try {n}.', { n: proof.tries.toLocaleString(locale()) })}{proof.tries <= LUCKY_TRIES && <> {t('That was a lucky roll: on average it takes {n} tries.', { n: averageTries(1) })}</>} {t('Every new text counts as a try, even one more letter.')} {t('Finding it takes trial and error. Checking it takes one hash.')}</p>
        <details><summary {...hint('lab.text.proof')}>{t('Your first proof')}</summary><pre>{proof.text}</pre><code>{proof.hash}</code></details>
      </section> : <section className="stage-card" aria-labelledby="text-hash-challenge">
        <h3 id="text-hash-challenge">{t('Your challenge')}</h3>
        <p>{t('Make the hash start with {target}. Add a number and count up: Hello 1, Hello 2, Hello 3…', { target: digit })}</p>
        <p id="text-hash-help">{t('Every new text counts as a try, even one more letter.')} {t('Change one letter, then change it back. The original hash returns. Even spaces count.')}</p>
      </section>}
      {proof && <section className="stage-card" aria-labelledby="text-hash-auto">
        <h3 id="text-hash-auto">{t('Let the computer try')}</h3>
        <p>{t('A number changed for each attempt is called a {nonce}. A miner automates these attempts. The required zeros set the {difficulty}.', {
          nonce: <span {...term('lab.text.nonce')}>{t('nonce')}</span>,
          difficulty: <span {...term('lab.text.difficulty')}>{t('difficulty')}</span>
        })}</p>
        <TargetChoice value={zeros} options={[1, 2, 3, 4, 5]} hintProps={hint('lab.text.harder')} onChange={changeTarget} />
        {/* eslint-disable-next-line pow/plural-by-count -- one zero already takes 16 tries on average */}
        <p>{t('This takes {n} tries on average.', { n: averageTries(zeros).toLocaleString(locale()) })}</p>
        <div className="stage-actions">
          <button type="button" className="btn btn-emphasized" disabled={!text.length}
            {...(searching ? hint('lab.text.stop') : hint('lab.text.automate', textSearchLimit(zeros)))}
            onClick={searching ? stopSearch : automate}>{searching ? t('Stop trying') : t('Try automatically')}</button>
        </div>
      </section>}
      <section className="stage-card" aria-labelledby="text-hash-next">
        <h3 id="text-hash-next">{t('From text to block')}</h3>
        <p>{t('Bitcoin hashes an 80-byte block header instead of a text, and hashes it twice. The search for zeros stays the same.')}</p>
        <div className="stage-actions">
          <button type="button" className="btn btn-default" {...hint('lab.text.headers')}
            onClick={onHeaders}>{t('Continue to block mining')}</button>
        </div>
      </section>
    </div>
    <details className="stage-notes"><summary>{t('How this model works')}</summary>
      <p>{t('Exactly the text above, hashed once with SHA-256. You can check it in any SHA-256 text tool.')}</p>
    </details>
  </section>;
}
