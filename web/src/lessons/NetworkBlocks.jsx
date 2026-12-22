import { memo, useLayoutEffect, useRef, useState } from 'react';
import { Modal } from '../components/Modal.jsx';
import { BlockModel } from '../components/workbench/BlockModel.jsx';
import { nodes, pending, rates } from './network.js';
import { CloseButton } from '../components/CloseButton';
import './NetworkBlocks.css';

// A model block has no hash or target. Use the Polar housing, but identify
// the miner on the lid instead of inventing a proof, fingerprint or target.
export const NetworkModel = memo(function NetworkModel({ id }) {
  return <span className="net-model" aria-hidden="true">
    <BlockModel />
    <span className="net-seal" data-miner={id[0]}>
      <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="3">
        <circle cx="32" cy="32" r="29" opacity=".4" />
        <path d="M16 21H48L32 48Z" />
        <circle cx="16" cy="21" r="6" /><circle cx="48" cy="21" r="6" /><circle cx="32" cy="48" r="6" />
      </svg>
    </span>
  </span>;
});

function zoom(source, target, closing) {
  if (!target.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const a = source.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  if (!a.width || !b.width) return;
  const x = a.left - b.left + (a.width - b.width) / 2;
  const y = a.top - b.top + (a.height - b.height) / 2;
  const timing = { duration: closing ? 340 : 520, direction: closing ? 'reverse' : 'normal', easing: 'cubic-bezier(.25,.78,.26,1)' };
  return target.animate([{ transform: `translate(${x}px, ${y}px) scale(${a.width / b.width})` }, { transform: 'none' }], timing);
}

function BlockDetail({ state, selected, block, source, de, dismiss }) {
  const model = useRef(null);
  const leaving = useRef(false);
  const { id, parent, tx } = block;
  const peer = state.peers[selected];
  const position = peer.chain.indexOf(block);
  const side = parent && position < 0;
  const depth = peer.chain.length - position;
  const unit = de ? (depth === 1 ? 'Bestätigung' : 'Bestätigungen') : (depth === 1 ? 'confirmation' : 'confirmations');
  // Measure only after the parent native dialog has entered the top layer.
  useLayoutEffect(() => {
    const request = requestAnimationFrame(() => { if (!leaving.current) zoom(source, model.current, false); });
    return () => cancelAnimationFrame(request);
  }, [source]);
  function close() {
    if (leaving.current) return;
    leaving.current = true;
    const animation = zoom(source, model.current, true);
    if (animation) animation.finished.then(dismiss, dismiss);
    else dismiss();
  }
  const title = `Block ${id} · ${de ? 'Rechner' : 'Node'} ${selected}`;
  return <Modal label={title} onClose={close}>
    <div className="net-detail">
      <CloseButton className="net-dismiss" aria-label={de ? 'Block schließen' : 'Close block'} onClick={close} />
      <div ref={model} className="net-display">
        <NetworkModel id={id} />
        <span aria-hidden="true"><b>Block {id}</b><span>{parent ? `${parent} ← ${id}` : 'Genesis'}</span><span>{tx ? `${de ? 'Zahlung' : 'Payment'} ${tx}` : de ? 'Keine Zahlung' : 'No payment'}</span></span>
      </div>
      <div className="net-facts">
        <h2>{title}</h2>
        <p>{!parent ? (de ? 'Alle drei Ketten beginnen bei G.' : 'All three chains start at G.')
          : side ? (de ? 'Bekannter Nebenblock. Er zählt nicht zur Arbeit der aktiven Kette.' : 'Known side block. Its work does not count towards the active chain.')
            : (de ? `Höhe ${position + 1} · ${depth} ${unit} auf dieser Kette.` : `Height ${position + 1} · ${depth} ${unit} on this chain.`)}</p>
        {parent && <dl>
          <div><dt>{de ? 'Vorgänger' : 'Parent'}</dt><dd>{parent}</dd></div>
          <div><dt>{de ? 'Gefunden von' : 'Mined by'}</dt><dd>{id[0]}</dd></div>
          <div><dt>{de ? 'Arbeit dieses Blocks' : 'Block work'}</dt><dd>1</dd></div>
          <div><dt>{de ? 'Zahlung' : 'Payment'}</dt><dd>{tx ? `${tx} · ${rates[tx]} sat/B` : '–'}</dd></div>
        </dl>}
        <h3>{de ? 'Wer kennt diesen Block?' : 'Who knows this block?'}</h3>
        <div className="net-knowledge">{nodes.map(node => {
          const view = state.peers[node];
          const active = !parent || view.chain.includes(block);
          const known = view.blocks.includes(block);
          return <div key={node} data-active={active}><b>{node}</b>
            <span>{active ? (de ? 'aktiv' : 'active') : known ? (de ? 'Nebenblock' : 'side block') : (de ? 'unbekannt' : 'unknown')}</span>
          </div>;
        })}</div>
        {tx && <p>{de ? `Zahlung ${tx} bei ${selected}: ` : `Payment ${tx} at ${selected}: `}
          <strong>{pending(peer).includes(tx) ? 'Mempool' : `in ${peer.chain.find(b => b.tx === tx).id}`}</strong></p>}
      </div>
    </div>
  </Modal>;
}

const genesis = { id: 'G' };
export function NodeBlocks({ state, selected, de, pause }) {
  const [detail, inspect] = useState(null);
  const peer = state.peers[selected];
  const other = peer.blocks.filter(block => !peer.chain.includes(block));
  function tile(block, side = false) {
    const { id, tx } = block;
    return <button key={id} className="net-tile" aria-haspopup="dialog"
      aria-label={`Block ${id}${tx ? `, ${de ? 'Zahlung' : 'payment'} ${tx}` : ''}`}
      onClick={event => {
        pause?.();
        inspect({ source: event.currentTarget.querySelector('.net-model'), block });
      }}>
      <NetworkModel id={id} />
      <span>{side && `${block.parent}←`}{id}{block.parent && <small>{tx ?? '–'}</small>}</span>
    </button>;
  }
  return <>
    <div className="chain" role="group" aria-label={de ? 'Lokale Kette' : 'Local chain'}>
      {tile(genesis)}{peer.chain.map(block => tile(block))}
    </div>
    {pause && <div className="net-side">{de ? 'Nebenblöcke' : 'Side blocks'} · {other.length ? other.map(block => tile(block, true)) : '–'}</div>}
    {detail && <BlockDetail {...detail} state={state} selected={selected} de={de} dismiss={() => inspect(null)} />}
  </>;
}
