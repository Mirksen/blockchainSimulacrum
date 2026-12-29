import { useId, useLayoutEffect, useRef, useState } from 'react';
import { headerFields, le, meetsTarget } from '../../../../shared/bitcoin-block.mjs';
import { workOf } from '../../lib/miningTarget';
import { MAX_SHARE, MIN_SHARE } from '../../lib/blockchain';
import { COUNT_ZEROS, SLOW_MS } from '../../lib/powSearch';
import { percentText } from '../../lib/percentText';
import { hint } from '../../lib/hints';
import { term } from '../../lib/hints/details';
import { locale, t } from '../../i18n.js';
import { CloseButton } from '../CloseButton';
import { duration, fixed, minerColor, rateOf, shareOf, timeFor } from './minerDetailsModel';
import { media } from '../../hooks/media';
import { Modal } from '../Modal';
import { changeMiner, drawerMotion } from './drawerMotion';
import { Avatar, PencilIcon } from './blockParts';
import { shortHash, zerosOf } from './blockView';
import './cardKit.css';
import './MinerDetails.css';

const [subscribeOverlay, isOverlay] = media('(max-width: 1279.98px)');
const drawerControls = 'button, input';
const RECENT_ROWS = 20;
const count = value => Math.round(Number(value) || 0).toLocaleString(locale());
const zeroCount = n => String(n) === '1' ? t('1 zero') : t('{n} zeros', { n });

// Miner details (web/DESIGN.md, "Miner details"): a miner's share of the hashpower, which
// it can change at any time, and its newest attempts as they happen.
//
/**
 * @import { Member } from '../../lib/blockchain'
 * @import { ActionResult, Luck as LuckOf, MinerProgress } from '../../lib/workbenchSession'
 * @import { Bits, Zeros } from '../../../../shared/bitcoin-block.mjs'
 * @typedef {Pick<Member, 'name' | 'hashpower' | 'colorKey'> & { color?: string }} Racer
 * `miners` are the enabled ones. `bits` is the exact target; `difficulty`, its zeros, is only for reading.
 * @typedef {{ miner: Racer & { publicKey: Member['publicKey'] }, miners: Racer[], progress: MinerProgress | undefined, difficulty: Zeros, bits: Bits,
 *   isMining: boolean, winner: string | null, luck: LuckOf | null, slowMotion: boolean, onSlowMotion?: (on: boolean) => unknown,
 *   onShare?: (name: string, percent: number) => unknown, onRename?: (name: string, next: string) => ActionResult,
 *   onOpenForkLab: () => void, onClose: () => void }} DrawerProps
 */

export function MinerAvatar({ miner, size = 'md' }) {
  return <Avatar name={miner.name} color={miner.color} colorKey={miner.colorKey} className={`miner-av is-${size}`} fallback="var(--text-3)" />;
}

// The share slider: `onShare(name, percent)`; the other miners give way in proportion.
export function ShareSlider({ miner, miners, onShare, compact = false, note = true }) {
  const id = useId();
  const share = shareOf(miner, miners);
  const others = miners.filter(m => m.name !== miner.name);
  const alone = others.length === 0;
  return (
    <div className={`miner-share${compact ? ' is-compact' : ''}`} style={{ '--miner-color': minerColor(miner) }}>
      <div className="miner-share-row">
        <input id={id} type="range" min={MIN_SHARE} max={MAX_SHARE} step="1" value={alone ? 100 : Math.min(MAX_SHARE, Math.max(MIN_SHARE, share))}
          disabled={alone || !onShare} aria-label={t("{name}'s share of the hashpower", { name: miner.name })} {...hint('next.hashpower')}
          aria-valuetext={t('{share}%, {share}% chance to find the next block', { share })}
          onChange={event => onShare?.(miner.name, Number(event.target.value))} />
        <output htmlFor={id} className="miner-share-value">{percentText(share)}</output>
      </div>
      {!compact && (
        <div className="miner-share-bar" aria-hidden="true">
          {miners.map(m => <i key={m.name} style={{ width: `${shareOf(m, miners)}%`, background: minerColor(m), opacity: m.name === miner.name ? 1 : 0.35 }} />)}
        </div>
      )}
      {note && <p className="miner-note">{alone ? t('The only miner racing: it has all the hashpower.')
        : t('Adjusts the other miners’ shares proportionally: {shares}', { shares: others.map(m => `${m.name} ${percentText(shareOf(m, miners))}`).join(' · ') })}</p>}
    </div>
  );
}

// One hash with its first `difficulty` characters checked: zeros that meet the target
// carry the proof color, the first character that does not is red.
export function MarkedHash({ hash, difficulty }) {
  const zeros = Math.min(zerosOf(hash), difficulty > 0 ? difficulty : 0);
  return (
    <span className="miner-hash">
      <span className="miner-hash-hit">{hash.slice(0, zeros)}</span>
      {zeros < difficulty ? <><span className="miner-hash-miss">{hash[zeros]}</span>{hash.slice(zeros + 1)}</> : hash.slice(zeros)}
    </span>
  );
}

// The newest attempts, newest first.
export function AttemptStream({ miner, stream, difficulty, rows = 24, winnerNonce = null }) {
  const list = (stream ?? []).slice(-rows).reverse();
  return (
    <div className="miner-stream" role="table" aria-label={t('Newest attempts of {p0}', { p0: miner.name })}>
      <div role="rowgroup"><div role="row" className="miner-stream-row miner-stream-head"><span role="columnheader">{t('Nonce')}</span><span role="columnheader">{t('Hash')}</span><span role="columnheader" aria-label={t('Leading zeros')}>{t('Zeros')}</span></div></div>
      <div role="rowgroup">
        {list.length === 0 && <div role="row" className="miner-stream-row is-empty"><span role="cell">{t('No attempts yet. Mine a block to watch {name} guess.', { name: miner.name })}</span></div>}
        {list.map(attempt => {
          // eslint-disable-next-line pow/one-home -- the race named the winner; this only skips an equal nonce under an older header
          const win = attempt.zeros >= difficulty && attempt.nonce === winnerNonce;
          const cls = win ? ' is-win' : attempt.zeros >= difficulty - 1 && attempt.zeros > 0 ? ' is-close' : attempt.zeros >= 2 ? ' is-some' : '';
          return (
            <div role="row" key={attempt.nonce} className={`miner-stream-row${cls}`}>
              <span role="cell" className="miner-stream-nonce">{count(attempt.nonce)}</span>
              <span role="cell" className="miner-stream-hash">
                <MarkedHash hash={attempt.hash.slice(0, -4)} difficulty={difficulty} /><span>{attempt.hash.slice(-4)}</span>
              </span>
              <span role="cell" className="miner-stream-zeros">{attempt.zeros}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// How many attempts had 0, 1, 2… leading zeros, against what chance predicts: each extra zero
// is 16 times rarer. Bars on a log scale, so the rare right side stays visible.
export function ZeroHistogram({ counts = [], difficulty }) {
  const total = counts.reduce((sum, n) => sum + n, 0);
  const last = Math.min(Math.max(difficulty, 2), COUNT_ZEROS);
  const columns = Array.from({ length: last + 1 }, (_, zeros) => {
    const n = zeros === last ? counts.slice(zeros).reduce((sum, v) => sum + v, 0) : counts[zeros] ?? 0;
    const expected = total * (zeros === last ? 16 ** -zeros : 16 ** -zeros * 15 / 16);
    return { zeros, n, expected, label: zeros === last ? `${zeros}+` : String(zeros) };
  });
  const top = Math.log10(Math.max(1, ...columns.map(c => Math.max(c.n, c.expected))) + 1);
  const height = v => (v > 0 ? Math.max(3, Math.log10(v + 1) / top * 100) : 0);
  return (
    <figure className="miner-hist">
      <div className="miner-hist-cols" role="img" aria-label={t('Attempts by leading zeros: {columns}', {
        columns: columns.map(c => t('{zeros} {n}, expected {expected}', {
          zeros: zeroCount(c.label), n: count(c.n), expected: count(c.expected)
        })).join('; ')
      })}>
        {columns.map(c => (
          // eslint-disable-next-line pow/one-home -- marks a column of whole zeros, no hash wins here
          <div key={c.zeros} className={`miner-hist-col${c.zeros >= difficulty ? ' is-goal' : ''}`}>
            <span className="miner-hist-n">{count(c.n)}</span>
            <span className="miner-hist-bar" style={{ height: `${height(c.n)}%` }} />
            <span className="miner-hist-exp" style={{ bottom: `${height(c.expected)}%` }} />
            <span className="miner-hist-label">{c.label}</span>
          </div>
        ))}
      </div>
      <figcaption className="miner-note">{t('Leading zeros in this round’s attempts. The dashed line shows the expected counts. Each extra zero is 16 times rarer.')}</figcaption>
    </figure>
  );
}

// The header this miner hashes. Only the nonce changes from attempt to attempt; the merkle
// root is its own, because its coinbase pays itself.
const HEADER_TERMS = { version: 'details.version', previousHash: 'details.previous-hash', merkleRoot: 'details.merkle-root',
  time: 'details.time', bits: 'details.bits', nonce: 'details.nonce' };
export function MinerHeader({ header, nonce, difficulty }) {
  if (!header || nonce == null) return <p className="miner-note">{t('The header appears with the first attempt.')}</p>;
  const fields = headerFields(header + le(nonce, 4));
  const labels = { version: t('Version'), previousHash: t('Previous hash'), merkleRoot: t('Merkle root'),
    time: t('Time'), bits: t('Bits'), nonce: t('Nonce') };
  const shown = { version: v => v, previousHash: v => shortHash(v, 16), merkleRoot: v => t('{hash} (includes its own reward payment)', { hash: shortHash(v, 16) }),
    time: v => v, bits: v => `0x${v.toString(16).padStart(8, '0')} · ${zeroCount(difficulty)}`, nonce: v => count(v) };
  return (
    <dl className="miner-header">
      {fields.map(field => (
        // eslint-disable-next-line pow/names-can-change -- a field of the block header, which nobody renames
        <div key={field.name} className={field.name === 'nonce' ? 'is-nonce' : undefined}>
          <dt {...term(HEADER_TERMS[field.name])}>{labels[field.name]}</dt><dd>{shown[field.name](field.value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Luck({ luck, miner }) {
  const races = luck?.races ?? 0;
  const own = luck?.perMiner?.[miner.publicKey];
  if (races < 5 || !own) return <p className="miner-note">{races === 1
    ? t('After 5 races, compare blocks won with the number expected from this miner’s share (1 race so far).')
    : t('After 5 races, compare blocks won with the number expected from this miner’s share ({races} races so far).', { races })}</p>;
  const expected = fixed(own.expected);
  const max = Math.max(own.won, own.expected, 1) * 1.25;
  return (
    <div className="miner-luck" style={{ '--miner-color': minerColor(miner) }}>
      <div className="miner-luck-bar" role="img" aria-label={own.won === 1 ? t('1 block won, {expected} expected', { expected })
        : t('{won} blocks won, {expected} expected', { won: own.won, expected })}>
        <span className="miner-luck-won" style={{ width: `${own.won / max * 100}%` }} />
        <span className="miner-luck-exp" style={{ left: `${own.expected / max * 100}%` }} />
      </div>
      {/* eslint-disable-next-line pow/plural-by-count -- shown from the fifth race on */}
      <p className="miner-note">{t('{won} won · {expected} expected from its share over {races} races this session.', { won: <b>{own.won}</b>, expected: <b>{expected}</b>, races })}</p>
    </div>
  );
}

// The newest attempt in slow motion, step by step.
function SlowStep({ attempt, difficulty, bits }) {
  if (!attempt) return null;
  return (
    <p className="miner-slow" role="status">
      {t('Nonce {nonce} → header → SHA-256 twice → {hash}', {
        nonce: <b>{count(attempt.nonce)}</b>, hash: <MarkedHash hash={shortHash(attempt.hash, 12)} difficulty={Math.min(difficulty, 12)} />
      })}
      {' '}{meetsTarget(attempt.hash, bits) ? <b className="miner-hash-hit">{t('{zeros}: block found!', { zeros: zeroCount(attempt.zeros) })}</b>
        : t('{n} of {difficulty} zeros, too large. Next nonce.', { n: Math.min(attempt.zeros, difficulty), difficulty })}
    </p>
  );
}

function statusOf({ miner, isMining, winner }) {
  if (winner === miner.name) return <span className="card-kit-pill is-ok"><i aria-hidden="true" />{t('Found the block')}</span>;
  if (isMining) return <span className="card-kit-pill is-live"><i aria-hidden="true" />{t('Hashing')}</span>;
  return <span className="card-kit-pill is-none">{t('Waiting for the next race')}</span>;
}

// Translate session errors on render, not when a rename is refused.
function renameError(message) {
  const taken = /^A wallet named (.+) already exists\.$/.exec(message);
  if (taken) return t('A participant named {name} already exists.', { name: taken[1] });
  const missing = /^(.+) does not exist\.$/.exec(message);
  if (missing) return t('{name} does not exist.', { name: missing[1] });
  switch (message) {
    case 'This miner cannot be renamed.': return t('This miner cannot be renamed.');
    case 'This name is not available.': return t('This name is not available.');
    case 'Wait until the current block is found.': return t('Wait until the current block is found.');
    case 'Use 2–16 letters or digits for the miner name.': return t('Use 2–16 letters or digits for the miner name.');
    default: return message;
  }
}

// Edit the session name in place. Enter and Tab both save changes.
function MinerNameField({ miner, onRename, edit, setEdit }) {
  const id = useId();
  const { draft = miner.name, error } = edit ?? {};
  function commit() {
    const next = draft.trim();
    if (next === miner.name) { setEdit({ draft: next }); return true; }
    const result = onRename(miner.name, next);
    if (result.ok) setEdit({ draft: next });
    else setEdit({ draft, error: result.error || 'This name is not available.' });
    return result.ok;
  }
  return (
    <>
      <label className="miner-drawer-name">
        <input aria-label={t('Name')} value={draft} maxLength={16} autoComplete="off" spellCheck={false}
          aria-invalid={Boolean(error)} aria-describedby={error ? id : undefined}
          onChange={event => setEdit({ draft: event.target.value })} onBlur={commit}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (commit()) event.currentTarget.select();
            }
          }} />
        <PencilIcon />
      </label>
      {error && <p className="card-kit-error" role="alert" id={id}>{renameError(error)}</p>}
    </>
  );
}

export function MinerDrawer(/** @type {DrawerProps} */ props) {
  const { miner, onClose } = props;
  // The dialog wrapper can change while the same miner stays selected.
  const [selected, setSelected] = useState(miner.publicKey);
  const [frozen, setFrozen] = useState(null); // The attempts captured when Freeze was pressed.
  const [edit, setEdit] = useState(null);
  if (selected !== miner.publicKey) {
    setSelected(miner.publicKey);
    setFrozen(null);
    setEdit(null);
  } else if (edit && (props.isMining || !props.onRename)) {
    setEdit(null);
  }

  const [asOverlay, setAsOverlay] = useState(isOverlay);
  const panel = useRef(null);
  const moving = useRef(null);
  const previous = useRef(null);
  useLayoutEffect(() => {
    const current = panel.current;
    const old = previous.current;
    previous.current = {
      key: miner.publicKey, head: current.querySelector('.miner-drawer-head'),
      color: current.style.getPropertyValue('--miner-color')
    };
    if (!asOverlay && old && old.key !== miner.publicKey) return changeMiner(current, old);
  }, [asOverlay, miner.publicKey]);
  useLayoutEffect(() => drawerMotion(panel.current, asOverlay), [asOverlay]);
  useLayoutEffect(() => subscribeOverlay(() => {
    // Capture focus before the native dialog closes or takes focus. A blur
    // caused by this move must not commit an unfinished name.
    const active = /** @type {HTMLInputElement} */ (document.activeElement);
    const next = isOverlay();
    if (next === asOverlay) return;
    if (panel.current?.contains(active)) {
      const index = [...panel.current.querySelectorAll(drawerControls)].indexOf(active);
      moving.current = {
        index, type: active.type, miner: miner.publicKey,
        start: active.selectionStart, end: active.selectionEnd, direction: active.selectionDirection
      };
    }
    setAsOverlay(next);
  }), [asOverlay, miner.publicKey]);
  useLayoutEffect(() => {
    const focus = moving.current;
    if (!focus) return;
    moving.current = null;
    const target = panel.current.querySelectorAll(drawerControls)[focus.index];
    if (!target || target.type !== focus.type || focus.miner !== miner.publicKey) return;
    target.focus();
    if (focus.start != null) target.setSelectionRange(focus.start, focus.end, focus.direction);
  }, [asOverlay, miner.publicKey]);

  const drawer = (
    <aside ref={panel} onBlurCapture={event => { if (moving.current) event.stopPropagation(); }}
      className="miner-drawer" aria-label={miner.name} style={{ '--miner-color': minerColor(miner) }}
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
      <MinerContents key={miner.publicKey} {...props} asOverlay={asOverlay} frozen={frozen} setFrozen={setFrozen} edit={edit} setEdit={setEdit} />
    </aside>
  );
  // drawerMotion takes the drawer out, on a phone too.
  return asOverlay ? <Modal label={miner.name} onClose={onClose} leave={null}>{drawer}</Modal> : drawer;
}

/** @param {DrawerProps & Record<'asOverlay' | 'frozen' | 'setFrozen' | 'edit' | 'setEdit', any>} props  The last five are the drawer's own state. */
function MinerContents({ miner, miners, progress, difficulty, bits, isMining, winner, luck, slowMotion, onSlowMotion, onShare, onRename, onOpenForkLab, onClose, asOverlay, frozen, setFrozen, edit, setEdit }) {
  const closeRef = useRef(null);
  useLayoutEffect(() => {
    const opener = /** @type {HTMLElement} */ (document.activeElement);
    const drawer = closeRef.current.closest('aside');
    closeRef.current.focus({ preventScroll: true });
    return () => {
      if (asOverlay || !drawer.contains(document.activeElement)) return;
      // The race can start or finish while open, replacing the original lane button.
      const target = opener?.isConnected ? opener : document.querySelector('.next-block-who[aria-expanded="true"]');
      target?.focus({ preventScroll: true });
    };
  }, [asOverlay]);
  const share = shareOf(miner, miners);
  const racing = miners.some(m => m.name === miner.name);
  const rate = rateOf(progress);
  const stream = progress?.stream ?? [];
  const attempts = workOf(bits);
  const winnerNonce = winner === miner.name ? progress?.nonce : null;
  return (
    <>
      <div className="miner-drawer-head">
        <CloseButton ref={closeRef} aria-label={t('Close miner details')} onClick={onClose} />
        <MinerAvatar miner={miner} size="lg" />
        <div className="miner-drawer-who">
          {!isMining && onRename
            ? <MinerNameField miner={miner} onRename={onRename} edit={edit} setEdit={setEdit} />
            : <h2>{miner.name}</h2>}
          {statusOf({ miner, isMining, winner })}
        </div>
      </div>
      <div className="miner-drawer-body">
        <section className="miner-sec" aria-labelledby="miner-sec-power">
          <div className="miner-sec-head"><h3 id="miner-sec-power">{t('Hashpower')}</h3>
            {share > 50 && racing && (
              <button type="button" className="miner-majority" onClick={onOpenForkLab}>
                {t('Majority: it could rewrite the chain. Try it in Competing branches →')}
              </button>
            )}
          </div>
          {racing ? <ShareSlider miner={miner} miners={miners} onShare={onShare} />
            : <p className="miner-note">{t('{name} is switched off and does not race. Switch it on in its wallet details.', { name: miner.name })}</p>}
          <dl className="miner-kpis">
            <div><dt>{t('Attempts per second')}</dt><dd>{rate ? count(rate) : '–'}</dd></div>
            <div><dt>{t('Chance to find the next block')}</dt><dd>{racing ? percentText(share) : '–'}</dd></div>
            <div><dt>{t('Expected time to find a block')}</dt><dd>{rate ? duration(timeFor(attempts, rate)) : '–'}</dd></div>
            <div><dt>{t('Attempts this round')}</dt><dd>{count(progress?.iterations)}</dd></div>
          </dl>
        </section>
        <section className="miner-sec" aria-labelledby="miner-sec-stream">
          <div className="miner-sec-head"><h3 id="miner-sec-stream">{isMining ? t('Live attempts') : t('Last round’s attempts')}</h3>
            <span className="miner-tools">
              <button type="button" className="card-kit-btn is-sm" aria-pressed={Boolean(frozen)} onClick={() => setFrozen(f => (f ? null : stream))}>{frozen ? t('Resume') : t('Freeze')}</button>
              <button type="button" className="card-kit-btn is-sm" aria-pressed={slowMotion} onClick={() => onSlowMotion?.(!slowMotion)}
                title={t('One attempt every quarter second for the whole race, until this view closes or the block is found')}>{t('Slow motion')}</button>
            </span>
          </div>
          <p className="miner-note">{t('A block needs a hash not above the target. It starts with at least')} <b className="miner-hash-hit">{'0'.repeat(difficulty)}</b>{t('. The first character that should be 0 but is not is marked.')}</p>
          <AttemptStream miner={miner} stream={frozen ?? stream} difficulty={difficulty} rows={RECENT_ROWS} winnerNonce={winnerNonce} />
          <p className="miner-note">{slowMotion
            ? t('Slow motion: every attempt, one at a time. At {p0} tries per second a block takes about {p1}. It speeds up again when you close this view or the block is found.', { p0: Math.round(1000 / SLOW_MS), p1: duration(timeFor(attempts, 1000 / SLOW_MS)) })
            : !rate ? t('The newest attempts appear here while it mines.')
              : Math.round(rate) === 1 ? t('About 1 attempt per second; the list shows up to {rows} recent attempts.', { rows: RECENT_ROWS })
                : t('About {p0} attempts per second; the list shows up to {rows} recent attempts.', { p0: count(rate), rows: RECENT_ROWS })}</p>
          {slowMotion && isMining && <SlowStep attempt={stream.at(-1)} difficulty={difficulty} bits={bits} />}
        </section>
        <section className="miner-sec" aria-labelledby="miner-sec-best">
          <div className="miner-sec-head"><h3 id="miner-sec-best">{t('Best hash this round')}</h3></div>
          {progress?.best ? (
            <p className="miner-best"><MarkedHash hash={progress.best.hash} difficulty={difficulty} />
              <small>{t('nonce {nonce} · {zeros} · the smallest of {n} attempts', { nonce: count(progress.best.nonce), zeros: zeroCount(progress.best.zeros), n: count(progress.iterations) })}</small></p>
          ) : <p className="miner-note">{t('No attempt yet.')}</p>}
        </section>
        <section className="miner-sec" aria-labelledby="miner-sec-hist">
          <div className="miner-sec-head"><h3 id="miner-sec-hist">{t('How rare are zeros?')}</h3></div>
          <ZeroHistogram counts={progress?.zeroCounts} difficulty={difficulty} />
        </section>
        <section className="miner-sec" aria-labelledby="miner-sec-luck">
          <div className="miner-sec-head"><h3 id="miner-sec-luck">{t('Luck')}</h3></div>
          <Luck luck={luck} miner={miner} />
        </section>
        <section className="miner-sec" aria-labelledby="miner-sec-header">
          <div className="miner-sec-head"><h3 id="miner-sec-header">{t('What it hashes')}</h3><span className="miner-note">{t('only the nonce changes')}</span></div>
          <MinerHeader header={progress?.header} nonce={progress?.nonce} difficulty={difficulty} />
        </section>
      </div>
    </>
  );
}

// All miners' attempts side by side: more hashpower, a faster stream.
export function StreamWall({ miners, perMiner = {}, difficulty, onShare, onOpenDetails }) {
  return (
    <div className="miner-wall" role="group" aria-label={t('Attempts of every miner')}>
      {miners.map(miner => {
        const progress = perMiner[miner.name];
        const rate = rateOf(progress);
        return (
          <div key={miner.name} className="miner-wall-col" style={{ '--miner-color': minerColor(miner) }}>
            <div className="miner-wall-head">
              <MinerAvatar miner={miner} size="sm" />
              <button type="button" className="miner-wall-name" onClick={() => onOpenDetails?.(miner.name)} title={t('All details of {name}', { name: miner.name })}>{miner.name}</button>
              <span className="miner-note">{percentText(shareOf(miner, miners))}{rate ? ` · ${count(rate)}/s` : ''}</span>
            </div>
            <ShareSlider miner={miner} miners={miners} onShare={onShare} compact note={false} />
            <AttemptStream miner={miner} stream={progress?.stream} difficulty={difficulty} rows={12} />
          </div>
        );
      })}
    </div>
  );
}
