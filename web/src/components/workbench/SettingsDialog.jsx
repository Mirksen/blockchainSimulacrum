import { useId, useLayoutEffect, useRef } from 'react';
import { LanguageSwitch } from '../LanguageSwitch';
import { t } from '../../i18n.js';
import './SettingsDialog.css';
import { term } from '../../lib/hints';
import { MIN_DIFFICULTY, MAX_DIFFICULTY } from '../../lib/difficulty';
import { setMiningShortcut, useMiningShortcut } from '../../lib/miningShortcut';

// "Settings" dialog of the overflow menu (web/DESIGN.md, "Existing features in the
// workbench"): the experiment settings with the labels and help text of the former
// "Experiment settings" panel in App.jsx. Presentational: values come in, changes go
// out through the callbacks; the simulation hook validates and records them.
// Native <dialog> as in Modal.jsx: focus containment, Escape and focus return.

const clampBlockTime = raw => Math.min(60, Math.max(1, Number(raw) || 10));

function Dialog({ onClose, coinName, onCoinName, difficulty, onDifficulty, halvingInterval, onHalvingInterval,
  targetBlockTime, onTargetBlockTime, busy }) {
  const ref = useRef(null);
  const shortcut = useMiningShortcut();
  const titleId = useId();
  const helpId = useId();
  const busyId = useId();
  const difficultyId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    // Close before React detaches the dialog so the browser restores opener focus.
    return () => dialog.close();
  }, []);
  const lockedBy = busy ? busyId : undefined;
  const coinLabel = t('Coin name');
  const difficultyLabel = t('Mining difficulty');
  const halvingLabel = t('Halving interval');
  const timeLabel = t('Target block time');
  return (
    <dialog ref={ref} className="settings-dialog" aria-labelledby={titleId} aria-describedby={helpId}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose?.(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose?.(); }}>
      <div className="settings-dialog-panel">
        <div className="settings-dialog-head">
          <h2 id={titleId}>{t('Settings')}</h2>
          <button type="button" className="settings-dialog-close" aria-label={t('Close settings')} onClick={() => onClose?.()}>
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 3.5l7 7M10.5 3.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </div>
        <p className="settings-dialog-intro" id={helpId}>{t('Changes apply as you make them.')} <LanguageSwitch /></p>

        <div className="settings-dialog-fields">
          <label className="settings-dialog-field">
            <span className="settings-dialog-label" {...term('settings.coin')}>{coinLabel}</span>
            <span className="settings-dialog-control">
              <input aria-label={coinLabel} value={coinName} maxLength={16} onChange={event => onCoinName?.(event.target.value)} />
              <span className="settings-dialog-unit">{t('· virtual')}</span>
            </span>
          </label>
          <label className="settings-dialog-field">
            <span className="settings-dialog-label" {...term('settings.difficulty')}>{difficultyLabel}</span>
            <span className="settings-dialog-target">
              <b aria-hidden="true">{'0'.repeat(difficulty)}</b>
              {difficulty === 1 ? t('1 leading zero') : t('{difficulty} leading zeros', { difficulty })}
            </span>
            <input aria-label={difficultyLabel} type="range" min={MIN_DIFFICULTY} max={MAX_DIFFICULTY} step="1" value={difficulty} disabled={busy}
              aria-describedby={busy ? `${difficultyId} ${busyId}` : difficultyId} onChange={event => onDifficulty?.(Number(event.target.value))} />
            <span className="settings-dialog-help" id={difficultyId}>
              {t('Each extra zero takes about 16× as many attempts on average. Select Pause to stop mining. Lowering the difficulty by hand starts a new chain.')}
            </span>
          </label>
          <label className="settings-dialog-field">
            <span className="settings-dialog-label" {...term('settings.halving')}>{halvingLabel}</span>
            <span className="settings-dialog-control">
              <input aria-label={halvingLabel} type="number" min="2" max="100" value={halvingInterval} disabled={busy}
                aria-describedby={lockedBy} onChange={event => onHalvingInterval?.(Number(event.target.value))} />
              <span className="settings-dialog-unit">{t('blocks')}</span>
            </span>
            <span className="settings-dialog-help">{t('Halving reduces future rewards only.')}</span>
          </label>
          <label className="settings-dialog-field">
            <span className="settings-dialog-label" {...term('settings.block-time')}>{timeLabel}</span>
            <span className="settings-dialog-control">
              <input aria-label={timeLabel} type="number" min="1" max="60" value={targetBlockTime} disabled={busy}
                aria-describedby={lockedBy} onChange={event => {
                  const value = clampBlockTime(event.target.value);
                  if (value !== targetBlockTime) onTargetBlockTime?.(value);
                }} />
              <span className="settings-dialog-unit">{t('seconds')}</span>
            </span>
            <span className="settings-dialog-help">{t('Difficulty adapts every 10 mined blocks to aim for this pace.')}</span>
          </label>
        </div>

        <label className="settings-dialog-shortcut" {...term('settings.shortcut')}>
          <input type="checkbox" checked={shortcut} onChange={event => setMiningShortcut(event.target.checked)} />
          {t('Enable M to mine or re-mine a block')}
        </label>
        <p className="settings-dialog-intro">{t('Turn this off if single-letter shortcuts interfere with speech input or assistive technology.')}</p>
        {busy && <p className="settings-dialog-busy" id={busyId} role="status">{t('Mining is running. You can change difficulty, halving interval and target block time when it stops.')}</p>}

        <div className="settings-dialog-foot">
          <button type="button" className="settings-dialog-done" onClick={() => onClose?.()}>{t('Done')}</button>
        </div>
      </div>
    </dialog>
  );
}

export function SettingsDialog({ open = false, ...props }) {
  return open ? <Dialog {...props} /> : null;
}
