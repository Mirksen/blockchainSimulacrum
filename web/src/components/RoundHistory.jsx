import { locale, t } from '../i18n.js';
import { shortHash } from '../lib/shortHash';
import { useEffect, useRef, useState } from 'react';
import { ROUND_WINDOW } from '../../../shared/pool-proof.mjs';
import { getRounds, minerProfileHash } from '../lib/poolApi';
import { hint, term } from '../lib/hints/pool';

// The list opens with its ten latest rounds.
const FIRST_ROWS = 10;
export function RoundHistory({ refreshKey = 0 }) {
  const [loaded, setLoaded] = useState(/** @type {{ state: 'loading' | 'ready' | 'unavailable' | 'retrying', rounds: import('../../../shared/pool-proof.mjs').FinishedRound[] }} */ ({ state: 'loading', rounds: [] }));
  const [all, setAll] = useState(false);
  const [tries, setTries] = useState(0);
  const heading = useRef(null);
  const retry = useRef(null);
  const shown = all ? loaded.rounds : loaded.rounds.slice(0, FIRST_ROWS);
  useEffect(() => {
    const controller = new AbortController();
    getRounds({ signal: controller.signal }).then(rounds => {
      if (controller.signal.aborted) return;
      // The button goes with the message: whoever pressed it continues at the heading.
      if (retry.current && retry.current === document.activeElement) heading.current.focus({ preventScroll: true });
      setLoaded({ state: 'ready', rounds });
    }).catch(() => { if (!controller.signal.aborted) setLoaded({ state: 'unavailable', rounds: [] }); });
    return () => controller.abort();
  }, [refreshKey, tries]);
  const failed = loaded.state === 'unavailable';
  return <section className="stage-card pool-panel-board pool-panel-rounds" data-state={loaded.state} aria-labelledby="finished-rounds-title">
    <h3 id="finished-rounds-title" tabIndex={-1} ref={heading}><span {...term('pool.finished-rounds')}>{t('Finished rounds')}</span></h3>
    <p>{t('Each round is tied to one real Bitcoin block and stays open for {p0} Bitcoin blocks, about a day. These rounds are over. Only entries still on the board count.', { p0: ROUND_WINDOW })}</p>
    {(loaded.state === 'loading' || loaded.state === 'retrying') && <p>{t('Loading finished rounds…')}</p>}
    {failed && <p role="alert">{t('Round history is unavailable right now.')}</p>}
    {(failed || loaded.state === 'retrying') && <button type="button" className="btn btn-default pool-panel-more" ref={retry} aria-disabled={!failed}
      onClick={() => { if (failed) { setLoaded({ state: 'retrying', rounds: [] }); setTries(tries + 1); } }}>{t('Reload finished rounds')}</button>}
    {loaded.state === 'ready' && loaded.rounds.length === 0 && <p>{t('No finished rounds with retained blocks yet.')}</p>}
    {loaded.rounds.length > 0 && <div className="pool-panel-table" role="region" aria-label={t('Finished round results')} tabIndex={0}>
      <table role="table">
        <thead role="rowgroup"><tr role="row">
          <th role="columnheader" {...term('pool.round-block')} scope="col">{t('Bitcoin block')}</th>
          <th role="columnheader" {...term('pool.miner-name')} scope="col">{t('Winner')}</th>
          <th role="columnheader" {...term('pool.best-hash')} scope="col">{t('Best hash')}</th>
          <th role="columnheader" {...term('pool.zeros')} scope="col">{t('Zeros')}</th>
          <th role="columnheader" {...term('pool.round-total')} scope="col">{t('Blocks in round')}</th>
        </tr></thead>
        <tbody role="rowgroup">{shown.map(row => <tr role="row" className="pool-panel-finished" key={`${row.round.height}:${row.round.hash}`}>
          <td role="cell" className="pool-panel-cell-round">
            <span className="pool-panel-cell-label" aria-hidden="true" {...term('pool.round-block')}>{t('Bitcoin block')}</span>
            <a href={`https://mempool.space/block/${row.round.height}`} target="_blank" rel="noreferrer" {...hint('pool.bitcoin-block', row.round.height)}>#{row.round.height}</a>
          </td>
          <td role="cell" className="pool-panel-cell-name">
            <span className="pool-panel-cell-label" aria-hidden="true" {...term('pool.miner-name')}>{t('Winner')}</span>
            <a href={minerProfileHash(row.name)} {...hint('pool.profile-link', row.name)}>{row.name}</a>
          </td>
          <td role="cell" className="pool-panel-cell-hash">
            <span className="pool-panel-cell-label" aria-hidden="true" {...term('pool.best-hash')}>{t('Best hash')}</span>
            <code title={row.bestHash}><span className="pool-panel-zero">{row.bestHash.slice(0, row.bestZeros)}</span>{shortHash(row.bestHash, Math.max(12, row.bestZeros)).slice(row.bestZeros)}</code>
          </td>
          <td role="cell" className="pool-panel-cell-zeros"><span className="pool-panel-cell-label" aria-hidden="true" {...term('pool.zeros')}>{t('Zeros')}</span>{row.bestZeros}</td>
          <td role="cell" className="pool-panel-cell-blocks"><span className="pool-panel-cell-label" aria-hidden="true" {...term('pool.round-total')}>{t('Blocks in round')}</span>{row.proofs.toLocaleString(locale())}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {!all && loaded.rounds.length > FIRST_ROWS && <button type="button" className="btn btn-default pool-panel-more" {...hint('pool.more-rounds')}
      onClick={() => setAll(true)}>{t('Show all {n}', { n: loaded.rounds.length })}</button>}
  </section>;
}
