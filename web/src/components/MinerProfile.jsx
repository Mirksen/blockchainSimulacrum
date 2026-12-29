import { Fragment, useEffect, useRef, useState } from 'react';
import { ROUND_WINDOW } from '../../../shared/pool-proof.mjs';
import { locale, t } from '../i18n.js';
import { copyText } from '../lib/clipboard';
import { getMiner, isValidPoolName, minerProfileHash, POOL_HASH } from '../lib/poolApi';
import { leadingZeros, verifyRow } from '../lib/poolProof';
import { hint, term } from '../lib/hints/pool';
import { formatFindDifficulty, shareFindResult, shareMessage } from '../lib/shareFind';
import SealDisc from './SealDisc';
import { StageHead } from './Stage';
import { useFold } from './workbench/useFold';
import './MinerProfile.css';

const blockLink = height => `https://mempool.space/block/${height}`;
const formatNumber = value => Number(value).toLocaleString(locale() === 'de' ? 'de-DE' : 'en-US');
const formatTime = time => new Date(time).toLocaleString(locale() === 'de' ? 'de-DE' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' });
const zerosLabel = count => count === 1 ? t('1 zero') : t('{count} zeros', { count });
const formatRank = rank => (rank === null ? '—' : `#${rank}`);
const isAbort = error => error?.name === 'AbortError';
// A plain click stays in this page; a modified click opens the link as the browser does.
const plainClick = event => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

function copyMessage(result) {
  if (result === 'link-copied') return t('Link copied.');
  if (result === 'link-failed') return t('Copy the profile link from your address bar.');
  return shareMessage(result);
}

function FullHash({ hash }) {
  const zeros = leadingZeros(hash);
  return <code className="miner-profile-hash"><span className="miner-profile-zero">{hash.slice(0, zeros)}</span>{hash.slice(zeros)}</code>;
}

// The board and the profile verify the same public fields in this browser.
function ProofVerification({ block, onBoard = false }) {
  const check = verifyRow(block);
  const prefix = onBoard ? 'pool-panel' : 'miner-profile';
  const count = leadingZeros(check.hash);
  const zeros = count === 1 ? t('{count} zero', { count }) : t('{count} zeros', { count });
  return <div className={`${prefix}-verify`} role="status">
    <p className={check.matches ? `${prefix}-verify-ok` : onBoard ? 'pool-panel-error' : 'miner-profile-verify-bad'}>
      {check.matches ? t('Matches the listed hash: {zeros}, recorded for {name} in round {round}.', { zeros, name: block.name, round: block.round.height })
        : t('Check failed. The hash is different, or the block is not tied to this name and round.')}</p>
    <details>
      <summary>{t('Inspect proof data')}</summary>
      <p {...term('pool.header-check')}>{t('80-byte block header')}</p>
      <code className={`${prefix}-preimage`}>{check.header}</code>
      <p>{t('Recomputed hash')} <code className={`${prefix}-preimage`}>{check.hash}</code></p>
      <p {...term('pool.commitment')}>{t('Fingerprint of site, chain, round and name in the coinbase (commitment)')} <code className={`${prefix}-preimage`}>{check.commitment}</code></p>
    </details>
  </div>;
}

// On narrow screens the column labels sit above the values in each round.
function RoundMetric({ hintKey, children }) {
  return <td role="cell"><span className="miner-profile-cell-label" aria-hidden="true" {...term(hintKey)} />{children}</td>;
}

function ProofRow({ block }) {
  return <tr role="row" className="miner-profile-verify-row" ref={useFold()}><td role="cell" colSpan={6}><ProofVerification block={block} /></td></tr>;
}

function Rounds({ blocks }) {
  const [open, setOpen] = useState(null);
  return <div className="miner-profile-table" tabIndex={0} role="region" aria-labelledby="miner-profile-rounds-title">
    <table role="table">
      <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col" {...term('pool.round-block')}>{t('Bitcoin block')}</th><th role="columnheader" scope="col" {...term('pool.zeros')}>{t('Zeros')}</th>
        <th role="columnheader" scope="col" {...term('pool.difficulty')}>{t('Rarity')}</th><th role="columnheader" scope="col" {...term('pool.round-blocks')}>{t('Blocks')}</th>
        <th role="columnheader" scope="col" {...term('pool.found')}>{t('Found')}</th><th role="columnheader" scope="col"><span className="miner-profile-sr">{t('Rank and check')}</span></th></tr></thead>
      <tbody role="rowgroup">{blocks.map(block => {
        const key = `${block.round.height}:${block.round.hash}`;
        const isOpen = open === key;
        return <Fragment key={key}>
          <tr role="row" className="miner-profile-round">
            <td role="cell"><a href={blockLink(block.round.height)} target="_blank" rel="noreferrer" {...hint('pool.bitcoin-block', block.round.height)}>#{block.round.height}</a></td>
            <RoundMetric hintKey="pool.zeros">{block.bestZeros}</RoundMetric>
            <RoundMetric hintKey="pool.difficulty">{formatFindDifficulty(block.difficulty)}</RoundMetric>
            <RoundMetric hintKey="pool.round-blocks">{formatNumber(block.proofs)}</RoundMetric>
            <td role="cell" className="miner-profile-found"><time dateTime={new Date(block.foundAt).toISOString()}>{formatTime(block.foundAt)}</time></td>
            <td role="cell" className="miner-profile-check"><div>
              {block.rank && <span {...term('pool.round-rank')}>{t('Rank #')}{block.rank}</span>}
              <button type="button" className="btn btn-transparent miner-profile-verify-btn" aria-expanded={isOpen} {...hint('pool.verify')}
                aria-label={t('Verify the block of round {p0}', { p0: block.round.height })} onClick={() => setOpen(isOpen ? null : key)}>{t('Verify')}</button>
            </div></td>
          </tr>
          {isOpen && <ProofRow block={block} />}
        </Fragment>;
      })}</tbody>
    </table>
  </div>;
}

// One miner name's public profile: its ranks and every round it has a block in.
export function MinerProfile({ name, ownName = '', refreshKey = 0, onBack }) {
  const valid = isValidPoolName(name);
  /** @typedef {'loading' | 'ready' | 'unknown' | 'unavailable' | 'retrying'} LoadState */
  const [loaded, setLoaded] = useState(/** @type {{ name: string | null, state: LoadState, miner: import('../lib/poolApi').MinerProfile | null }} */ (
    { name: null, state: 'loading', miner: null }));
  const [copied, setCopied] = useState('');

  const heading = useRef(null);
  const retry = useRef(null);
  const asked = useRef(null);
  let state = loaded.name === name ? loaded.state : 'loading';
  const unavailable = state === 'unavailable';

  useEffect(() => {
    // After an error, wait for an explicit retry even if the board refreshes.
    if (!valid || unavailable) return undefined;
    const controller = new AbortController();
    function finish(/** @type {LoadState} */ next, miner = null) {
      if (controller.signal.aborted) return;
      if (next !== 'unavailable' && retry.current === document.activeElement) {
        heading.current.focus({ preventScroll: true });
      }
      setLoaded({ name, state: next, miner });
    }
    getMiner(name, { signal: controller.signal })
      .then(miner => finish('ready', miner))
      .catch(error => {
        if (!isAbort(error)) finish(error?.code === 'unknown-name' ? 'unknown' : 'unavailable');
      });
    return () => controller.abort();
  }, [name, valid, refreshKey, unavailable]);

  // Nothing to ask for a malformed name, and nothing to show without a block.
  if (!valid || (state === 'ready' && loaded.miner.blocks.length === 0)) state = 'unknown';
  const miner = state === 'ready' ? loaded.miner : null;
  const blocks = miner?.blocks ?? [];
  const listedBest = blocks.reduce((smallest, block) => (smallest === null || block.bestHash < smallest ? block.bestHash : smallest), /** @type {string | null} */ (null));
  const best = miner?.summary?.allTime.bestHash ?? listedBest;
  const sent = miner?.summary?.allTime.proofs ?? blocks.reduce((total, block) => total + block.proofs, 0);

  // Only the newest of two requests says how it ended.
  async function answer(pending) {
    const request = {};
    asked.current = request;
    const result = await pending;
    if (asked.current === request) setCopied(result);
  }
  function copyLink() {
    const { origin, pathname, search } = globalThis.location;
    void answer(copyText(`${origin}${pathname}${search}${minerProfileHash(name)}`).then(copied => (copied ? 'link-copied' : 'link-failed')));
  }

  return <div className="miner-profile">
    <a className="btn btn-default miner-profile-back" href={POOL_HASH} {...hint('pool.profile-back')} onClick={event => {
      if (!onBack || !plainClick(event)) return;
      event.preventDefault();
      onBack();
    }}><span aria-hidden="true">← </span>{t('Leaderboard')}</a>
    <div className="stage">
      <StageHead id="miner-profile-title" title={name} headingRef={heading}
        pill={ownName !== '' && ownName === name && <span className="stage-pill"><span className="miner-profile-you" {...term('pool.you')}>{t('you')}</span></span>}>
        {state === 'ready' && <button type="button" className="btn btn-transparent miner-profile-copy" {...hint('pool.copy-link')} onClick={copyLink}>{t('Copy link')}</button>}
      </StageHead>
      {copied && <p className="stage-say" role="status">{copyMessage(copied)}</p>}
      {state !== 'ready' && <div className="stage-body" aria-live="polite">
        {state === 'loading' && <p className="miner-profile-help">{t('Loading the profile…')}</p>}
        {state === 'unknown' && <p>{t('No blocks for this name yet.')}</p>}
        {(unavailable || state === 'retrying') && <div className="pool-panel-message">
          {unavailable
            ? <p className="miner-profile-note">{t('This profile could not be loaded.')}</p>
            : <p className="miner-profile-help">{t('Loading the profile…')}</p>}
          <button type="button" className="btn btn-default" ref={retry} aria-disabled={!unavailable}
            onClick={() => { if (unavailable) setLoaded({ name, state: 'retrying', miner: null }); }}>
            {t('Reload profile')}
          </button>
        </div>}
      </div>}
      {state === 'ready' && best && <div className="stage-body"><div className="miner-profile-best">
        <SealDisc className="miner-profile-seal" hash={best} />
        <div className="miner-profile-facts">
          <h3><span {...term('pool.profile-best')}>{t('Best hash')}</span></h3>
          <p className="miner-profile-zeros"><span {...term('pool.zeros')}>{zerosLabel(leadingZeros(best))}</span></p>
          <FullHash hash={best} />
          <button type="button" className="btn btn-default" {...hint('pool.share-find')} onClick={() => {
            void answer(shareFindResult({ name, bestHash: best }));
          }}>{t('Share best find')}</button>
        </div>
      </div></div>}
    </div>
    {state === 'ready' && <>
      <section className="stage-card miner-profile-summary" aria-labelledby="miner-profile-summary-title">
        <h3 id="miner-profile-summary-title">{t('Ranks and totals')}</h3>
        <dl className="miner-profile-stats">
          <div><dt><span {...term('pool.rank-recent')}>{t('Rank · last {p0} Bitcoin blocks', { p0: ROUND_WINDOW })}</span></dt><dd>{formatRank(miner.rank.window)}</dd></div>
          <div><dt><span {...term('pool.rank-all-time')}>{t('Rank · all time')}</span></dt><dd>{formatRank(miner.rank.allTime)}</dd></div>
          <div><dt><span {...term('pool.rounds')}>{t('Rounds')}</span></dt><dd>{formatNumber(miner.summary?.allTime.rounds ?? blocks.length)}</dd></div>
          <div><dt><span {...term('pool.blocks-sent')}>{t('Blocks sent')}</span></dt><dd>{formatNumber(sent)}</dd></div>
        </dl>
        {miner.summary?.window && <div className="miner-profile-window">
          <p><span {...term('pool.personal-window')}>{t('Rounds of the last {n} Bitcoin blocks', { n: ROUND_WINDOW })}</span>: {formatNumber(miner.summary.window.proofs)} {miner.summary.window.proofs === 1 ? t('block') : t('blocks')}{miner.summary.window.bestHash && <> {t('· best')} {zerosLabel(miner.summary.window.bestZeros)}</>}</p>
          {miner.summary.window.bestHash && <FullHash hash={miner.summary.window.bestHash} />}
        </div>}
        <p className="miner-profile-help">{t('Totals and the best hash cover all rounds still on the board. When space runs low, the board drops weaker entries.')}</p>
      </section>
      <section className="stage-card">
        <h3 id="miner-profile-rounds-title"><span {...term('pool.rounds')}>{t('Rounds')}</span></h3>
        <p className="miner-profile-help">{t('Showing the latest rounds (')}{blocks.length}).</p>
        <Rounds blocks={blocks} />
      </section>
    </>}
  </div>;
}
