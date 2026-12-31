import { useEffect, useId, useRef, useState } from 'react';
import { locale, t } from '../../../i18n.js';
import { CoachMark } from '../../workbench/CoachMark';
import { StagePill } from '../../Stage';
import { HashGrid } from '../HashGrid';
import { hint, term } from '../../../lib/hints/basics';
import { searchText, textHash } from '../../../lib/textHash';

// Scene 4, mission "change-fingerprint": roll texts until a fingerprint starts with 0.
// Typing only sets the text and starts the count again. Each press of Roll adds the next
// number and is one roll. A hit on the text itself or on the first roll is luck and does
// not count; a later hit is the find, so its text always contains the changing number.
// Events: manual_hash_found { hash } once, for the find.

// "Ada" -> "Ada 1", "Ada 1" -> "Ada 2": the trailing " <number>" is replaced, as searchText does.
function nextRoll(text) {
  const match = text.match(/ (\d+)$/);
  const base = text.replace(/ \d+$/, '');
  return `${base} ${match ? (BigInt(match[1]) + 1n).toString() : '1'}`;
}

const TRAIL = 16;

// A 16-sided die (a regular hexadecagon) showing one hex character.
function Die({ face }) {
  const points = Array.from({ length: 16 }, (_, index) => {
    const angle = (Math.PI * 2 * index) / 16 + Math.PI / 16;
    return `${(50 + 44 * Math.cos(angle)).toFixed(2)},${(50 + 44 * Math.sin(angle)).toFixed(2)}`;
  }).join(' ');
  return (
    <figure className="basics-die">
      <svg viewBox="0 0 100 100" role="img" aria-label={face ? t('Die shows {face}', { face }) : t('Die not rolled yet')}>
        <polygon points={points} className={face === '0' ? 'is-zero' : undefined} />
        <text x="50" y="52" dominantBaseline="middle" textAnchor="middle">{face ?? '?'}</text>
      </svg>
      <figcaption><span {...term('basics.guess.die')}>{t('16-sided die')}</span></figcaption>
    </figure>
  );
}

export function GuessScene({ head, coach, onEvent, done = false }) {
  const inputId = useId();
  const [text, setText] = useState('');
  const [rolls, setRolls] = useState(0);
  const [trail, setTrail] = useState([]); // First characters of the latest rolls, newest last.
  const [lucky, setLucky] = useState(false);
  const [found, setFound] = useState(null);
  const [auto, setAuto] = useState({ status: 'idle', attempts: 0 });
  const active = useRef(null);
  const hash = text ? textHash(text) : null;
  const searching = auto.status === 'searching';

  useEffect(() => () => { const running = active.current; active.current = null; running?.abort(); }, []);

  function cancel() {
    const running = active.current;
    active.current = null;
    running?.abort();
    if (running) setAuto(current => ({ ...current, status: 'stopped' }));
  }
  function manualInput() {
    cancel();
    if (auto.status !== 'idle') setAuto({ status: 'idle', attempts: 0 });
  }
  function type(next) {
    manualInput();
    setText(next);
    setRolls(0);
    setTrail([]);
    setLucky(false);
  }
  function roll() {
    manualInput();
    const next = nextRoll(text);
    setText(next);
    const count = rolls + 1;
    setRolls(count);
    const nextHash = textHash(next);
    setTrail(current => [...current, nextHash[0]].slice(-TRAIL));
    if (!nextHash.startsWith('0') || found) return;
    if (count === 1) { setLucky(true); return; }
    setFound({ text: next, hash: nextHash, rolls: count });
    onEvent?.({ type: 'manual_hash_found', hash: nextHash });
  }
  async function automate() {
    cancel();
    const controller = new AbortController();
    active.current = controller;
    setAuto({ status: 'searching', attempts: 0 });
    const show = result => {
      setAuto(current => ({ ...current, attempts: result.attempts }));
      const nonce = result.entrants.text?.nonce;
      if (nonce != null) setText(`${result.prefix}${nonce}`);
    };
    try {
      const result = await searchText({ text, zeros: 2, signal: controller.signal, onProgress: progress => {
        if (active.current === controller && !controller.signal.aborted) show(progress);
      } });
      if (active.current !== controller || controller.signal.aborted) return;
      active.current = null;
      show(result);
      setAuto({ status: result.status, attempts: result.attempts });
    } catch {
      if (active.current !== controller) return;
      active.current = null;
      setAuto(current => ({ ...current, status: 'error' }));
    }
  }

  const countRolls = n => locale() === 'de' ? n.toLocaleString('de') : n;
  // The card remembers the first proof. The verdict belongs to the text on the die now.
  const hit = hash?.startsWith('0');
  function feedback() {
    if (!hash) return t('Roll until the fingerprint starts with 0.');
    if (found) {
      if (!hit) return t('The hash now starts with “{first}”. Your first hit for “{text}” is below for comparison.', { first: hash[0], text: found.text });
      if (text !== found.text) return t('This text also gives a leading zero. Compare its hash with your first hit below.');
      if (rolls !== found.rolls) return t('Back to “{text}”, back to the same zero. The same input gives the same hash.', { text });
      // eslint-disable-next-line pow/plural-by-count -- a first roll is luck and never counts as the find
      return t('“{text}” is a hit after {n} rolls. Watch the first character as you edit.', { text, n: countRolls(rolls) });
    }
    if ((lucky && rolls === 1) || (!rolls && hit)) return t('Lucky roll: 1 in 16 texts starts with 0. Roll again and find another one.');
    return rolls ? t('Starts with “{first}”, not “0”. Roll again.', { first: hash[0] })
      : t('Roll until the fingerprint starts with 0.');
  }
  const attempts = auto.attempts.toLocaleString(locale());
  const autoStatus = {
    idle: '',
    searching: auto.attempts === 1 ? t('Rolling automatically… 1 attempt · 256 on average.') : t('Rolling automatically… {attempts} attempts · 256 on average.', { attempts }),
    found: auto.attempts === 1 ? t('Found 00 on the first attempt · 256 on average.') : t('Found 00 after {attempts} attempts · 256 on average.', { attempts }),
    stopped: auto.attempts === 1 ? t('Stopped after one attempt. The last text stays above.') : t('Stopped after {attempts} attempts. The last text stays above.', { attempts }),
    exhausted: t('No match in 50,000 attempts. Change the text and try again.'),
    error: t('The automatic search could not finish. Try again.')
  }[auto.status];

  return <>
    <div className="stage">
      {head(found && hash && <StagePill tone={hit ? 'ok' : 'quiet'}>{hit ? t('Hit') : t('No hit')}</StagePill>)}
      <section className="stage-card basics-entry">
        <label className="stage-label" htmlFor={inputId}>{t('Your text')}</label>
        <input id={inputId} className="stage-input" type="text" value={text} maxLength={200} placeholder={t('e.g. Hello')}
          {...hint('basics.guess.input')} onChange={event => type(event.target.value)} />
        <CoachMark target="basics.guess" coach={coach}>
          <span className="hint-wrap" {...hint('basics.guess.roll')}>
            <button type="button" className={`btn ${done ? 'btn-default' : 'btn-emphasized'}`} disabled={!text}
              onClick={roll}>{t('Roll')}</button>
          </span>
        </CoachMark>
      </section>
      <div className="stage-body">
        <div className="basics-readout basics-guess">
          <Die key={rolls} face={hash?.[0] ?? null} />
          <div className="basics-values">
            <HashGrid hash={hash} lead />
            <ol className="basics-trail" aria-hidden="true">
              {Array.from({ length: TRAIL }, (_, index) => <li key={index} data-face={trail[index]}>{trail[index] ?? ''}</li>)}
            </ol>
            <p className="basics-count">{t('Rolls: {rolls} · 16 on average', { rolls: countRolls(rolls) })}</p>
          </div>
        </div>
      </div>
      <p className={`stage-say${found && hit ? ' is-positive' : ''}`} role="status">{feedback()}</p>
    </div>
    <div className="stage-cards">
      {found ? <section className="stage-card basics-proof" aria-label={t('Your first proof')}>
        <h3 {...term('basics.guess.proof')}>{t('Your first proof')}</h3>
        <pre>{found.text}</pre>
        <code>{found.hash}</code>
        <p>{t('The changing number is called a {nonce}. Computers that search for valid block hashes are called {miners}.', {
          nonce: <span {...term('basics.nonce')}>{t('nonce')}</span>,
          miners: <span {...term('basics.miner')}>{t('miners')}</span>
        })}</p>
        <div className="stage-actions">
          <span className="hint-wrap" {...hint(searching ? 'basics.guess.stop' : 'basics.guess.auto')}>
            <button type="button" className="btn btn-default" disabled={!text}
              onClick={searching ? cancel : automate}>{searching ? t('Stop') : t('Roll automatically for 00')}</button>
          </span>
        </div>
        {autoStatus && <p role="status">{autoStatus}</p>}
      </section> : <section className="stage-card">
        <h3>{t('Why 16 rolls?')}</h3>
        <p>{t('The first character is one of 16: 0–9 or a–f. So about 1 in 16 fingerprints starts with 0.')}</p>
      </section>}
    </div>
  </>;
}
