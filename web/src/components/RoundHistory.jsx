import { useEffect, useState } from 'react';
import { ROUND_WINDOW } from '../../../shared/pool-proof.mjs';
import { getRounds, minerProfileHash } from '../lib/poolApi';
import { hint, term } from '../lib/hints/pool';

export function RoundHistory({ refreshKey = 0 }) {
  const [loaded, setLoaded] = useState({ state: 'loading', rounds: [] });
  useEffect(() => {
    const controller = new AbortController();
    getRounds({ signal: controller.signal }).then(rounds => {
      if (!controller.signal.aborted) setLoaded({ state: 'ready', rounds });
    }).catch(() => { if (!controller.signal.aborted) setLoaded({ state: 'unavailable', rounds: [] }); });
    return () => controller.abort();
  }, [refreshKey]);
  return <section className="pool-panel-board" aria-labelledby="finished-rounds-title">
    <h3 id="finished-rounds-title" {...term('pool.finished-rounds')}>Finished rounds</h3>
    <p className="pool-panel-help">{`Recent rounds outside the last ${ROUND_WINDOW} Bitcoin blocks. Results count only entries still on the board.`}</p>
    {loaded.state === 'loading' && <p>Loading finished rounds…</p>}
    {loaded.state === 'unavailable' && <p>Round history is unavailable right now.</p>}
    {loaded.state === 'ready' && loaded.rounds.length === 0 && <p>No finished rounds with retained blocks yet.</p>}
    {loaded.rounds.length > 0 && <div className="pool-panel-table" role="region" aria-label="Finished round results" tabIndex={0}>
      <table role="table">
        <thead role="rowgroup"><tr role="row">
          <th role="columnheader" {...term('pool.round-block')} scope="col">Bitcoin block</th>
          <th role="columnheader" {...term('pool.miner-name')} scope="col">Winner</th>
          <th role="columnheader" {...term('pool.best-hash')} scope="col">Best hash</th>
          <th role="columnheader" {...term('pool.zeros')} scope="col">Zeros</th>
          <th role="columnheader" {...term('pool.blocks')} scope="col">Blocks</th>
        </tr></thead>
        <tbody role="rowgroup">{loaded.rounds.map(row => <tr role="row" className="pool-panel-finished" key={`${row.round.height}:${row.round.hash}`}>
          <td role="cell" className="pool-panel-cell-round">
            <span className="pool-panel-cell-label" aria-hidden="true" {...term('pool.round-block')}>Bitcoin block</span>
            <a href={`https://mempool.space/block/${row.round.height}`} target="_blank" rel="noreferrer" {...hint('pool.bitcoin-block', row.round.height)}>#{row.round.height}</a>
          </td>
          <td role="cell" className="pool-panel-cell-name">
            <span className="pool-panel-cell-label" aria-hidden="true" {...term('pool.miner-name')}>Winner</span>
            <a href={minerProfileHash(row.name)} {...hint('pool.profile-link', row.name)}>{row.name}</a>
          </td>
          <td role="cell" className="pool-panel-cell-hash">
            <span className="pool-panel-cell-label" aria-hidden="true" {...term('pool.best-hash')}>Best hash</span>
            <code title={row.bestHash}><span className="pool-panel-zero">{row.bestHash.slice(0, row.bestZeros)}</span>{row.bestHash.slice(row.bestZeros, 12)}…</code>
          </td>
          <td role="cell" className="pool-panel-cell-zeros"><span className="pool-panel-cell-label" aria-hidden="true" {...term('pool.zeros')}>Zeros</span>{row.bestZeros}</td>
          <td role="cell" className="pool-panel-cell-blocks"><span className="pool-panel-cell-label" aria-hidden="true" {...term('pool.blocks')}>Blocks</span>{row.proofs.toLocaleString('en-US')}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </section>;
}
