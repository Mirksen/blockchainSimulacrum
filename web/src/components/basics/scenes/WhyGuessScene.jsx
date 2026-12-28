import { useEffect, useRef, useState } from 'react';
import { locale, t } from '../../../i18n.js';
import { shortHash } from '../../../lib/shortHash';
import { StageJump } from '../../StageJump';
import { CoachMark } from '../../workbench/CoachMark';
import { HashText } from '../../workbench/blockParts';
import { hint, term } from '../../../lib/hints/basics';
import { PAGE_TEXTS } from '../../../lib/sealedPages';
import { textHash } from '../../../lib/textHash';

// Scene 5, mission "why-guess": three writers roll in turn for the next page; the first
// fingerprint that starts with 00 wins. The whole draw is computed at once, then played
// back over one to three seconds (instantly with reduced motion).
// Events: draw_finished { winner, rolls } when a draw's result is shown.

const WRITERS = Object.freeze([
  { name: 'Hal', color: 'hal' },
  { name: 'Dorian', color: 'dorian' },
  { name: 'Laszlo', color: 'laszlo' }
]);
const TARGET = '00';
const ROLL_LIMIT = 200_000;
const paymentOn = page => PAGE_TEXTS[(page - 1) % PAGE_TEXTS.length];

// Each page starts with the next writer, so nobody always rolls first.
function drawFor(page) {
  const order = WRITERS.map((_, index) => (index + page - 1) % WRITERS.length);
  const sequence = [];
  for (let counter = 0; sequence.length < ROLL_LIMIT; counter++) {
    for (const writer of order) {
      const text = t('Page {p0}: {p1} · {p2} · {p3}', { p0: page, p1: paymentOn(page), p2: WRITERS[writer].name, p3: counter });
      const hash = textHash(text);
      sequence.push({ writer, hash });
      if (hash.startsWith(TARGET)) return { page, sequence, winner: writer, text };
    }
  }
  throw new Error(t('No winning roll found.'));
}

// Per writer: rolls so far and the latest fingerprint among the first `shown` rolls.
function lanes(draw, shown) {
  const result = WRITERS.map(() => ({ rolls: 0, latest: null }));
  if (!draw) return result;
  for (const { writer, hash } of draw.sequence.slice(0, shown)) {
    result[writer].rolls += 1;
    result[writer].latest = hash;
  }
  return result;
}

const animated = () => typeof globalThis.matchMedia === 'function' &&
  !globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;

const initial = { page: 1, wins: WRITERS.map(() => 0), postage: 0, last: null, running: null, shown: 0 };

function complete(state, draw) {
  return {
    ...state, page: draw.page + 1, postage: state.postage + draw.sequence.length,
    wins: state.wins.map((count, index) => count + (index === draw.winner ? 1 : 0)),
    last: draw, running: null, shown: draw.sequence.length
  };
}
const finishedEvent = draw => ({ type: 'draw_finished', winner: WRITERS[draw.winner].name, rolls: draw.sequence.length });

export function WhyGuessScene({ head, coach, onEvent, done = false }) {
  const [state, setState] = useState(initial);
  const drawRef = useRef(null);
  const report = useRef(onEvent);
  useEffect(() => { report.current = onEvent; });
  const { running } = state;

  useEffect(() => {
    if (!running) return undefined;
    const total = running.sequence.length;
    const duration = Math.min(3000, Math.max(1000, total * 10));
    let frame = 0;
    let start = null;
    const tick = now => {
      start ??= now;
      const progress = Math.min(1, (now - start) / duration);
      if (progress < 1) {
        setState(current => ({ ...current, shown: Math.max(1, Math.floor(progress * total)) }));
        frame = requestAnimationFrame(tick);
      } else {
        setState(current => complete(current, running));
        report.current?.(finishedEvent(running));
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running]);

  function run() {
    if (running) return;
    const draw = drawFor(state.page);
    if (animated()) {
      setState(current => ({ ...current, running: draw, shown: 0 }));
    } else {
      setState(current => complete(current, draw));
      onEvent?.(finishedEvent(draw));
    }
  }

  const shownDraw = running ?? state.last;
  const current = lanes(shownDraw, running ? state.shown : shownDraw?.sequence.length ?? 0);
  const last = state.last;
  const count = n => locale() === 'de' ? n.toLocaleString('de') : n;
  const postage = <span {...term('basics.draw.postage')}>{t('Postage paid')}</span>;
  const status = running ? t('Choosing a writer for page {page}…', { page: running.page })
    : last ? (last.sequence.length === 1
      ? t('{name} wins page {page} with the first roll and writes it. Reward: 1 new coin.', { name: WRITERS[last.winner].name, page: last.page })
      : t('{name} wins page {page} after {rolls} rolls in total and writes it. Reward: 1 new coin.', {
        name: WRITERS[last.winner].name, page: last.page, rolls: count(last.sequence.length)
      }))
    : t('Nobody has written the next page yet.');

  // Keep the page that was just won in view until the next draw starts.
  const page = (running ?? last)?.page ?? state.page;

  // Everyone rolls at the same pace, so the lanes fill together; only the winning roll differs.
  const longest = shownDraw ? Math.ceil(shownDraw.sequence.length / WRITERS.length) : 1;

  return <>
    <div className="stage">
      {head()}
      {!coach && !done && !running && !last && <StageJump target={drawRef}>{t('Go to the draw')}</StageJump>}
      <div className="stage-body">
        <ul className="basics-writers" aria-label={t('Writers')}>
          {WRITERS.map((writer, index) => {
            const won = !running && last?.winner === index;
            const { rolls, latest } = current[index];
            return (
              <li key={writer.name} className={`basics-writer${won ? ' is-winner' : ''}`} style={{ '--person': `var(--${writer.color})` }}>
                <span className="basics-person-avatar" aria-hidden="true">{writer.name[0]}</span>
                <span className="basics-person-name">{writer.name}{won && <span className="basics-tag"> · {t('Winner')}</span>}</span>
                <span className="basics-lane" aria-hidden="true"><i style={{ width: `${100 * rolls / longest}%` }} /></span>
                <span className="basics-writer-latest">{t('Last fingerprint: {hash}', {
                  hash: <code>{latest ? <HashText hash={shortHash(latest)} zeroClass="basics-zeros" /> : '–'}</code>
                })}</span>
                <span className="basics-writer-rolls">{t('Rolls: {n}', { n: count(rolls) })}</span>
                <span className="basics-writer-wins">{t('Wins: {n}', { n: count(state.wins[index]) })}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <p className={`stage-say${last && !running ? ' is-positive' : ''}`} role="status">{status}</p>
    </div>
    <div className="stage-cards">
      <section className="stage-card">
        <h3 className="basics-page-line">{t('Page {page}: {payment}', { page, payment: paymentOn(page) })}</h3>
        <CoachMark target="basics.draw" coach={coach} className="stage-last">
          <span className="hint-wrap" {...hint('basics.draw.run')}>
            <button ref={drawRef} type="button" className={`btn ${done ? 'btn-default' : 'btn-emphasized'}`} disabled={Boolean(running)}
              onClick={run}>{t('Run the draw')}</button>
          </span>
        </CoachMark>
      </section>
      <section className="stage-card">
        <p className="basics-count">{state.postage === 1 ? t('{postage}: 1 roll in total', { postage })
          : t('{postage}: {n} rolls in total', { postage, n: <strong>{count(state.postage)}</strong> })}</p>
        {last && !running && <p>{t('Winning text: {text}. Check it yourself: copy it into scene 2. Its fingerprint starts with 00.', {
          text: <code className="basics-winning-text">{last.text}</code>
        })}</p>}
      </section>
    </div>
  </>;
}
