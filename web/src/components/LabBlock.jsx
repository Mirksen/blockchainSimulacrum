import { t } from '../i18n.js';
import { shortHash } from '../lib/shortHash';
import { recordText } from './recordText';
import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { createHints } from '../lib/hints';
import { BlockInspector } from './workbench/BlockInspector';
import { BlockModel } from './workbench/BlockModel';
import { HashText } from './workbench/blockParts';
import './LabBlock.css';

const { hint } = createHints({
  inspect: (title, proof, start) => ({ title, text: start
    ? t('Both chains continue from this block. Open it to see why only one of the two payments can count.')
    : proof
    ? t('Open this block to see its record, stored hash and link to the previous block.')
    : t('Open this block to see which payment it protects. This experiment draws blocks without computing hashes.') })
});

// A drawn position has a number, not a fictional hash, target or seal. `start` is the text on
// the last block two drawn chains share, which has no number of its own.
export function LabBlock({ context, block = undefined, position = undefined, start = undefined, children = undefined }) {
  const [origin, setOrigin] = useState(null);
  // A visit remembers the experiment, never a dialog above a history entry.
  useLayoutEffect(() => {
    if (origin) return () => setOrigin(null);
  }, [origin]);
  const number = block?.label ?? block?.number ?? position;
  const title = start ? context : `${context} · Block ${number}`;
  return <>
    <button type="button" className="lab-block" aria-haspopup="dialog" aria-label={title}
      {...hint('inspect', title, block, start)} onClick={event => setOrigin(event.currentTarget)}>
      <BlockModel hash={block?.hash} />
      <span className="lab-block-id">{start ?? (block ? `#${number}` : number)}</span>
    </button>
    {origin && createPortal(<BlockInspector label={title} origin={origin} onClose={() => setOrigin(null)}
      model={<div className="pan-model"><BlockModel hash={block?.hash} />
        <span className="pan-screen"><b>{start ?? `#${number}`}</b>
          {block ? <code><HashText hash={shortHash(block.hash, 10)} zeroClass="chain-band-lz" /></code> : <span>{t('Model only')}</span>}
        </span>
      </div>}>
      <section className="lab-block-facts">
        {start ? <h2>{context}</h2> : <><p>{context}</p><h2>Block {number}</h2></>}
        {children}
        {block ? <><p>{recordText(block)}</p><dl>
          <dt>Nonce</dt><dd>{block.nonce}</dd>
          <dt>{t('Stored hash')}</dt><dd><HashText hash={block.hash} /></dd>
          <dt>{t('Previous hash')}</dt><dd>{block.previousHash}</dd>
        </dl></> : <p>{t('This model draws blocks by hash share. No hash or seal was computed.')}</p>}
      </section>
    </BlockInspector>, document.body)}
  </>;
}
