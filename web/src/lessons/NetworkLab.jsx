import { useState } from 'react';
import { nodes, pending, rates, replay, traces } from './network.js';
import { catalog } from './catalog.js';
import { NetworkReplay } from './NetworkReplay.jsx';

function Peer({ id, peer, de }) {
  const waiting = pending(peer);
  return <section className="peer">
    <h3>{de ? 'Rechner' : 'Node'} {id}</h3>
    <div className="chain" aria-label={de ? 'Lokale Kette' : 'Local chain'} role="group">
      <span>G</span>
      {peer.chain.map(block => <span key={block.id}>{block.id}<small>{block.tx ?? '–'}</small></span>)}
    </div>
    <div>{de ? 'Warteliste' : 'Mempool'} · <strong>{waiting.length}</strong></div>
    <div className="waiting">{waiting.map(tx => <code key={tx}>{tx} · {rates[tx]} sat/B</code>)}</div>
  </section>;
}

export function NetworkLab({ lang, topic }) {
  const de = lang === 'de';
  const { steps } = catalog[lang][topic];
  const [step, setStep] = useState(topic === 'fork' ? 4 : 1);
  const [mode, setMode] = useState('steps');
  if (mode !== 'steps') return <NetworkReplay topic={topic} demo={mode === 'demo'} de={de} close={() => setMode('steps')} />;
  const state = replay(topic, step);
  return <>
    <div className="net-invite">
      <button className="btn" onClick={() => setMode('demo')}>
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <path d="M6 4h8M5 6l4 8M15 6l-4 8" /><circle cx="4" cy="4" r="2.5" /><circle cx="16" cy="4" r="2.5" /><circle cx="10" cy="16" r="2.5" />
        </svg>
        {de ? 'Netzwerk abspielen' : 'Play network'}
      </button>
      <p>{de ? 'Verfolge X durch eine Netztrennung. Spring zurück und ändere, wer den nächsten Block findet.' : 'Follow X through a network split. Rewind and change who finds the next block.'}</p>
    </div>
    <section className="experiment">
      <div className="actions">
        <h2>{`${de ? 'Schritt' : 'Step'} ${step} / ${traces[topic].steps.length}`}</h2>
        <button className="btn" disabled={!step} onClick={() => setStep(step - 1)}>{de ? 'Zurück' : 'Previous'}</button>
        <button className="btn btn-emphasized" onClick={() => setStep(step === steps.length ? 0 : step + 1)}>
          {step === steps.length ? (de ? 'Von vorn' : 'Replay') : (de ? 'Weiter' : 'Next step')}
        </button>
        <button className="btn" onClick={() => setMode('free')}>{de ? 'Frei ausprobieren' : 'Try free play'}</button>
      </div>
      <p role="status">{steps[step - 1] ?? (de ? 'Alle beginnen bei G.' : 'Everyone starts at G.')}</p>
      <div className="peers">{nodes.map(id => <Peer key={id} id={id} peer={state.peers[id]} de={de} />)}</div>
      <details><summary>{de ? 'So liest du das Modell' : 'How to read this model'}</summary>
        <p>{de ? 'G ist der gemeinsame Startblock. Unter jeder Blocknummer steht die Zahlung oder ein Strich für einen leeren Block. Die lokale Warteliste heißt Mempool. Ein Miner nimmt höchstens eine Zahlung, die mit der höchsten Gebühr pro Byte. Bei gleich viel Arbeit bleibt die bisherige Kette. Hier sind alle Blöcke gültig und gleich schwer. Das Modell berechnet keine Hashes und sendet nichts an Bitcoin.' : 'G is the common starting block. Below each block ID is its payment or a dash for an empty block. The mempool is a local waiting list. A miner takes at most one payment, the one with the highest fee per byte. Equal work keeps the current chain. All blocks here are valid and add equal work. This model does not hash or send anything to Bitcoin.'}</p>
      </details>
    </section>
  </>;
}
