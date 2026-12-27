import { useEffect, useState, useSyncExternalStore } from 'react';
import { locale, t } from '../../i18n.js';
import { getLeaderboard } from '../../lib/poolApi';
import { findsOf } from '../../lib/poolProof';
import { shortHash } from '../../lib/shortHash';
import { formatFindDifficulty } from '../../lib/shareFind';
import { hint } from '../../lib/hints';
import './LeaderboardTicker.css';

// Slim band under the top bar that runs the all-time pool leaderboard from right to left
// (web/DESIGN.md, "Existing features in the workbench"). It pauses on hover and
// focus and is static under prefers-reduced-motion. An empty board still shows, as an
// invitation, so the leaderboard can be found before its first block; only an unavailable
// server hides the band. The visitor's own row (`ownName`) is marked "you". The only
// component of the shell that fetches: on mount, every `refreshMs` and when `refreshKey`
// changes (a block was accepted); `onBoard` hands the rows up.
export const TICKER_REFRESH_MS = 60_000;
const HIDDEN_KEY = 'proofofwork-ticker-hidden';
// Keep the choice across visits to Basics (which unmounts the band) even if storage is blocked.
let unsaved;
function tickerHidden() {
  if (unsaved !== undefined) return unsaved;
  try { return localStorage.getItem(HIDDEN_KEY) === '1'; }
  catch { return false; }
}

function rememberHidden(hidden) {
  try {
    localStorage.setItem(HIDDEN_KEY, hidden ? '1' : '0');
    unsaved = undefined;
  } catch { unsaved = hidden; }
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(callback) {
  const query = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(REDUCED_MOTION) : null;
  query?.addEventListener?.('change', callback);
  return () => query?.removeEventListener?.('change', callback);
}
const reducedMotion = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.(REDUCED_MOTION).matches);


function ShortHash({ hash }) {
  const text = typeof hash === 'string' ? hash : '';
  if (text.length < 9) return <span className="leaderboard-ticker-hash">{text || '–'}</span>;
  // Every leading zero stays readable: the row says "7 zeros", so the hash shows seven.
  const zeros = text.match(/^0*/)[0].length;
  const head = shortHash(text, Math.max(6, zeros));
  return (
    <span className="leaderboard-ticker-hash" title={text}>
      {zeros > 0 && <b className="leaderboard-ticker-zero">{head.slice(0, zeros)}</b>}
      {head.slice(zeros)}
    </span>
  );
}

function zerosText(count) {
  return count === 1 ? t('{count} zero', { count })
    : t('{count} zeros', { count });
}

// findsOf supplies English display values. Localize them at render time, not on refresh.
function findText(find) {
  if (find.label === 'Most blocks') {
    return { ...find, label: t('Most blocks'), value: locale() === 'de' ? find.value.replaceAll(',', '.') : find.value };
  }
  const label = find.label === 'Best today' ? t('Best today') : t('Latest find');
  return { ...find, label, value: zerosText(Number.parseInt(find.value, 10)) };
}

function Rows({ rows, finds, hidden = undefined, ownName }) {
  return (
    <span className="leaderboard-ticker-list" aria-hidden={hidden || undefined}>
      {rows.map((row, index) => (
        <span className={`leaderboard-ticker-row${row.name === ownName ? ' is-own' : ''}`} key={`${row.name}-${index}`}>
          <span className="leaderboard-ticker-rank">#{Number.isSafeInteger(row.rank) ? row.rank : index + 1}</span>
          <span className="leaderboard-ticker-name">{row.name}</span>
          {row.name === ownName && <span className="leaderboard-ticker-you">{t('you')}</span>}
          <span className="leaderboard-ticker-points">{zerosText(row.bestZeros)}<span> · {formatFindDifficulty(row.difficulty)}</span></span>
          <ShortHash hash={row.bestHash} />
        </span>
      ))}
      {finds.map(find => (
        <span className="leaderboard-ticker-row is-find" key={find.label}>
          <span className="leaderboard-ticker-find">{find.label}</span>
          <span className="leaderboard-ticker-name">{find.name}</span>
          <span className="leaderboard-ticker-points">{find.value}</span>
        </span>
      ))}
    </span>
  );
}

export function LeaderboardTicker({ onOpenPool, onBoard, refreshKey = 0, refreshMs = TICKER_REFRESH_MS, ownName = null }) {
  // undefined: the first answer is still to come, null: the server is unavailable.
  const [board, setBoard] = useState(/** @type {Awaited<ReturnType<typeof getLeaderboard>> | null | undefined} */ (undefined));
  const [hidden, setHidden] = useState(tickerHidden);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  const reduced = useSyncExternalStore(subscribeReducedMotion, reducedMotion, () => false);

  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    const load = async () => {
      try {
        const answer = await getLeaderboard({ signal: controller.signal });
        if (alive) { setBoard(answer); onBoard?.(answer.allTime); }
      } catch {
        // Unavailable or cancelled: disappear quietly until the next refresh succeeds.
        if (alive) { setBoard(null); onBoard?.(null); }
      }
    };
    void load();
    const timer = setInterval(load, refreshMs);
    return () => { alive = false; controller.abort(); clearInterval(timer); };
  }, [onBoard, refreshKey, refreshMs]);

  // The band keeps its place while the board loads, so nothing below it moves when it comes.
  if (board === undefined) return <div className="leaderboard-ticker" aria-hidden="true" />;
  if (!board) return null;

  function toggle() {
    setHidden(!hidden);
    rememberHidden(!hidden);
  }

  const rows = board.allTime;
  const finds = hidden ? [] : findsOf(board).map(findText);
  const leader = rows[0];
  const label = hidden ? t('Open the leaderboard') : `${t('All-time best')} · ${t('Open the leaderboard')}`;
  const summary = leader
    ? t('{miners}, leader {name} with {zeros}.', {
        miners: rows.length === 1 ? t('1 miner') : t('{n} miners', { n: rows.length }),
        name: leader.name, zeros: zerosText(leader.bestZeros),
      })
    : t('No blocks yet. Mine the first one.');
  const duration = `${Math.max(24, (rows.length + finds.length) * 6)}s`;
  const classes = ['leaderboard-ticker', paused && 'is-paused', reduced && 'is-static'].filter(Boolean).join(' ');

  return (
    <div className={classes} data-testid="leaderboard-ticker">
      {!hidden && <span id="ticker-summary" hidden>{summary}</span>}
      <button type="button" className="leaderboard-ticker-button" aria-label={label}
        aria-describedby={hidden ? undefined : 'ticker-summary'} {...hint('pool.ticker')} onClick={() => onOpenPool?.()}
        onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
        <span className="leaderboard-ticker-title">
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 10.5V6.5M6 10.5V2.5M10 10.5V4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          {hidden ? t('Leaderboard') : <span className="leaderboard-ticker-title-text">{t('All-time best')}</span>}
        </span>
        <span className="leaderboard-ticker-viewport" id="ticker-rows">
          {hidden ? null : leader
            ? <span className="leaderboard-ticker-track" style={{ '--leaderboard-ticker-duration': duration }}>
              <Rows rows={rows} finds={finds} ownName={ownName} />
              {!reduced && <Rows rows={rows} finds={finds} ownName={ownName} hidden />}
            </span>
            : <span className="leaderboard-ticker-empty">{t('No blocks yet. Mine the first one.')}</span>}
        </span>
        <span className="leaderboard-ticker-open">
          {t('Open')}
          <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5L8 6l-3.5 3.5" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </span>
      </button>
      <button type="button" className="leaderboard-ticker-toggle" aria-controls="ticker-rows" aria-expanded={!hidden}
        aria-label={hidden ? t('Show ticker') : t('Hide ticker')} {...hint('pool.toggle-ticker')} onClick={toggle}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M1 8Q8 -2 15 8Q8 18 1 8Z" />
          <circle cx="8" cy="8" r="2" />
          {!hidden && <path d="M2 2l12 12" />}
        </svg>
      </button>
    </div>
  );
}
