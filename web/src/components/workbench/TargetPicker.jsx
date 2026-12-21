import { useEffect, useRef, useState } from 'react';
import { t } from '../../i18n.js';
import { MIN_DIFFICULTY, MAX_DIFFICULTY } from '../../lib/difficulty';

const counts = Array.from({ length: MAX_DIFFICULTY - MIN_DIFFICULTY + 1 }, (_, i) => MIN_DIFFICULTY + i);

export function TargetPicker({ difficulty, locked, onDifficulty }) {
  const root = useRef(null);
  const trigger = useRef(null);
  const press = useRef(null);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState(null);

  function close() {
    press.current = null;
    setOpen(false);
    setPreview(null);
  }
  useEffect(() => {
    if (!open) return;
    function outside(event) {
      if (!root.current.contains(event.target)) close();
    }
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open]);

  function choose(count) {
    close();
    trigger.current.focus({ preventScroll: true });
    if (!locked && count !== difficulty) onDifficulty?.(count);
  }
  // Capture keeps the gesture on the pill; hit-test the actual keys underneath it.
  function hit(event) {
    const el = document.elementFromPoint(event.clientX, event.clientY);
    return root.current.contains(el) ? el : null;
  }
  function start(event) {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = { id: event.pointerId, wasOpen: open };
    setOpen(true);
  }
  function release(event) {
    if (press.current?.id !== event.pointerId) return;
    const el = hit(event);
    const keepOpen = !press.current.wasOpen && trigger.current.contains(el);
    press.current = null;
    if (el?.dataset.zeros) choose(Number(el.dataset.zeros));
    else if (!keepOpen) close();
    else setPreview(null);
  }

  return <div className="pan-target" ref={root}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget) && !press.current) close(); }}
    onKeyDown={event => {
      if (open && event.key === 'Escape') {
        event.stopPropagation();
        close();
        trigger.current.focus();
      }
    }}>
    <button type="button" className="pan-target-trigger" ref={trigger} disabled={locked} aria-expanded={open}
      onPointerDown={start} onPointerUp={release}
      onPointerMove={event => {
        if (press.current?.id === event.pointerId) setPreview(Number(hit(event)?.dataset.zeros) || null);
      }}
      onPointerCancel={close}
      onLostPointerCapture={event => { if (press.current?.id === event.pointerId) close(); }}
      onContextMenu={event => event.preventDefault()}
      onClick={event => { if (event.detail === 0) open ? close() : setOpen(true); }}>
      {t('Target')} <b>{'0'.repeat(difficulty)}</b>
    </button>
    {open && <div className="pan-target-options" role="group" aria-label={t('Leading zeros')}>
      <div>{t('Leading zeros')} <b>{'0'.repeat(preview ?? difficulty)}</b></div>
      {counts.map(count => <button key={count} type="button" data-zeros={count} aria-pressed={count === difficulty}
        className={preview === count ? 'is-preview' : undefined}
        onFocus={() => setPreview(count)} onPointerEnter={() => setPreview(count)} onPointerLeave={() => setPreview(null)}
        onMouseDown={event => event.preventDefault()} onClick={() => choose(count)}>{count}</button>)}
    </div>}
  </div>;
}
