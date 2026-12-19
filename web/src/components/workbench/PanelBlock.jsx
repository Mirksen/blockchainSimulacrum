import { BlockModel } from './BlockModel';

// The welcome and the inspector show the same housing, display and stored seal.
export function PanelBlock({ index, hash, miner, count }) {
  return <div className="pan-model"><BlockModel hash={hash} />
    <span className="pan-screen"><b>#{index} · {miner || 'Genesis'}</b>
      <code><strong>{hash.match(/^0*/)[0]}</strong>{hash.replace(/^0*/, '').slice(0, 7)}…</code>
      <span>{count} tx</span>
    </span>
  </div>;
}
