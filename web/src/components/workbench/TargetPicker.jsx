import { useId, useLayoutEffect, useRef, useState } from 'react';
import { bitsOfZeros, targetOf } from '../../../../shared/bitcoin-block.mjs';
import { locale, t } from '../../i18n.js';
import { MAX_DIFFICULTY } from '../../lib/difficulty';
import { MIN_CHALLENGE, workOf } from '../../lib/miningTarget';
import './TargetPicker.css';

const counts = Array.from({ length: MAX_DIFFICULTY - MIN_CHALLENGE + 1 }, (_, i) => MIN_CHALLENGE + i);

export function TargetPicker({ nextBlock, locked, onDifficulty, onResume }) {
  const { bits, difficulty, challenge } = nextBlock;
  const id = useId();
  const root = useRef(null);
  const trigger = useRef(null);
  const panel = useRef(null);
  const press = useRef(null);
  const [view, setView] = useState(null);
  const [preview, setPreview] = useState(null);
  const editing = view === 'pick' && !locked;
  const zeros = '0'.repeat(difficulty);
  const target = targetOf(bits).toString(16).padStart(64, '0');
  // An adjusted target is finer than whole zeros: show its first digits, so a change is visible.
  const digits = bits === bitsOfZeros(difficulty) ? '' : target.slice(difficulty, 8);
  const number = n => Math.round(n).toLocaleString(locale());

  function close() {
    press.current = null;
    setView(null);
    setPreview(null);
  }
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
    const observer = new ResizeObserver(place);
    observer.observe(el);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [view, editing]);

  function choose(n) {
    trigger.current.focus({ preventScroll: true });
    close();
    if (!locked) {
      if (n) onDifficulty(n, { source: 'challenge' });
      else onResume();
    }
  }
  function hit(event) {
    const el = document.elementFromPoint(event.clientX, event.clientY);
    return root.current.contains(el) ? el : null;
  }
  function start(event) {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = { id: event.pointerId, wasOpen: view === 'pick' };
    setView('pick');
  }
  function release(event) {
    if (press.current?.id !== event.pointerId) return;
    const el = hit(event);
    const keep = !press.current.wasOpen && trigger.current.contains(el);
    press.current = null;
    if (el?.dataset.zeros) choose(Number(el.dataset.zeros));
    else if (!keep) close();
    else setPreview(null);
  }
  const explain = () => setView(current => current || 'info');
  return <div className="pan-target" ref={root}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget) && !press.current) close(); }}>
    <button type="button" className="pan-target-trigger" ref={trigger} aria-expanded={view === 'pick'} aria-describedby={view ? id : undefined}
      onMouseEnter={explain} onFocus={explain} onMouseLeave={() => { if (view === 'info' && document.activeElement !== trigger.current) close(); }}
      onPointerDown={start} onPointerUp={release}
      onPointerMove={event => { if (press.current?.id === event.pointerId) setPreview(Number(hit(event)?.dataset.zeros) || null); }}
      onPointerCancel={close} onLostPointerCapture={event => { if (press.current?.id === event.pointerId) close(); }}
      onContextMenu={event => event.preventDefault()} onClick={event => { if (event.detail === 0) view === 'pick' ? close() : setView('pick'); }}>
      {t('Target')} <b>{zeros}</b>{digits}
    </button>
    {view && <div popover="manual" ref={panel} className="target-inspector" role={editing ? 'group' : 'tooltip'} aria-label={t('Target')}>
      <div id={id}>
        <strong>{t('Valid when hash ≤ target')}</strong>
        <code><b>{zeros}</b>{target.slice(difficulty)}</code>
        <p>{t('Compare from left to right. At the first different digit the hash must be smaller. An exact tie also counts.')}</p>
        <p>{t('Average attempts per block: {count}', { count: number(workOf(bits)) })}</p>
      </div>
      {editing ? <>
        <strong>{t('Challenge · fixed leading zeros')}</strong>
        <div className="pan-target-options">
          {counts.map(n => <button key={n} type="button" data-zeros={n} aria-pressed={challenge && n === difficulty}
            className={preview === n ? 'is-preview' : undefined}
            onFocus={() => setPreview(n)} onPointerEnter={() => setPreview(n)} onPointerLeave={() => setPreview(null)}
            onMouseDown={event => event.preventDefault()} onClick={() => choose(n)}>{n}</button>)}
        </div>
        {/* Keeps its room while empty (TargetPicker.css). */}
        <small>{preview && t('About {count} attempts on average.', { count: number(16 ** preview) })}</small>
        <small>{t('Each extra zero takes about 16× the work: 6 often takes minutes, 8 hours, 10 months.')} {t('No automatic adjustment.')}</small>
        {challenge && <button className="target-resume" type="button" onClick={() => choose(null)}>{t('Resume automatic adjustment')}</button>}
      </> : <small>{locked ? t('Pause mining to change the target.') : t('Click to choose a challenge.')}</small>}
    </div>}
  </div>;
}
