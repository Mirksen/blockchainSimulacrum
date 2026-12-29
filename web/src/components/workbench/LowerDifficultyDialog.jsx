import { useId, useLayoutEffect, useRef } from 'react';
import { t } from '../../i18n.js';
import { late } from './lateMotion';
import { enterDialog } from './motion';
import './SettingsDialog.css';
import './LowerDifficultyDialog.css';

// Confirmation before a manual lowering of the difficulty (ADR 0004): it starts a new
// chain, so a chain of easier blocks never outgrows one that took more work. Native
// <dialog> as in SettingsDialog.jsx; it may open on top of Settings. Escape, a click
// outside and "Keep chain" all cancel; the safe choice has the focus.
export function LowerDifficultyDialog({ from, to, blockCount, onConfirm, onCancel }) {
  const ref = useRef(null);
  const keep = useRef(null);
  const titleId = useId();
  const textId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    keep.current.focus(); // after showModal: React's autoFocus would run before the dialog opens
    enterDialog(dialog, { transform: 'translateY(-15px) scale(.978)', opacity: 0 }, 240, .76, 160);
    return () => {
      late(dialog, moves => moves.leaveDialog(dialog));
      dialog.close();
    };
  }, []);
  const blocks = blockCount === 1
    ? t('1 mined block')
    : t('{blockCount} mined blocks', { blockCount });
  return (
    // eslint-disable-next-line jsx-a11y-x/click-events-have-key-events, jsx-a11y-x/no-noninteractive-element-interactions -- a click beside the dialog closes it, as Escape does (onCancel)
    <dialog ref={ref} className="settings-dialog lower-difficulty" aria-labelledby={titleId} aria-describedby={textId}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); onCancel?.(); }}
      onClick={event => { if (event.target === event.currentTarget) onCancel?.(); }}>
      <div className="settings-dialog-panel">
        <div className="settings-dialog-head">
          <h2 id={titleId}>{t('Lowering the difficulty starts a new chain')}</h2>
        </div>
        <div id={textId} className="lower-difficulty-text">
          <p>{t('Going from {from} to {to} leading zeros removes the {blocks}, their transactions and any wallets or miners you added. The simulator starts again from the genesis block at difficulty {to}; your other settings stay.', { from, to, blocks })}</p>
          <p>{t('Why: this is a rule of the simulator. Easier blocks take less work, so you could build a long chain with little work. In Bitcoin the chain with the most work counts, not the longest one.')}</p>
        </div>
        <div className="settings-dialog-foot lower-difficulty-foot">
          <button type="button" className="settings-dialog-done" ref={keep} onClick={() => onCancel?.()}>{t('Keep chain')}</button>
          <button type="button" className="lower-difficulty-confirm" onClick={() => onConfirm?.()}>{t('Start new chain at {to}', { to })}</button>
        </div>
      </div>
    </dialog>
  );
}
