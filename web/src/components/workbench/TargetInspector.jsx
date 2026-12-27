import { useId, useLayoutEffect, useRef, useState } from 'react';
import { bitsOfZeros, targetOf } from '../../../../shared/bitcoin-block.mjs';
import { locale, t } from '../../i18n.js';
import { hint } from '../../lib/hints';
import { useHelpMode } from '../../lib/hints/helpMode';
import { workOf } from '../../lib/miningTarget';
import { onResize } from '../../lib/onResize';
import './TargetInspector.css';

// The Target pill explains the value; it is set in Settings (SettingsDialog.jsx).
export function TargetInspector({ nextBlock }) {
  const { bits, difficulty } = nextBlock;
  const id = useId();
  const explaining = useHelpMode();
  const root = useRef(null);
  const trigger = useRef(null);
  const panel = useRef(null);
  // 'hint' follows pointer and focus; a click or tap keeps it 'open' until Escape or a press outside.
  const [view, setView] = useState(null);
  const zeros = '0'.repeat(difficulty);
  const target = targetOf(bits).toString(16).padStart(64, '0');
  // An adjusted target is finer than whole zeros: show its first digits, so a change is visible.
  const digits = bits === bitsOfZeros(difficulty) ? '' : target.slice(difficulty, 8);
  const number = n => Math.round(n).toLocaleString(locale());

  const close = () => setView(null);
  // Top layer: the inspector must fit on either side of the button, outside the race card.
  useLayoutEffect(() => {
    if (!view) return;
    const el = panel.current;
    el.showPopover?.();
    function place() {
      const a = trigger.current.getBoundingClientRect();
      const h = el.offsetHeight;
      const top = a.bottom + h + 16 <= innerHeight ? a.bottom + 8 : a.top - h - 8;
      el.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, top))}px`;
      // Right edges meet, but never past the left edge of the card's content.
      const card = root.current.closest('.next-block').getBoundingClientRect();
      const left = Math.max(card.left + 20, a.right - el.offsetWidth);
      el.style.left = `${Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, left))}px`;
    }
    function outside(event) { if (!root.current.contains(event.target)) close(); }
    function escape(event) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        trigger.current.focus({ preventScroll: true });
        close();
      }
    }
    place();
    const stopSizes = onResize([el], place);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      stopSizes();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [view]);

  const explain = () => setView(current => current || 'hint');
  return <div className="pan-target" ref={root}
    onMouseLeave={() => { if (view === 'hint' && document.activeElement !== trigger.current) close(); }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}>
    <button type="button" className="pan-target-trigger" ref={trigger} {...explaining && hint('next.target')} aria-describedby={view ? id : undefined}
      onMouseEnter={explain} onFocus={explain} onClick={() => setView('open')}>
      {t('Target')} <span><b>{zeros}</b>{digits}</span>
    </button>
    {view && <div popover="manual" ref={panel} className="target-inspector" role="tooltip" id={id}><div>
      <strong>{t('Valid when hash ≤ target')}</strong>
      <code><b>{zeros}</b>{target.slice(difficulty)}</code>
      <p>{t('Compare from left to right. At the first different digit the hash must be smaller. An exact tie also counts.')}</p>
      <p>{t('Average attempts per block: {count}', { count: number(workOf(bits)) })}</p>
    </div></div>}
  </div>;
}
