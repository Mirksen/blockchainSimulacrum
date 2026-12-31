import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LanguageSwitch } from '../LanguageSwitch';
import { locale, t } from '../../i18n.js';
import { AnalyticsControl } from '../AnalyticsControl';
import { DEFAULT_COIN_NAME } from '../../lib/coinName';
import { hint } from '../../lib/hints';
import { setHelpMode, useHelpMode } from '../../lib/hints/helpMode';
import { leaveHintRoom } from '../../lib/hints/menuRoom';
import { late, loadMoves } from './lateMotion';
import { canMove } from './motion';
import './TopBar.css';

// Top bar of the rebuilt shell (web/DESIGN.md, "Information architecture"):
// brand, the Basics course and the four views, and the overflow menu (Choose a starting point reopens
// the first-visit question, Find your way around starts the workbench tour; its last lines name the virtual coin and whether this browser
// keeps the chain: `saveState` of the workbench session).
// The chain status lives once, on the chain itself.
// Presentational: the parent owns the view (and the URL hash), theme, sound and
// settings. Navigation links carry their hash for "open in new tab"; a plain
// click calls onNavigate(view) and leaves the hash to the parent.
/** @type {{ id: 'basics' | 'workbench' | 'hash-lab' | 'chain-lab' | 'pool', label: () => string, href: string }[]} */
const VIEWS = [
  { id: 'basics', label: () => t('Basics'), href: '#/basics' },
  { id: 'workbench', label: () => t('Panorama'), href: '#/' },
  { id: 'hash-lab', label: () => t('Hash lab'), href: '#/hash-lab' },
  { id: 'chain-lab', label: () => t('Chain lab'), href: '#/chain-lab' },
  { id: 'pool', label: () => t('Leaderboard'), href: '#/pool' },
];

const FOCUSABLE = 'a[href]:not(details:not([open]) *), button:not([disabled]), summary, details[open] input:not([disabled])';

function Logo() {
  return (
    <img src="/pixel-bridge.svg" className="top-bar-logo" width="22" height="22" alt="" aria-hidden="true" />
  );
}

const SAVE_NOTES = {
  saved: () => t('Chain saved in this browser'),
  'too-large': () => t('No room for the longer chain; an earlier state is saved'),
  unavailable: () => t('This browser does not keep the chain')
};
const Icon = {
  explain: <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.3" stroke="currentColor" strokeWidth="1.4" fill="none" /><path d="M6.2 6.3a1.9 1.9 0 1 1 2.6 1.8c-.5.2-.8.6-.8 1.1v.4" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" /><circle cx="8" cy="11.4" r=".9" fill="currentColor" /></svg>,
  more: <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>,
  reset: <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8a5 5 0 1 0 1.5-3.6M3 2.5v2.5h2.5" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  start: <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5v13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /><path d="M8 3h4.5l1.5 1.75-1.5 1.75H8zM8 8H3.5L2 9.75 3.5 11.5H8z" stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinejoin="round" /></svg>,
  introduction: <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2h4l3.5 9h-11z" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinejoin="round" /><path d="M4 14h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>,
  tour: <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.3" stroke="currentColor" strokeWidth="1.4" fill="none" /><path d="M10.6 5.4 9 9 5.4 10.6 7 7z" fill="currentColor" /></svg>,
  settings: <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.5h7M12.5 4.5h1M2.5 11.5h1M6.5 11.5h7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /><circle cx="11" cy="4.5" r="1.6" stroke="currentColor" strokeWidth="1.4" fill="none" /><circle cx="5" cy="11.5" r="1.6" stroke="currentColor" strokeWidth="1.4" fill="none" /></svg>,
  soundOn: <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6v4h2.5l3.5 3V3L5 6z" fill="currentColor" /><path d="M10.8 5.5a3.5 3.5 0 0 1 0 5M12.6 3.8a6 6 0 0 1 0 8.4" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" /></svg>,
  soundOff: <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6v4h2.5l3.5 3V3L5 6z" fill="currentColor" /><path d="M10.5 6l3.5 4M14 6l-3.5 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>,
  sun: <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3" fill="currentColor" /><path d="M8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 1.3M11.3 11.3l1.3 1.3M3.4 12.6l1.3-1.3M11.3 4.7l1.3-1.3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>,
  moon: <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M13 9.8A5.5 5.5 0 0 1 6.2 3a5.5 5.5 0 1 0 6.8 6.8z" fill="currentColor" /></svg>,
};

function plainClick(event) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

// The page challenge belongs to Basics, so its tab stays marked there. The start question has none.
const tabOf = view => VIEWS.findIndex(item => item.id === (view === 'page-challenge' ? 'basics' : view));

function NavLinks({ view, onSelect, className }) {
  const tab = tabOf(view);
  return (
    <ul className={className}>
      {VIEWS.map((item, i) => (
        <li key={item.id}>
          <a href={item.href} className={i === tab ? 'is-current' : undefined} {...hint(`nav.${item.id}`)}
            aria-current={i === tab ? (item.id === view ? 'page' : 'true') : undefined}
            onClick={event => { if (!plainClick(event)) return; event.preventDefault(); onSelect(item.id); }}>
            {item.label()}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function TopBar({
  view = 'workbench', controlsRef, onNavigate, coinName = DEFAULT_COIN_NAME, saveState = null,
  theme = 'dark', onTheme, muted = false, onMuted, onReset, onOpenSettings, onOpenStart, onOpenTour, onWelcome, onIntroduction, steps, onToggleSteps, compact = false,
}) {
  const [open, setOpen] = useState(false);
  const explaining = useHelpMode();
  const barRef = useRef(null);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const menuId = 'top-bar-menu';
  useEffect(loadMoves, []);

  const tab = tabOf(view);
  const lastTab = useRef(tab);
  // By view and not by press: Back and links change it too.
  useLayoutEffect(() => {
    const from = lastTab.current;
    lastTab.current = tab;
    return late(barRef.current, moves => moves.changeView(barRef.current, from, tab));
  }, [view, tab]);

  // React lets go of the menu right before it leaves the page, whatever closed it.
  const holdMenu = useCallback(menu => {
    menuRef.current = menu;
    return () => {
      late(menu, moves => moves.leaveMenu(menu));
      menuRef.current = null;
    };
  }, []);

  const close = (returnFocus = true) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  };

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!open || !canMove(menu)) return;
    const trigger = buttonRef.current.getBoundingClientRect();
    const x = trigger.left + trigger.width / 2 - menu.getBoundingClientRect().left;
    menu.style.transformOrigin = `${x}px top`;
    const animation = menu.animate([
      { transform: 'translateY(-5px) scale(.972)', opacity: 0, clipPath: 'inset(0 0 38% 0 round 20px)' },
      { transform: 'none', opacity: 1, clipPath: 'inset(0 0 0% 0 round 20px)' }
    ], { duration: 165, easing: 'ease-out' });
    return () => animation.cancel();
  }, [open]);

  // Where a pointer rests or a tap explains, the menu has its height before the first bubble. A finger
  // that only opens it gets the longer list; the keyboard makes room with its first bubble (HintLayer.jsx).
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!open || !(explaining || globalThis.matchMedia?.('(hover: hover)').matches)) return undefined;
    leaveHintRoom(menu);
    return () => menu.style.removeProperty('--hint-room');
  }, [open, explaining]);

  useEffect(() => {
    if (!open) return undefined;
    menuRef.current?.querySelector(FOCUSABLE)?.focus();
    // A tap on the bubble of an entry closes only the bubble.
    const onPointerDown = event => { if (!rootRef.current?.contains(event.target) && !event.target.closest?.('.hint-layer')) setOpen(false); };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const onKeyDown = event => {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = [...(menuRef.current?.querySelectorAll(FOCUSABLE) ?? [])];
    if (!items.length) return;
    // Home and End too: left to the browser, they scroll the menu away under the next arrow key.
    event.preventDefault();
    const index = items.indexOf(document.activeElement);
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: -1 }[event.key];
    items.at(next % items.length).focus();
  };

  const onBlur = event => {
    if (open && event.relatedTarget && !rootRef.current?.contains(event.relatedTarget)) setOpen(false);
  };

  const navigate = id => {
    if (open) close();
    onNavigate?.(id);
  };
  const nextTheme = theme === 'light' ? 'dark' : 'light';
  const coinLabel = t('{coinName} · virtual', { coinName });
  const menuLabel = compact ? t('Menu') : t('More');
  const mainLabel = t('Main');

  return (
    <header className={`top-bar${compact ? ' is-compact' : ''}`} ref={barRef}>
      <a className="top-bar-brand" href="#/" {...hint('nav.workbench')} aria-label={t('proofofwork.fyi home')}
        onClick={event => {
          if (!plainClick(event) || !onNavigate) return;
          event.preventDefault();
          navigate('workbench');
          if (window.scrollY) window.scrollTo({ top: 0, behavior: 'instant' });
        }}><Logo />proofofwork.fyi</a>
      {!compact && (
        <nav className="top-bar-nav" aria-label={mainLabel}>
          <NavLinks view={view} onSelect={navigate} className="top-bar-tabs" />
        </nav>
      )}
      {view === 'workbench' && <div id="pan-controls" ref={controlsRef} />}
      <div className="top-bar-end" ref={rootRef} onKeyDown={onKeyDown} onBlur={onBlur}>
        <LanguageSwitch compact />
        {/* Shown on touch screens only (TopBar.css): there a hint cannot open on hover. */}
        <button type="button" className="round-button top-bar-explain" data-hint-help-toggle=""
          aria-label={t('Explain mode')} aria-pressed={explaining} {...hint('menu.explain', explaining)}
          onClick={() => setHelpMode(!explaining)}>
          {Icon.explain}
        </button>
        <button ref={buttonRef} type="button" className="round-button top-bar-more"
          aria-label={menuLabel} {...hint('menu.more')}
          aria-expanded={open} aria-controls={open ? menuId : undefined}
          onClick={() => (open ? close() : setOpen(true))}>
          {Icon.more}
        </button>
        {open && (
          <div className="top-bar-menu" id={menuId} ref={holdMenu} role="group" aria-label={menuLabel}>
            {compact && (
              <nav className="top-bar-menu-section" aria-label={mainLabel}>
                <NavLinks view={view} onSelect={navigate} className="top-bar-menu-nav" />
              </nav>
            )}
            {(onWelcome || onIntroduction || onToggleSteps) && <div className="top-bar-menu-section">
              {onWelcome && <button className="top-bar-item" onClick={() => { close(); onWelcome(); }}>
                <Logo />{t('Open the welcome')}
              </button>}
              {onIntroduction && <button className="top-bar-item" {...hint('menu.introduction')} onClick={() => { close(); onIntroduction(); }}>
                {Icon.introduction}{t('Follow two blocks')}
              </button>}
              {onToggleSteps && <button className="top-bar-item" aria-pressed={steps} {...hint('menu.steps')}
                onClick={() => { close(); onToggleSteps(); }}>
                {Icon.tour}{t('One block at a time')}<span className="top-bar-item-state">{steps ? t('on') : t('off')}</span>
              </button>}
            </div>}
            <div className="top-bar-menu-section">
              <button type="button" className="top-bar-item" {...hint('menu.settings')} onClick={() => { close(); onOpenSettings?.(); }}>
                {Icon.settings}<span>{t('Settings')}</span>
              </button>
              <button type="button" className="top-bar-item" {...hint('menu.start')} onClick={() => { close(); onOpenStart?.(); }}>
                {Icon.start}<span>{t('Choose a starting point')}</span>
              </button>
              <button type="button" className="top-bar-item" {...hint('menu.tour')} onClick={() => { close(); onOpenTour?.(); }}>
                {Icon.tour}<span>{t('Find your way around')}</span>
              </button>
              <a className="top-bar-item" href={locale() === 'de' ? '/de/lessons/' : '/lessons/'} {...hint('lesson.labs')}>
                {Icon.start}<span>{t('Explore Bitcoin questions')}</span>
              </a>
            </div>
            <div className="top-bar-menu-section">
              <button type="button" className="top-bar-item" aria-pressed={!muted} {...hint('menu.sound', muted)} onClick={() => onMuted?.(!muted)}>
                {muted ? Icon.soundOff : Icon.soundOn}<span>{t('Sound')}</span>
                <span className="top-bar-item-state">{muted ? t('off') : t('on')}</span>
              </button>
              <button type="button" className="top-bar-item" {...hint('menu.theme', nextTheme)} onClick={() => onTheme?.(nextTheme)}>
                {nextTheme === 'light' ? Icon.sun : Icon.moon}
                <span>{nextTheme === 'light' ? t('Light theme') : t('Dark theme')}</span>
              </button>
              <div className="top-bar-usage"><AnalyticsControl theme={theme} /></div>
            </div>
            <div className="top-bar-menu-section top-bar-session">
              <div>
                <p className="top-bar-menu-coin">{coinLabel}</p>
                {Object.hasOwn(SAVE_NOTES, saveState) && <p className="top-bar-menu-saved">{SAVE_NOTES[saveState]()}</p>}
              </div>
              <button type="button" className="top-bar-item" {...hint('menu.reset')} onClick={() => { close(); onReset?.(); }}>
                {Icon.reset}<span>{t('Restart chain')}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
