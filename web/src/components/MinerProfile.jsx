import { Fragment, useEffect, useState } from 'react';
import { ROUND_WINDOW } from '../../../shared/pool-proof.mjs';
import { getMiner, isValidPoolName, minerProfileHash, POOL_HASH, POOL_UNAVAILABLE_MESSAGE, UNKNOWN_MINER_MESSAGE } from '../lib/poolApi';
import { formatDifficulty, leadingZeros, verifyRow } from '../lib/poolProof';
import { hint, term } from '../lib/hints/pool';
import { shareFind } from '../lib/shareFind';
import SealDisc from './SealDisc';
import './MinerProfile.css';

const blockLink = height => `https://mempool.space/block/${height}`;
const formatNumber = value => Number(value).toLocaleString('en-US');
const formatTime = time => new Date(time).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
const formatRank = rank => (rank === null ? '—' : `#${rank}`);
const isAbort = error => error?.name === 'AbortError';
// A plain click stays in this page; a modified click opens the link as the browser does.
const plainClick = event => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

function zerosLabel(count) { return `${count} ${count === 1 ? 'zero' : 'zeros'}`; }

function FullHash({ hash }) {
  const zeros = leadingZeros(hash);
  return <code className="miner-profile-hash"><span className="miner-profile-zero">{hash.slice(0, zeros)}</span>{hash.slice(zeros)}</code>;
}

// One round's block, recomputed in this browser from the public fields (as Verify on the board).
function Verification({ block }) {
  const check = verifyRow(block);
  return <div className="miner-profile-verify" role="status">
    <p {...term('pool.header-check')}>80-byte block header</p>
    <code className="miner-profile-preimage">{check.header}</code>
    <p>Recomputed hash <code className="miner-profile-preimage">{check.hash}</code></p>
    <p {...term('pool.commitment')}>Commitment in the coinbase transaction <code className="miner-profile-preimage">{check.commitment}</code></p>
    <p className={check.matches ? 'miner-profile-verify-ok' : 'miner-profile-verify-bad'}>
      {check.matches ? `Matches the listed hash: ${zerosLabel(block.bestZeros)}, recorded for ${block.name} in round ${block.round.height}.`
        : 'Verification failed. The hash or miner commitment does not match.'}</p>
  </div>;
}

// On narrow screens the column labels sit above the values in each round.
function RoundMetric({ hintKey, children }) {
  return <td role="cell"><span className="miner-profile-cell-label" aria-hidden="true" {...term(hintKey)} />{children}</td>;
}

function Rounds({ blocks }) {
  const [open, setOpen] = useState(null);
  return <div className="miner-profile-table" tabIndex={0} role="region" aria-labelledby="miner-profile-rounds-title">
    <table role="table">
      <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col" {...term('pool.round-block')}>Bitcoin block</th><th role="columnheader" scope="col" {...term('pool.zeros')}>Zeros</th>
        <th role="columnheader" scope="col" {...term('pool.difficulty')}>Difficulty</th><th role="columnheader" scope="col" {...term('pool.round-blocks')}>Blocks</th>
        <th role="columnheader" scope="col" {...term('pool.found')}>Found</th><th role="columnheader" scope="col"><span className="miner-profile-sr">Rank and check</span></th></tr></thead>
      <tbody role="rowgroup">{blocks.map(block => {
        const key = `${block.round.height}:${block.round.hash}`;
        const isOpen = open === key;
        return <Fragment key={key}>
          <tr role="row" className="miner-profile-round">
            <td role="cell"><a href={blockLink(block.round.height)} target="_blank" rel="noreferrer" {...hint('pool.bitcoin-block', block.round.height)}>#{block.round.height}</a></td>
            <RoundMetric hintKey="pool.zeros">{block.bestZeros}</RoundMetric>
            <RoundMetric hintKey="pool.difficulty">{formatDifficulty(block.difficulty)}</RoundMetric>
            <RoundMetric hintKey="pool.round-blocks">{formatNumber(block.proofs)}</RoundMetric>
            <td role="cell" className="miner-profile-found"><time dateTime={new Date(block.foundAt).toISOString()}>{formatTime(block.foundAt)}</time></td>
            <td role="cell" className="miner-profile-check"><div>
              {block.rank && <span {...term('pool.round-rank')}>Rank #{block.rank}</span>}
              <button type="button" className="btn btn-transparent miner-profile-verify-btn" aria-expanded={isOpen} {...hint('pool.verify')}
                aria-label={`Verify the block of round ${block.round.height}`} onClick={() => setOpen(isOpen ? null : key)}>Verify</button>
            </div></td>
          </tr>
          {isOpen && <tr role="row" className="miner-profile-verify-row"><td role="cell" colSpan={6}><Verification block={block} /></td></tr>}
        </Fragment>;
      })}</tbody>
    </table>
  </div>;
}

// One miner name's public profile: its ranks and every round it has a block in.
export function MinerProfile({ name, ownName = '', refreshKey = 0, onBack }) {
  const valid = isValidPoolName(name);
  const [loaded, setLoaded] = useState({ name: null, state: 'loading', miner: null });
  const [copied, setCopied] = useState('');

  useEffect(() => {
    if (!valid) return undefined;
    const controller = new AbortController();
    getMiner(name, { signal: controller.signal })
      .then(miner => { if (!controller.signal.aborted) setLoaded({ name, state: 'ready', miner }); })
      .catch(error => {
        if (isAbort(error) || controller.signal.aborted) return;
        setLoaded({ name, state: error?.code === 'unknown-name' ? 'unknown' : 'unavailable', miner: null });
      });
    return () => controller.abort();
  }, [name, valid, refreshKey]);

  let state = loaded.name === name ? loaded.state : 'loading';
  // Nothing to ask for a malformed name, and nothing to show without a block.
  if (!valid || (state === 'ready' && loaded.miner.blocks.length === 0)) state = 'unknown';
  const miner = state === 'ready' ? loaded.miner : null;
  const blocks = miner?.blocks ?? [];
  const listedBest = blocks.reduce((smallest, block) => (smallest === null || block.bestHash < smallest ? block.bestHash : smallest), null);
  const best = miner?.summary?.allTime.bestHash ?? listedBest;
  const sent = miner?.summary?.allTime.proofs ?? blocks.reduce((total, block) => total + block.proofs, 0);

  async function copyLink() {
    const { origin, pathname, search } = globalThis.location;
    try {
      await globalThis.navigator.clipboard.writeText(`${origin}${pathname}${search}${minerProfileHash(name)}`);
      setCopied('Link copied.');
    } catch {
      setCopied('Copy the profile link from your address bar.');
    }
  }

  return <section className="miner-profile" aria-labelledby="miner-profile-title">
    <a className="miner-profile-back" href={POOL_HASH} {...hint('pool.profile-back')} onClick={event => {
      if (!onBack || !plainClick(event)) return;
      event.preventDefault();
      onBack();
    }}><span aria-hidden="true">← </span>Leaderboard</a>
    <div className="miner-profile-head">
      <h3 id="miner-profile-title">{name}{ownName !== '' && ownName === name && <span className="miner-profile-you" {...term('pool.you')}>you</span>}</h3>
      {state === 'ready' && <button type="button" className="btn btn-transparent miner-profile-copy" {...hint('pool.copy-link')} onClick={copyLink}>Copy link</button>}
    </div>
    {copied && <p className="miner-profile-help" role="status">{copied}</p>}
    {state === 'loading' && <p className="miner-profile-help">Loading the profile…</p>}
    {state === 'unknown' && <p>{UNKNOWN_MINER_MESSAGE}</p>}
    {state === 'unavailable' && <p className="miner-profile-note">{POOL_UNAVAILABLE_MESSAGE}</p>}
    {state === 'ready' && <>
      {best && <div className="miner-profile-best">
        <SealDisc className="miner-profile-seal" hash={best} />
        <div className="miner-profile-label">
          <h4 {...term('pool.profile-best')}>Best hash</h4>
          <span {...term('pool.zeros')}>{zerosLabel(leadingZeros(best))}</span>
        </div>
        <FullHash hash={best} />
        <button type="button" className="btn btn-default" {...hint('pool.share-find')} onClick={async () => {
          setCopied(await shareFind({ name, bestHash: best }));
        }}>Share best find</button>
      </div>}
      <section className="miner-profile-summary" aria-labelledby="miner-profile-summary-title">
        <h4 id="miner-profile-summary-title">Ranks and totals</h4>
        <p className="miner-profile-help">Totals and the best hash cover all rounds still on the board. When space runs low, the board drops weaker entries.</p>
        <dl className="miner-profile-stats">
          <div><dt {...term('pool.rank-recent')}>{`Rank · last ${ROUND_WINDOW} blocks`}</dt><dd>{formatRank(miner.rank.window)}</dd></div>
          <div><dt {...term('pool.rank-all-time')}>Rank · all time</dt><dd>{formatRank(miner.rank.allTime)}</dd></div>
          <div><dt {...term('pool.rounds')}>Rounds</dt><dd>{formatNumber(miner.summary?.allTime.rounds ?? blocks.length)}</dd></div>
          <div><dt {...term('pool.blocks-sent')}>Blocks sent</dt><dd>{formatNumber(sent)}</dd></div>
        </dl>
        {miner.summary?.window && <div className="miner-profile-window">
          <p><span {...term('pool.personal-window')}>Last {ROUND_WINDOW} blocks</span>: {formatNumber(miner.summary.window.proofs)} {miner.summary.window.proofs === 1 ? 'block' : 'blocks'} · best {zerosLabel(miner.summary.window.bestZeros ?? '—')}</p>
          {miner.summary.window.bestHash && <FullHash hash={miner.summary.window.bestHash} />}
        </div>}
      </section>
      <h4 id="miner-profile-rounds-title" className="miner-profile-rounds-title" {...term('pool.rounds')}>Rounds</h4>
      <p className="miner-profile-help">Showing the latest rounds ({blocks.length}).</p>
      <Rounds blocks={blocks} />
    </>}
  </section>;
}
