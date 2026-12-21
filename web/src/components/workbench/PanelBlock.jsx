import { BlockModel } from './BlockModel';
import { HashText } from './blockParts';
import { shortHash } from '../../lib/shortHash';

// The welcome and the inspector show the same housing, display and stored seal.
export function PanelBlock({ index, hash, miner, count }) {
  return <div className="pan-model"><BlockModel hash={hash} />
    <span className="pan-screen"><b>#{index} · {miner || 'Genesis'}</b>
      <code><HashText hash={shortHash(hash, 10)} zeroClass="chain-band-lz" /></code>
      <span>{count} tx</span>
    </span>
  </div>;
}
