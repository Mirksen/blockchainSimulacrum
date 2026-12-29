import { Fragment, memo, useEffect, useMemo, useReducer, useState, useSyncExternalStore } from 'react';
import { blockLimit, nodes, pending, rates, replay } from './network.js';
import { branch, decisionTime, delays, demonstration, end, frameAt, links, payload, seconds, start } from './networkTime.js';
import { caption, summary } from './networkCaption.js';
import { NetworkMap } from './NetworkMap.jsx';
import { NodeBlocks } from './NetworkBlocks.jsx';
import { Modal } from '../components/Modal.jsx';
import { CloseButton } from '../components/CloseButton';
import { media } from '../hooks/media';
import './NetworkReplay.css';

/**
 * @import { Dispatch } from 'react'
 * @import { Frame, NetworkAction, TimedState } from './networkTime.js'
 * `original` is the recorded run a variant split from at `split`.
 * @typedef {{ frames: Frame[], time: number, playing: boolean, demo?: boolean, original?: Frame[], split?: number, example?: boolean }} Run
 * @typedef {{ topic?: string, demo: boolean, panorama?: boolean }} Setup
 * @typedef {NetworkAction | { type: 'pause' | 'play' | 'alternative' | 'compare' } | { type: 'seek', time: number } | { type: 'tick', ticks: number }
 *   | { type: 'choose', original: boolean } | ({ type: 'reset' } & Setup)} ReplayAction
 */

/**
 * @param {Setup} setup
 * @returns {Run}
 */
function initial({ topic, demo, panorama }) {
  const frames = demo ? demonstration() : start(topic ? replay(topic, 0) : undefined);
  return { frames, time: 0, playing: demo && !panorama, demo };
}

function duration(/** @type {Run} */ run) {
  return Math.max(end(run.frames), run.original ? end(run.original) : 0);
}

/**
 * @param {Run} run
 * @param {ReplayAction} action
 * @returns {Run}
 */
function update(run, action) {
  const { frames, time, original } = run;
  switch (action.type) {
    case 'reset': return initial(action);
    case 'pause': return { ...run, playing: false };
    case 'play': return { ...run, time: time >= duration(run) ? 0 : time, playing: !run.playing };
    case 'seek': return { ...run, time: action.time, playing: false };
    case 'tick': {
      if (!run.playing) return run;
      const next = Math.min(duration(run), time + action.ticks);
      return { ...run, time: next, playing: next < duration(run) };
    }
    case 'alternative':
      return { frames: demonstration('A'), original: frames, split: decisionTime, time: decisionTime, playing: true, example: true };
    case 'compare': return { ...run, original: frames, split: time, playing: false };
    case 'choose': {
      const keep = action.original ? original : frames;
      return { frames: keep, time: Math.min(time, end(keep)), playing: false };
    }
    default: {
      const next = branch(frames, time, action);
      if (next === frames) return run;
      // Never silently erase the rest of a recorded experiment after a seek.
      // A projection of automatic arrivals alone needs no backup.
      const replaces = frames.some(f => f.time > time && f.events.some(e => e.type !== 'deliver' || e.manual));
      return { frames: next, time: Math.floor(time) + 1, playing: false,
        original: original ?? (replaces ? frames : undefined), split: original ? Math.min(time, run.split) : time };
    }
  }
}

/** @param {{ run: Run, dispatch: Dispatch<ReplayAction>, de: boolean }} props */
function Transport({ run, dispatch, de }) {
  const { time, frames, original, playing } = run;
  const [speed, setSpeed] = useState(1);
  const last = duration(run);
  const marks = useMemo(() => [...new Set([...frames, ...(original ?? [])].map(f => f.time))].sort((a, b) => a - b), [frames, original]);
  const previous = marks.findLast(t => t < time);
  const next = marks.find(t => t > time);
  const seek = t => dispatch({ type: 'seek', time: t });
  useEffect(() => {
    if (!playing) return;
    let lastFrame, request;
    function step(now) {
      if (lastFrame !== undefined) dispatch({ type: 'tick', ticks: Math.min(now - lastFrame, 100) * speed / 100 });
      lastFrame = now;
      request = requestAnimationFrame(step);
    }
    request = requestAnimationFrame(step);
    return () => cancelAnimationFrame(request);
  }, [playing, speed, dispatch]);
  return <div className="net-transport">
    <div className="net-controls" role="group" aria-label={de ? 'Wiedergabe' : 'Playback'}>
      <button className="btn btn-emphasized" disabled={!last} onClick={() => dispatch({ type: 'play' })}>
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d={playing ? 'M2 1H6V15H2ZM10 1H14V15H10Z' : 'M3 1L15 8L3 15Z'} /></svg>
        {playing ? 'Pause' : time >= last && last ? (de ? 'Wiederholen' : 'Replay') : (de ? 'Abspielen' : 'Play')}
      </button>
      <button className="btn" disabled={previous === undefined} aria-label={de ? 'Zurück zum vorigen Ereignis' : 'Back to previous event'} onClick={() => seek(previous)}>← {de ? 'Zurück' : 'Back'}</button>
      <button className="btn" disabled={next === undefined} aria-label={de ? 'Weiter zum nächsten Ereignis' : 'Next event'} onClick={() => seek(next)}>{de ? 'Weiter' : 'Next'} →</button>
      <select aria-label={de ? 'Tempo' : 'Speed'} value={speed} onChange={event => setSpeed(Number(event.target.value))}>
        {[0.5, 1, 2].map(n => <option key={n} value={n}>{de ? String(n).replace('.', ',') : n}×</option>)}
      </select>
      <span>{seconds(Math.floor(time), de)} / {seconds(last, de)}&nbsp;s</span>
    </div>
    <div className="net-track">
      <input type="range" min="0" max={last} step="1" value={Math.floor(time)} disabled={!last}
        aria-label={de ? 'Modellzeit' : 'Model time'} aria-valuetext={`${seconds(Math.floor(time), de)}\u00a0s`}
        onChange={event => seek(Number(event.target.value))} />
      <div aria-hidden="true">{marks.map(t => <i key={t} style={{ left: `${100 * t / (last || 1)}%` }} />)}</div>
    </div>
  </div>;
}

const PaymentWatch = memo(/** @param {{ state: TimedState, de: boolean }} props */ function PaymentWatch({ state, de }) {
  const [tx, setTx] = useState('X');
  return <div className="net-watch">
    <label>{de ? 'Zahlung verfolgen' : 'Track payment'}
      <select value={tx} onChange={event => setTx(event.target.value)}>
        {Object.keys(rates).map(id => <option key={id}>{id}</option>)}
      </select>
    </label>
    {nodes.map(id => {
      const peer = state.peers[id];
      const block = peer.chain.find(b => b.tx === tx);
      const status = block ? 'confirmed' : peer.pool.includes(tx) ? 'waiting' : 'unknown';
      const label = block ? `in ${block.id}`
        : status === 'waiting' ? 'Mempool' : (de ? 'unbekannt' : 'unknown');
      return <span key={id} data-status={status}><b>{id}</b>{label}</span>;
    })}
  </div>;
});

const Inspector = memo(/** @param {{ state: TimedState, selected: string, de: boolean, dispatch: Dispatch<ReplayAction> }} props */ function Inspector({ state, selected, de, dispatch }) {
  const peer = state.peers[selected];
  const waiting = pending(peer).sort((a, b) => rates[b] - rates[a]);
  const unsent = Object.keys(rates).filter(tx => !nodes.some(id => state.peers[id].pool.includes(tx)));
  const mine = state.count < blockLimit;
  return <div className="net-inspector">
    <div className="net-row"><h3>{de ? 'Rechner' : 'Node'} {selected}</h3><span>{de ? 'Arbeit' : 'Work'} · {peer.chain.length}</span></div>
    <NodeBlocks state={state} selected={selected} de={de} pause={() => dispatch({ type: 'pause' })} />
    <div><strong>Mempool</strong> · {waiting.map(tx => `${tx} · ${rates[tx]} sat/B`).join(', ') || (de ? 'leer' : 'empty')}</div>
    <div>{de ? 'Unbekannt' : 'Unknown'} · {Object.keys(rates).filter(tx => !peer.pool.includes(tx)).join(', ') || '–'}</div>
    <div className="net-tools">
      <button className="btn" disabled={!mine} onClick={() => dispatch({ type: 'mine', at: selected })}>
        {de ? `${selected} findet Block` : `Mine at ${selected}`}
      </button>
      {state.isolated ? <button className="btn" onClick={() => dispatch({ type: 'isolate', at: null })}>{de ? 'Netz verbinden' : 'Reconnect'}</button>
        : <button className="btn" onClick={() => dispatch({ type: 'isolate', at: selected })}>{de ? `${selected} trennen` : `Isolate ${selected}`}</button>}
      {unsent.map(tx => <button key={tx} className="btn" onClick={() => dispatch({ type: 'send', at: selected, tx })}>
        {de ? 'Sende' : 'Send'} {tx} · {rates[tx]} sat/B
      </button>)}
    </div>
    {!mine && <p>{de ? 'Blocklimit erreicht. Stelle Nachrichten zu oder starte neu.' : 'Block limit reached. Deliver messages or restart.'}</p>}
  </div>;
});

const Traffic = memo(/** @param {{ state: TimedState, time: number, dispatch: Dispatch<ReplayAction>, de: boolean }} props */ function Traffic({ state, time, dispatch, de }) {
  return <>
    <div className="net-delays">
      <strong>{de ? 'Laufzeit pro Nachricht' : 'Delay per message'}</strong>
      {links.map(link => <label key={link}>{link[0]}–{link[1]}
        <select value={state.delay[link]} onChange={event => dispatch({ type: 'delay', link, ticks: Number(event.target.value) })}>
          {delays.map(ticks => <option key={ticks} value={ticks}>{seconds(ticks, de)}&nbsp;s</option>)}
        </select>
      </label>)}
    </div>
    <details><summary>{de ? 'Nachrichten einzeln zustellen' : 'Deliver messages manually'} · {state.queue.length}</summary>
      <p>{de ? 'Die Zeit zeigt, wann die Nachricht ankommt. Du kannst sie vorziehen, solange die Strecke verbunden ist.'
        : 'Times show when messages will arrive. Bring one forward on any connected link.'}</p>
      <div className="net-tools">{state.queue.map((m, index) => <button key={`${m.to}-${payload(m)}`} className="btn" disabled={m.due === null}
        onClick={() => dispatch({ type: 'deliver', index })}>
        {m.from} → {m.to} · {payload(m)} · {m.due === null ? (de ? 'getrennt' : 'held') : `${seconds(m.due, de)}\u00a0s`}
        {m.start !== null && m.start <= time && (de ? ' · unterwegs' : ' · in transit')}
      </button>)}</div>
    </details>
  </>;
});

/** @typedef {{ original?: Frame, split?: number, example?: boolean, demo?: boolean, frame: Frame, dispatch: Dispatch<ReplayAction>, de: boolean }} CompareProps */
const Compare = memo(/** @param {CompareProps} props */ function Compare({ original, split, example, demo, frame, dispatch, de }) {
  if (!original) return <div className="net-tools">
    {demo && <button className="btn" onClick={event => {
      const controls = event.currentTarget.closest('.net-lab').querySelector('.net-controls');
      controls.querySelector('button').focus({ preventScroll: true });
      controls.scrollIntoView?.({ block: 'start' });
      dispatch({ type: 'alternative' });
    }}>
      {de ? 'Was, wenn A statt B den dritten Block findet?' : 'What if A finds the third block instead of B?'}
    </button>}
    <button className="btn" onClick={() => dispatch({ type: 'compare' })}>{de ? 'Ab hier vergleichen' : 'Compare from here'}</button>
  </div>;
  return <div className="net-compare">
    <h3>{de ? 'Gleicher Start' : 'Same start'} · {seconds(Math.floor(split), de)}&nbsp;s</h3>
    <p>{example ? (de ? 'Nur der dritte Fund wechselt von B zu A. Was passiert mit X?' : 'Only the third find changes from B to A. What happens to X?')
      : (de ? 'Ändere die Variante auf der Karte. Die Uhr steuert beide Verläufe.' : 'Change the variant on the map. One clock controls both runs.')}</p>
    <table><caption>{de ? 'Spitze · Mempool je Rechner' : 'Tip · mempool at each node'}</caption>
      <thead><tr><th>{de ? 'Rechner' : 'Node'}</th><th>Original</th><th>{de ? 'Variante' : 'Variant'}</th></tr></thead>
      <tbody>{nodes.map(id => {
        const a = summary(original.state.peers[id]);
        const b = summary(frame.state.peers[id]);
        return <tr key={id}><th scope="row">{id}</th><td>{a}</td><td>{a !== b && <strong>≠ </strong>}{b}</td></tr>;
      })}</tbody>
    </table>
    <p>Original · {caption(original, de)}</p>
    <div className="net-tools">{[true, false].map(first => <button className="btn" key={String(first)} onClick={() => dispatch({ type: 'choose', original: first })}>
      {first ? (de ? 'Original behalten' : 'Keep original') : (de ? 'Variante behalten' : 'Keep variant')}
    </button>)}</div>
  </div>;
});

const EventLog = memo(/** @param {{ frames: Frame[], frame: Frame, dispatch: Dispatch<ReplayAction>, de: boolean }} props */ function EventLog({ frames, frame, dispatch, de }) {
  return <details><summary>{de ? 'Zu einem Ereignis springen' : 'Jump to an event'} · {frames.length}</summary>
    <div className="net-log">{frames.map(f => <button key={f.time} aria-current={f === frame ? 'step' : undefined}
      onClick={() => dispatch({ type: 'seek', time: f.time })}><b>{seconds(f.time, de)}&nbsp;s</b>{caption(f, de)}</button>)}</div>
  </details>;
});

// The parts stand below each other from the same width as in NetworkReplay.css.
const NARROW = media('(max-width: 760px)');

function focusLab(heading) {
  if (!heading) return;
  heading.focus({ preventScroll: true });
  heading.scrollIntoView?.({ block: 'start' });
}

export function NetworkReplay({ topic = undefined, demo, de = false, close, panorama = false, languageSwitch = null }) {
  const [run, dispatch] = useReducer(update, { topic, demo, panorama }, initial);
  const [selected, select] = useState('A');
  // Which run was started. `run.demo` ends with the first change to the demonstration.
  const [mode, setMode] = useState(demo);
  const narrow = useSyncExternalStore(...NARROW);
  const frame = frameAt(run.frames, run.time);
  const { state } = frame;
  const compare = <Compare original={run.original && frameAt(run.original, run.time)} split={run.split} example={run.example}
    demo={run.demo} frame={frame} dispatch={dispatch} de={de} />;
  // One column on a narrow screen: Tab and a screen reader meet the parts in the order they are seen in.
  const parts = {
    map: <NetworkMap state={state} selected={selected} select={select} time={run.time} de={de} />,
    compare: run.original && compare,
    inspector: <Inspector state={state} selected={selected} dispatch={dispatch} de={de} />,
    watch: <PaymentWatch state={state} de={de} />
  };
  function leave() {
    dispatch({ type: 'pause' });
    close();
  }
  function reset(example) {
    setMode(example);
    select('A');
    dispatch({ type: 'reset', demo: example, topic, panorama });
  }
  const lab = <section className={`net-lab ${panorama ? 'net-desk' : 'experiment'}`}>
    <div className="net-row"><h2 ref={panorama ? null : focusLab} tabIndex={-1}>{run.original ? (de ? 'Variante' : 'Variant') : (de ? 'Netzwerk' : 'Network')}</h2>
      {languageSwitch}
      {panorama && <div className="net-modes" role="group" aria-label={de ? 'Modus' : 'Mode'}>
        {[false, true].map(example => <button key={String(example)} className="btn" aria-pressed={mode === example}
          onClick={() => { if (mode !== example) reset(example); }}>
          {mode === example && <span aria-hidden="true">✓</span>}{example ? 'Demo' : de ? 'Freies Spiel' : 'Free play'}
        </button>)}
      </div>}
      <button className="btn" onClick={() => reset(mode)}>{de ? 'Neu starten' : 'Restart'}</button>
      {panorama ? <CloseButton className="net-dismiss" aria-label={de ? 'Zurück zum Panorama' : 'Back to Panorama'} title={de ? 'Zurück zum Panorama' : 'Back to Panorama'} onClick={leave} />
        : <button className="btn" onClick={leave}>{de ? 'Zurück zum Ablauf' : 'Back to steps'}</button>}
    </div>
    <p>{panorama && run.demo && !run.original ? (de ? 'Drei Rechner, jeder mit seiner eigenen Kopie der Kette. Drücke auf „Abspielen“ und verfolge Zahlung X, während A getrennt ist. Das ist ein lokales Modell. Deine eigene Kette pausiert.' : 'Three computers (nodes), each with its own copy of the chain. Press Play and watch payment X while A is cut off. This is a local model. Your own chain is paused.')
      : panorama && !mode ? (de ? 'Im freien Spiel bestimmst du, was passiert. Das ist ein lokales Modell. Deine eigene Kette pausiert. Wähle einen Rechner oder öffne einen Block.' : 'In free play you decide what happens. This is a local model. Your own chain is paused. Select a node or open a block.')
      : panorama ? (de ? 'Lokales Modell. Deine eigene Kette pausiert. Wähle einen Rechner oder öffne einen Block.' : 'Local model. Your own chain is paused. Select a node or open a block.')
      : de ? 'Wähle einen Rechner oder öffne einen Block. Du kannst jederzeit eingreifen.'
        : 'Select a node or open a block. You can step in at any time.'}</p>
    <Transport run={run} dispatch={dispatch} de={de} />
    <div className="net-caption" role="status">{caption(frame, de)}</div>
    <div className="net-stage">
      {(narrow ? ['compare', 'map', 'watch', 'inspector'] : ['map', 'compare', 'inspector', 'watch']).map(part => <Fragment key={part}>{parts[part]}</Fragment>)}
    </div>
    {!run.original && compare}
    <Traffic state={state} time={frame.time} dispatch={dispatch} de={de} />
    <EventLog frames={run.frames} frame={frame} dispatch={dispatch} de={de} />
    <details><summary>{de ? 'Was vereinfacht das Modell?' : 'What does the model simplify?'}</summary>
      <p>{de ? 'Alle drei Rechner sind auch Miner. G ist der Startblock. Die Nummer zählt Funde, nicht die Höhe. Jeder gültige Block bringt eine Einheit Arbeit. Nur mehr Gesamtarbeit verdrängt die lokale Kette. Bei einer Reorganisation können Zahlungen wieder warten.'
        : 'All three nodes also mine. G is the starting block. Numbers count finds, not height. Each valid block adds one unit of work. Only greater total work replaces the local chain. A reorg can return payments to the mempool.'}</p>
      <p>{de ? 'Der orange Punkt auf dem Deckel markiert den Finder auf der Karte. Unter dem Block steht seine Zahlung oder ein Strich. Von drei gleich großen, unabhängigen Zahlungen passt eine pro Block. Die höchste lokale Gebühr pro Byte gewinnt. Hier lernen die Rechner Zahlungen auch aus Nebenblöcken. Bitcoin Core nimmt sie von dort nicht in den Mempool auf. Bitcoin prüft Gültigkeit und lokale Aufnahmeregeln separat. Jeder echte Block enthält außerdem eine Coinbase-Transaktion, die den Miner bezahlt.'
        : 'The orange dot on the lid marks the miner’s position on the map. Under a block is its payment or a dash. One of three independent, equal-size payments fits per block. The highest local fee rate wins. Here, nodes also learn payments from side blocks. Bitcoin Core does not add those to its mempool. Bitcoin separately checks validity and local mempool policy. Every real block also holds a coinbase transaction that pays the miner.'}</p>
      <p>{de ? 'Jeder sendet direkt an beide Nachbarn, ein Paket pro Strecke gleichzeitig. Blöcke tragen ihre ganze Vorgeschichte. Nach Trennung oder Zeitänderung starten betroffene Übertragungen neu. Modellsekunden sind keine Messwerte. Keine echten Hashes, Signaturen oder Verbindungen zu Bitcoin. Alles bleibt in diesem Tab.'
        : 'Each node sends directly to both neighbours, one packet at a time per link. Blocks carry their full history. Affected transfers restart after reconnection or a delay change. Model seconds are not measurements. No real hashes, signatures or Bitcoin connections. Everything stays in this tab.'}</p>
    </details>
  </section>;
  return panorama ? <Modal label={de ? 'Netzwerk' : 'Network'} onClose={leave}>{lab}</Modal> : lab;
}
