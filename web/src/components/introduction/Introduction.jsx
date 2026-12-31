import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { bitsOfZeros } from '../../../../shared/bitcoin-block.mjs';
import { locale, t } from '../../i18n.js';
import { useSessionSnapshot } from '../../hooks/useWorkbenchSession';
import { chaptersOf } from '../../lib/introduction';
import { shortHash } from '../../lib/shortHash';
import { HashText } from '../workbench/blockParts';
import { clock } from '../workbench/momentClock';
import { scrollBehavior } from '../workbench/motion';
import { glideTo, holdMoment, releaseMoment } from './holdMoment';
import { shine } from './light';
import { cardMode, factOf, find, frameRow, frameWindow, isStill, makeRoom, nextPayment, paymentsHeading, tileOf } from './places';
import { actionAt, wordsAt } from './words';
import '../workbench/cardKit.css';
import './Introduction.css';

// The introduction (web/DESIGN.md, "Introduction"): the page goes dark, one part is lit and a card says what it is.
// It follows two real blocks of the visitor's own chain, `height` and the next one, from the search to the payout.
// Everything lit is the page itself; only the dark, the card and the marks are drawn over it (light.js). While it is
// open only the card answers. Skip and Escape leave at every point, also while something moves.
// `start`: 'mine' or 'look' after the welcome, 'menu' when somebody watches it again.
// `onEnd(reason, stop)`: 'done', 'skip', 'stopped' when no block can be found, 'left_view' when the chain was replaced.

/**
 * @import { Stop } from '../../lib/introduction'
 * @import { Place } from './places'
 * @import { Found } from './words'
 * @import { Session, Snapshot } from '../../lib/workbenchSession'
 * @typedef {'done' | 'skip' | 'stopped' | 'left_view'} EndReason
 */

const AUTO = /** @type {const} */ ({ source: 'auto' });
// A search takes ten seconds on average and sometimes much longer. Then the way out has to be in sight.
const LONG_SEARCH_MS = 8000;
const RINGS = [0, 1, 2, 3];

const wait = (/** @type {number} */ ms) => new Promise(done => setTimeout(done, ms));
/** Whether `test` came true in time. @type {(test: () => unknown, ms?: number) => Promise<boolean>} */
async function until(test, ms = Infinity) {
  const start = performance.now();
  while (!test()) {
    if (performance.now() - start > ms) return false;
    await wait(40);
  }
  return true;
}

/** Whether the target of a block is a number of zeros and nothing finer. */
const isExact = (/** @type {{ difficulty: import('../../../../shared/bitcoin-block.mjs').Zeros, bits: number }} */ block) => block.bits === bitsOfZeros(block.difficulty);

/** What the cards tell about block `height`; `opened` is the payment the visitor looked at. @type {(snapshot: Snapshot, height: number, opened: string | null) => Found | null} */
function foundAt({ blocks, describeTx, lastRound }, height, opened) {
  const block = blocks[height];
  if (!block) return null;
  const [reward, ...payments] = block.transactions.map(describeTx);
  const one = payments.find(({ txid }) => txid === opened) ?? payments[0];
  // Two payments to different people, or the sparks and their numbers lie on each other.
  const others = payments.filter(payment => payment !== one);
  const two = others.find(({ from, to }) => to !== one.to && from !== one.from) ?? others.find(({ to }) => to !== one.to) ?? others[0];
  const round = lastRound?.index === height ? lastRound : null;
  return { height, winner: reward.to, reward: reward.amount, alone: !payments.length, attempts: round?.attempts, ms: round?.elapsedMs,
    zeros: /^0*/.exec(block.hash)?.[0].length ?? 0, need: block.difficulty, exact: isExact(block),
    picks: [one, two].filter(Boolean), picked: Boolean(one) && one.txid === opened };
}

const windowSize = /** @type {const} */ ([(/** @type {() => void} */ notify) => {
  addEventListener('resize', notify);
  return () => removeEventListener('resize', notify);
}, () => `${innerWidth}x${innerHeight}`]);

// A turned phone or a dragged window: a new object each time. The bars of a phone browser that come and go with the
// scrolling are none: answering them would scroll against the finger. A phone turned there and back at once
// reports the size it had before, but its page was moved all the same.
const BARS = 120;
const shapeNow = () => ({ width: innerWidth, height: innerHeight });
function useShape() {
  const [shape, setShape] = useState(shapeNow);
  useEffect(() => {
    let last = shapeNow();
    const look = () => {
      const now = shapeNow(), slid = now.width === last.width && now.height !== last.height;
      last = now;
      setShape(old => (slid && Math.abs(old.height - now.height) <= BARS ? old : now));
    };
    addEventListener('resize', look);
    return () => removeEventListener('resize', look);
  }, []);
  return shape;
}

/** @param {{ session: Session, start: 'mine' | 'look' | 'menu', height: number, onEnd: (reason: EndReason, stop: Stop) => void }} props */
export default function Introduction({ session, start, height, onEnd }) {
  const { actions } = session;
  const snapshot = useSessionSnapshot(session);
  useSyncExternalStore(...windowSize); // The words fit the height.
  const shape = useShape();
  const [place, setPlace] = useState(/** @type {Place | null} */ (null));
  const [quiet, setQuiet] = useState(false); // The card is away while something happens that needs no words.
  const [host, setHost] = useState(/** @type {HTMLElement | null} */ (null)); // The open window the introduction explains.
  const [opened, setOpened] = useState(/** @type {string | null} */ (null));
  const [payment, setPayment] = useState(/** @type {Found['picks'][number] | null} */ (null));
  const [spent, setSpent] = useState(false);
  const [long, setLong] = useState(false);
  // What the visitor had before, and gets back.
  const [before] = useState(() => {
    const { settings, followedPayment, repeating, run } = session.getSnapshot();
    return { autoMine: settings.autoMine, followed: followedPayment?.txid ?? null, going: start === 'mine' || (start === 'menu' && (repeating || run.kind !== 'idle')) };
  });
  const [fixed] = useState(() => Boolean(session.getSnapshot().nextBlock.challenge));
  const chapters = useMemo(() => chaptersOf({ fixed }), [fixed]);
  const stops = chapters.flat();
  const last = stops[stops.length - 1];
  const stop = place && place !== 'found' && place !== 'race' ? place : null;
  const step = stop ? stops.indexOf(stop) : -1;
  const first = useMemo(() => foundAt(snapshot, height, null), [snapshot, height]);
  const second = useMemo(() => foundAt(snapshot, height + 1, opened), [snapshot, height, opened]);
  const layer = useRef(null), dark = useRef(null), rings = useRef(null), card = useRef(null), chip = useRef(null), link = useRef(null), marks = useRef(null), touch = useRef(null), heading = useRef(null);
  const held = useRef(null), drawn = useRef(shape), turnedAt = useRef(-Infinity);
  const over = useRef(false), busy = useRef(false), reached = useRef(/** @type {Stop} */ ('miners'));

  const has = (/** @type {number} */ index) => session.getSnapshot().blocks.length > index;
  const idle = () => session.getSnapshot().run.kind === 'idle';
  const toTop = () => { if (scrollY) scrollTo({ top: 0, behavior: scrollBehavior() }); };
  const closeWindow = async () => {
    const dialog = /** @type {HTMLElement | null} */ (find('dialog[open]'));
    const button = /** @type {HTMLElement | null | undefined} */ (dialog?.querySelector('.pan-x, .details-modal-close'));
    if (!dialog || !button) return;
    /** @type {HTMLElement} */ (dialog.firstElementChild).inert = false;
    button.click();
    void await until(() => !dialog.isConnected || !(/** @type {HTMLDialogElement} */ (dialog)).open, 3000);
  };
  const end = async (/** @type {EndReason} */ reason, stayPaused = false) => {
    if (over.current) return;
    over.current = true;
    actions.setSlowMotion(false, AUTO);
    releaseMoment();
    setPlace(null);
    setHost(null);
    await closeWindow();
    actions.followPayment(before.followed);
    toTop();
    actions.setAutoMine(before.autoMine, AUTO);
    if (!stayPaused && (reason === 'done' || (reason === 'skip' && before.going)) && idle()) void actions.mine();
    onEnd(reason, reached.current);
  };
  // Until block `index` is there; false when somebody left meanwhile or nobody searches.
  const search = async (/** @type {number} */ index) => {
    if (!has(index) && idle()) void actions.mine();
    let resting = 0;
    void await until(() => over.current || has(index) || (resting = idle() ? resting + 1 : 0) > 25);
    if (!over.current && !has(index)) await end('stopped');
    return !over.current;
  };

  /** What happens after the button of a stop, and where that leads. Left while something still moves, it leads nowhere. @type {Record<Stop, () => Promise<Place | null>>} */
  const ways = {
    async miners() {
      if (idle() && !has(height)) {
        setQuiet(true);
        actions.setSlowMotion(true, AUTO);
        void actions.mine();
        await wait(500);
      }
      return 'tries';
    },
    async tries() {
      setQuiet(true);
      actions.setSlowMotion(false, AUTO);
      if (!await search(height)) return null;
      await wait(isStill() ? 200 : 600); // The lane of the winner.
      if (over.current) return null;
      toTop();
      setPlace('found');
      await wait(isStill() ? 1400 : 2700); // The block closes and gets its seal.
      return 'balance';
    },
    async balance() {
      frameRow('link', height); // A narrow row shows its end.
      return 'link';
    },
    async link() {
      setQuiet(true);
      /** @type {HTMLElement | null | undefined} */ (tileOf(height)?.querySelector('.chain-band-tile-face'))?.click();
      const open = await until(() => over.current || (factOf('miner') && paymentsHeading()), 5000);
      await wait(isStill() ? 60 : 760);
      if (over.current) { void closeWindow(); return null; }
      if (!open) return 'pool';
      makeRoom();
      frameWindow('inside');
      held.current = null;
      setHost(find('dialog[open]'));
      return 'inside';
    },
    async inside() {
      setQuiet(true);
      setHost(null);
      setPlace('pool');
      held.current = null;
      await closeWindow();
      // The first payments need the first coins and come a moment after them.
      void await until(() => over.current || nextPayment(), 3000);
      await wait(120);
      return 'pool';
    },
    async pool() {
      const row = nextPayment();
      const { memPool, describeTx } = session.getSnapshot();
      const waiting = memPool.find(tx => tx.createHash() === row?.dataset.txid);
      if (!row || !waiting) return ways.pay();
      setQuiet(true);
      setOpened(row.dataset.txid ?? null);
      setPayment(describeTx(waiting));
      /** @type {HTMLElement | null} */ (row.querySelector('.mempool-card-open'))?.click();
      const open = await until(() => over.current || find('dialog[open] .details-modal .value-flow'), 5000);
      await wait(isStill() ? 60 : 620);
      if (over.current) { void closeWindow(); return null; }
      if (!open) return ways.pay();
      makeRoom();
      frameWindow('pay');
      held.current = null;
      setHost(find('dialog[open]'));
      return 'pay';
    },
    async pay() {
      setQuiet(true);
      setHost(null);
      held.current = null;
      toTop();
      setPlace('race');
      await closeWindow();
      if (over.current) return null;
      actions.followPayment(before.followed);
      await wait(isStill() ? 60 : 700);
      if (over.current || !await search(height + 1)) return null;
      await wait(isStill() ? 60 : 500);
      return 'again';
    },
    async again() {
      setQuiet(true);
      setPlace('flow');
      await wait(750);
      if (!over.current && !isStill()) await glideTo(800, 2100);
      return 'flow';
    },
    async flow() {
      setQuiet(true);
      await glideTo(1500, isStill() ? 1 : 1500);
      if (over.current) return null;
      setSpent(Boolean(find('.wallets-card-row[data-flow=out]')));
      setPlace('after');
      await glideTo(1840, isStill() ? 1 : 450);
      return 'after';
    },
    async after() {
      releaseMoment();
      toTop();
      frameRow('loop', height);
      return 'loop';
    },
    loop: async () => 'pace',
    pace: async () => null
  };
  const next = async () => {
    if (busy.current || !stop) return;
    if (stop === last) return end('done');
    busy.current = true;
    try {
      const to = await ways[stop]();
      if (!to || over.current) return;
      setPlace(to);
      setQuiet(false);
    } catch (error) {
      void end('stopped'); // Never leave somebody in the dark.
      throw error;
    } finally { busy.current = false; }
  };

  useEffect(() => {
    over.current = false;
    actions.setAutoMine(false, AUTO);
    const timer = setTimeout(() => setPlace('miners'), start === 'menu' ? 250 : 450); // The welcome leaves first.
    return () => {
      clearTimeout(timer);
      over.current = true;
      releaseMoment();
      actions.setSlowMotion(false, AUTO);
      actions.setAutoMine(before.autoMine, AUTO);
    };
  }, [actions, before, start]);
  useEffect(() => session.subscribe(events => {
    if (over.current) return;
    for (const event of events) {
      if (event.type === 'block-accepted' && event.index === height + 1) holdMoment(); // Before a spark leaves.
      if (event.type === 'reset') { over.current = true; onEnd('left_view', reached.current); }
    }
  }), [session, height, onEnd]);
  useEffect(() => { if (stop) reached.current = stop; }, [stop]);
  // Only the card answers while the page is dark. Behind an open window the page is out of reach anyway.
  useLayoutEffect(() => {
    const page = document.getElementById('root');
    if (!place || !page) return undefined;
    const panel = /** @type {HTMLElement | null | undefined} */ (host?.firstElementChild);
    page.inert = !host;
    if (panel) panel.inert = true;
    // Room to scroll what lies at the end of the page above the card.
    page.style.paddingBottom = cardMode() === 'dock' ? '46svh' : '';
    return () => {
      page.inert = false;
      page.style.paddingBottom = '';
      if (panel) panel.inert = false;
    };
  }, [place, host, shape]);
  // Safari and the back gesture of a phone close a window without a key.
  const onCancel = useEffectEvent((/** @type {Event} */ event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    void end('skip');
  });
  useEffect(() => {
    if (!host) return undefined;
    const cancel = (/** @type {Event} */ event) => onCancel(event);
    host.addEventListener('cancel', cancel, true);
    return () => host.removeEventListener('cancel', cancel, true);
  }, [host]);
  const onKeyDown = useEffectEvent((/** @type {KeyboardEvent} */ event) => {
    // The keys of the page, such as M, wait until it answers again.
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      void end('skip');
    } else if (event.key === 'ArrowRight' && stop !== last && !quiet && !(event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)) {
      event.preventDefault();
      void next();
    }
  });
  const open = place !== null;
  useEffect(() => {
    if (!open) return undefined;
    const press = (/** @type {KeyboardEvent} */ event) => onKeyDown(event);
    addEventListener('keydown', press, true);
    return () => removeEventListener('keydown', press, true);
  }, [open]);
  const searching = quiet && (place === 'tries' || place === 'race');
  useEffect(() => {
    if (!searching) return undefined;
    const timer = setTimeout(() => setLong(true), LONG_SEARCH_MS);
    return () => { clearTimeout(timer); setLong(false); };
  }, [searching]);

  // The light goes from place to place and follows what it shows.
  useLayoutEffect(() => {
    if (!place) { held.current = null; return undefined; }
    // In another shape the page shows another part of itself, and there is nothing to glide from.
    if (drawn.current !== shape) {
      drawn.current = shape;
      turnedAt.current = performance.now();
      held.current = null;
    }
    // Above every window; a browser without popovers keeps it below them.
    if (!layer.current.matches(':popover-open')) layer.current.showPopover?.();
    return shine({ place, quiet, held, turnedAt: turnedAt.current, inWindow: host !== null, heads: second?.picks ?? [], facts: { height, winner: first?.winner, second: second?.winner },
      nodes: () => ({ dark: dark.current, rings: rings.current, card: card.current, chip: chip.current, link: link.current, marks: marks.current, touch: touch.current }) });
  }, [place, quiet, host, shape, height, first?.winner, second?.winner, second?.picks]);
  // Every stop is read from its title. The focus comes with the card: a key in between would reach the page behind.
  useLayoutEffect(() => { if (stop && !quiet) heading.current?.focus({ preventScroll: true }); }, [stop, quiet]);

  if (!place) return null;
  const words = stop && wordsAt(stop, { snapshot, height, first, second, payment, spent, exact: isExact(snapshot.nextBlock) });
  const note = place === 'found' ? <>{t('{name} found block #{height}', { name: <b>{first?.winner}</b>, height })}
    {first?.attempts !== undefined && first.attempts > 1 && <small>{t('after {count} attempts by all miners', { count: first.attempts.toLocaleString(locale()) })}</small>}</>
    : place === 'race' || long ? t('Everyone searches for block #{height}', { height: place === 'race' ? height + 1 : height }) : null;
  const marked = stop === 'loop' ? 4 : stop === 'inside' || stop === 'flow' ? 3 : 0;
  const away = quiet && (place === 'link' || place === 'pool'); // A window opens or closes, and the light comes with it.
  return createPortal(<div key={host ? 'window' : 'page'} ref={layer} popover="manual" className={`intro${quiet ? ' is-quiet' : ''}${away ? ' is-off' : ''}`} data-place={place}>
    <div className="intro-dark" ref={dark} aria-hidden="true" />
    <div ref={rings} aria-hidden="true">{RINGS.map(ring => <div key={ring} className="intro-ring" hidden />)}</div>
    {!host && (place === 'flow' || place === 'after') && <div className={`intro-sky${place === 'after' ? ' is-over' : ''}`} aria-hidden="true"
      ref={node => { clock.sky = node; return () => { clock.sky = null; }; }} />}
    {note && <div key={place} className="intro-chip" ref={chip}><p role="status">{note}{long && <small>{t('Sometimes it takes longer.')}</small>}</p>
      {long && <button type="button" className="card-kit-btn is-ghost" onClick={() => void end('skip')}>{t('Skip')}</button>}</div>}
    {place === 'link' && !quiet && <div ref={link}>
      {[t('Hash of #{height}', { height: height - 1 }), t('Previous')].map((name, i) => <span key={name} className={`intro-tag ${i ? 'is-source' : 'is-goal'}`} aria-hidden="true">
        <small>{name}</small><code><HashText hash={shortHash(snapshot.blocks[height - 1].hash, cardMode() === 'dock' ? 6 : 10)} zeroClass="intro-zeros" /></code></span>)}
      <svg aria-hidden="true"><path pathLength="1" /></svg>
      <button type="button" className="intro-touch" ref={touch} aria-label={t('Open block #{height}', { height })} onClick={() => void next()} />
    </div>}
    {place === 'pool' && !quiet && <button type="button" className="intro-touch is-row" ref={touch} aria-label={t('Open the first payment')} onClick={() => void next()} />}
    <div ref={marks} className="intro-marks" aria-hidden="true">{!quiet && RINGS.slice(0, marked).map(mark => <i key={place + mark} hidden>{mark + 1}</i>)}</div>
    {stop && words && <section className="intro-card" ref={card} role="dialog" aria-modal="true" aria-labelledby="intro-title" aria-describedby="intro-text">
      <div className="intro-bar" role="img" aria-label={t('{n} of {total}', { n: step + 1, total: stops.length })}>
        {chapters.map((chapter, i) => <span key={chapter[0]} style={{ '--n': chapter.length }}>
          <small>{i < 2 ? `Block #${height + i}` : t('And then')}</small>
          {chapter.map(id => <i key={id} className={id === stop ? 'is-now' : stops.indexOf(id) < step ? 'is-done' : undefined} />)}</span>)}
      </div>
      <div className="intro-words" key={place}><h2 id="intro-title" ref={heading} tabIndex={-1}>{words.title}</h2><div id="intro-text">{words.text}</div></div>
      <div className="intro-foot">
        {stop === last
          ? <button type="button" className="card-kit-btn is-ghost" onClick={() => void end('done', true)}>{t('Stay paused')}</button>
          : <button type="button" className="card-kit-btn is-ghost" onClick={() => void end('skip')}>{t('Skip')}</button>}
        <button type="button" className="btn-primary" onClick={() => void next()}>{actionAt(stop, { racing: snapshot.run.kind !== 'idle' || Boolean(first), last: stop === last, height })}</button>
      </div>
    </section>}
  </div>, host ?? document.body);
}
