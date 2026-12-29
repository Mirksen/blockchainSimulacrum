import { t } from '../i18n.js';
import { hint } from '../lib/hints';
import { late } from './workbench/lateMotion';
import './RoundButton.css';

export function ThemeButton({ theme, onTheme }) {
  const light = theme === 'light';
  const next = light ? 'dark' : 'light';
  const change = () => onTheme(next);
  return (
    <button type="button" className="round-button theme-button"
      onClick={({ currentTarget }) => { if (!late(currentTarget, moves => moves.spreadTheme(currentTarget, change))) change(); }}
      aria-label={light ? t('Switch to dark') : t('Switch to light')} {...hint('menu.theme', next)}>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        {/* Stroke only the rim: a stroked diameter would spill into the other half. */}
        <path d="M9 2a7 7 0 0 1 0 14Z" transform={light ? 'rotate(180 9 9)' : undefined} fill="currentColor" stroke="none" />
        <circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    </button>
  );
}
