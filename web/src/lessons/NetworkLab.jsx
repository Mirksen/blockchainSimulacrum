import { useState } from 'react';
import { nodes, pending, rates, replay, traces } from './network.js';
import { catalog } from './catalog.js';
import { NetworkReplay } from './NetworkReplay.jsx';
import { NodeBlocks } from './NetworkBlocks.jsx';

function Peer({ id, state, de }) {
  const waiting = pending(state.peers[id]);
  return <section className="peer">
    <h3>{de ? 'Rechner' : 'Node'} {id}</h3>
    <NodeBlocks state={state} selected={id} de={de} />
    <div>{de ? 'Warteliste' : 'Waiting list'} · <strong>{waiting.length}</strong></div>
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
      <div className="peers">{nodes.map(id => <Peer key={id} id={id} state={state} de={de} />)}</div>
      <details><summary>{de ? 'So liest du das Modell' : 'How to read this model'}</summary>
        <p>{de ? 'G ist der gemeinsame Startblock. Unter jeder Blocknummer steht die Zahlung oder ein Strich, wenn keine enthalten ist. Die lokale Warteliste heißt Mempool. Ein Miner nimmt höchstens eine Zahlung, die mit der höchsten Gebühr pro Byte. Bei gleich viel Arbeit bleibt die bisherige Kette. Hier sind alle Blöcke gültig und gleich schwer. Bei Bitcoin enthält jeder Block außerdem eine Coinbase-Transaktion, die den Miner bezahlt, und die Größe zählt in virtuellen Bytes (vB). Hier lernen die Rechner Zahlungen auch aus Nebenblöcken. Bitcoin Core nimmt sie von dort nicht in den Mempool auf. Das Modell berechnet keine Hashes und sendet nichts an Bitcoin.' : 'A node is a computer in the network. G is the common starting block. Below each block ID is its payment, or a dash for none. The mempool is a local waiting list. A miner takes at most one payment, the one with the highest fee per byte. Equal work keeps the current chain. All blocks here are valid and add equal work. In real Bitcoin, every block also holds a coinbase transaction that pays the miner, and size is counted in virtual bytes (vB). Here, nodes also learn payments from side blocks. Bitcoin Core does not add those to its mempool. This model does not hash or send anything to Bitcoin.'}</p>
      </details>
    </section>
  </>;
}
