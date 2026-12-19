import { useState } from 'react';
import { advance, blockLimit, nodes, pending, rates, replay, tip, traces } from './network.js';
import { catalog } from './catalog.js';

function Peer({ id, peer, de, mine, atLimit }) {
  const waiting = pending(peer);
  return <section className="peer">
    <h3>{de ? 'Rechner' : 'Node'} {id}</h3>
    <div className="chain" aria-label={de ? 'Lokale Kette' : 'Local chain'} role="group">
      <span>G</span>
      {peer.chain.map(block => <span key={block.id}>{block.id}<small>{block.tx ?? '–'}</small></span>)}
    </div>
    <div>{de ? 'Warteliste' : 'Mempool'} · <strong>{waiting.length}</strong></div>
    <div className="waiting">{waiting.map(tx => <code key={tx}>{tx} · {rates[tx]} sat/B</code>)}</div>
    {mine && <button className="btn" disabled={atLimit} onClick={mine}>
      {de ? `${id} findet Block` : `Mine at ${id}`}
    </button>}
  </section>;
}

function Sandbox({ state, change, de }) {
  const [sender, setSender] = useState('A');
  const unsent = Object.keys(rates).filter(tx => !nodes.some(id => state.peers[id].pool.includes(tx)));
  return <>
    <p>{de ? 'Wähle, wer einen Block findet und welche Nachricht als Nächstes ankommt. Jeder Block übermittelt seine gesamte Vorgeschichte.' : 'Pick who mines and which message arrives next. Each block carries its entire history.'}</p>
    {state.count === blockLimit && <p role="status">{de ? 'Blocklimit erreicht. Stelle Nachrichten zu oder starte neu.' : 'Block limit reached. Deliver messages or restart.'}</p>}
    {unsent.length > 0 && <div className="actions">
      <label>{de ? 'Neue Zahlung bei ' : 'New payment at '}
        <select value={sender} onChange={event => setSender(event.target.value)}>{nodes.map(id => <option key={id}>{id}</option>)}</select>
      </label>
      {unsent.map(tx => <button key={tx} className="btn" onClick={() => change({ type: 'send', at: sender, tx })}>
        {de ? 'Sende' : 'Send'} {tx} · {rates[tx]} sat/B
      </button>)}
    </div>}
    <h3>{de ? 'Nachricht zustellen' : 'Deliver message'} · {state.queue.length}</h3>
    <div className="actions">{state.queue.map((message, index) => {
      const payload = message.tx ?? tip(message);
      return <button className="btn" key={`${message.to}-${payload}`} onClick={() => change({ type: 'deliver', index })}>
        {message.from} → {message.to} · {payload}
      </button>;
    })}</div>
  </>;
}

export function NetworkLab({ lang, topic }) {
  const de = lang === 'de';
  const { steps } = catalog[lang][topic];
  const [step, setStep] = useState(topic === 'fork' ? 4 : 1);
  const [custom, setCustom] = useState(null);
  const state = custom ?? replay(topic, step);
  const change = action => setCustom(current => advance(current, action));
  return <section className="experiment">
    <div className="actions">
      <h2>{custom ? (de ? 'Freier Versuch' : 'Free play') : `${de ? 'Schritt' : 'Step'} ${step} / ${traces[topic].steps.length}`}</h2>
      {custom ? <>
        <button className="btn" onClick={() => setCustom(replay(topic, 0))}>{de ? 'Neu starten' : 'Restart'}</button>
        <button className="btn" onClick={() => setCustom(null)}>{de ? 'Zurück zum Ablauf' : 'Back to steps'}</button>
      </> : <>
        <button className="btn" disabled={!step} onClick={() => setStep(step - 1)}>{de ? 'Zurück' : 'Previous'}</button>
        <button className="btn btn-emphasized" onClick={() => setStep(step === steps.length ? 0 : step + 1)}>
          {step === steps.length ? (de ? 'Von vorn' : 'Replay') : (de ? 'Weiter' : 'Next step')}
        </button>
        <button className="btn" onClick={() => setCustom(replay(topic, 0))}>{de ? 'Frei ausprobieren' : 'Try free play'}</button>
      </>}
    </div>
    <p role="status">{custom ? nodes.map(id => `${id}: ${tip(state.peers[id])} · ${pending(state.peers[id]).join(', ') || '–'}`).join(' / ')
      : steps[step - 1] ?? (de ? 'Alle beginnen bei G.' : 'Everyone starts at G.')}</p>
    <div className="peers">{nodes.map(id => <Peer key={id} id={id} peer={state.peers[id]} de={de}
      mine={custom && (() => change({ type: 'mine', at: id }))} atLimit={state.count >= blockLimit} />)}</div>
    {custom && <Sandbox state={state} change={change} de={de} />}
    <details><summary>{de ? 'So liest du das Modell' : 'How to read this model'}</summary>
      <p>{de ? 'G ist der gemeinsame Startblock. Unter jeder Blocknummer steht die Zahlung oder ein Strich für einen leeren Block. Die lokale Warteliste heißt Mempool. Ein Miner nimmt höchstens eine Zahlung, die mit der höchsten Gebühr pro Byte. Bei gleich viel Arbeit bleibt die bisherige Kette. Hier sind alle Blöcke gültig und gleich schwer. Das Modell berechnet keine Hashes und sendet nichts an Bitcoin.' : 'G is the common starting block. Below each block ID is its payment or a dash for an empty block. The mempool is a local waiting list. A miner takes at most one payment, the one with the highest fee per byte. Equal work keeps the current chain. All blocks here are valid and add equal work. This model does not hash or send anything to Bitcoin.'}</p>
    </details>
  </section>;
}
