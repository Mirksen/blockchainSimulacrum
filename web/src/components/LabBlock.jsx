import { useState } from 'react';
import { createPortal } from 'react-dom';
import { createHints } from '../lib/hints';
import { BlockInspector } from './workbench/BlockInspector';
import { BlockModel } from './workbench/BlockModel';
import { HashText } from './workbench/blockParts';
import './LabBlock.css';

const { hint } = createHints({
  inspect: (title, proof) => ({ title, text: proof
    ? 'Open this block to see its record, stored hash and link to the previous block.'
    : 'Open this position to see which payment it protects. This experiment draws blocks without computing hashes.' })
});

// A drawn position has a number, not a fictional hash, target or seal.
export function LabBlock({ context, block, position, children }) {
  const [origin, setOrigin] = useState(null);
  const number = block?.label ?? block?.number ?? position;
  const title = `${context} · Block ${number}`;
  return <>
    <button type="button" className="lab-block" aria-haspopup="dialog" aria-label={title}
      {...hint('inspect', title, block)} onClick={event => setOrigin(event.currentTarget)}>
      <BlockModel hash={block?.hash} />
      <span className="lab-block-id">{block ? `#${number}` : number}</span>
    </button>
    {origin && createPortal(<BlockInspector label={title} origin={origin} onClose={() => setOrigin(null)}
      model={<div className="pan-model"><BlockModel hash={block?.hash} />
        <span className="pan-screen"><b>#{number}</b>
          {block ? <code><HashText hash={block.hash.slice(0, 9)} zeroClass="chain-band-lz" />…</code> : <span>Model only</span>}
        </span>
      </div>}>
      <section className="lab-block-facts">
        <p>{context}</p><h2>Block {number}</h2>
        {children}
        {block ? <><p>{block.data}</p><dl>
          <dt>Nonce</dt><dd>{block.nonce}</dd>
          <dt>Stored hash</dt><dd><HashText hash={block.hash} /></dd>
          <dt>Previous hash</dt><dd>{block.previousHash}</dd>
        </dl></> : <p>This model draws blocks by hash share. No hash or seal was computed.</p>}
      </section>
    </BlockInspector>, document.body)}
  </>;
}
