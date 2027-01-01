import { useId, useLayoutEffect, useRef, useState } from 'react';
import { LanguageSwitch } from '../LanguageSwitch';
import { locale, t } from '../../i18n.js';
import { CloseButton } from '../CloseButton';
import { late } from './lateMotion';
import { enterDialog } from './motion';
import { localDecimal, typedDecimal } from './blockView';
import './SettingsDialog.css';
import { hint, term } from '../../lib/hints/settings';
import { MIN_TARGET_SECONDS, MAX_TARGET_SECONDS, MIN_HALVING_INTERVAL, MAX_HALVING_INTERVAL } from '../../lib/blockchain';
import { MIN_DIFFICULTY, MAX_DIFFICULTY } from '../../lib/difficulty';
import { MIN_CHALLENGE } from '../../lib/miningTarget';
import { MAX_COIN_NAME } from '../../lib/coinName';
import { setMiningShortcut, useMiningShortcut } from '../../lib/miningShortcut';

// "Settings" dialog of the overflow menu (web/DESIGN.md, "Existing features in the
// workbench"): the experiment settings with the labels and help text of the former
// "Experiment settings" panel in App.jsx. Presentational: values come in, changes go
// out through the callbacks; the simulation hook validates and records them.
// Native <dialog> as in Modal.jsx: focus containment, Escape and focus return.

function BlockTime({ seconds, change, busy, challenge, lockedBy }) {
  const [draft, setDraft] = useState(null);
  const label = t('Target block time');
  const errorId = useId();
  const shown = busy || challenge ? seconds : draft ?? seconds;
  const value = Number(shown);
  const valid = /^[\d.]+$/.test(String(shown).trim()) && value >= MIN_TARGET_SECONDS && value <= MAX_TARGET_SECONDS;
  function commit(next) {
    setDraft(null);
    if (!busy && !challenge && next !== seconds) change?.(next);
  }
  return <div className="settings-dialog-field">
    <label htmlFor="block-seconds" className="settings-dialog-label" {...term('settings.block-time')}>{label}</label>
    <span className="settings-dialog-control">
      {/* No number field of the browser: Safari leaves out a comma it does not expect, and 7,5 became 75. */}
      <input id="block-seconds" type="text" inputMode="decimal" autoComplete="off" value={localDecimal(String(shown))}
        disabled={busy || challenge} aria-describedby={valid ? lockedBy : errorId} aria-invalid={!valid} {...hint('settings.block-time')}
        onChange={event => setDraft(typedDecimal(event.target.value))} onBlur={() => { if (valid) commit(value); }}
        onKeyDown={event => {
          if (event.key === 'Enter' && valid) event.currentTarget.blur();
          if (event.key === 'Escape' && draft !== null) { event.preventDefault(); setDraft(null); }
        }} />
      <span className="settings-dialog-unit">{t('seconds')}</span>
    </span>
    <div className="block-time-presets">
      {[[2, t('2 s')], [10, t('10 s')], [60, t('1 min')], [600, t('10 min')]].map(([n, text]) =>
        <button key={n} type="button" disabled={busy || challenge} aria-pressed={value === n}
          {...(n === 600 && hint('settings.bitcoin-time'))} onMouseDown={event => event.preventDefault()} onClick={() => commit(n)}>{text}</button>)}
    </div>
    {!valid && <span id={errorId} className="settings-dialog-help" role="alert">{t('Enter 1–600 seconds.')}</span>}
  </div>;
}

function HalvingInterval({ interval, busy, lockedBy, change }) {
  const [draft, setDraft] = useState(null);
  const help = useId();
  const value = Number(draft ?? interval);
  // A restored chain can have a factory interval outside the editable range.
  const valid = draft === null || (Number.isInteger(value) && value >= MIN_HALVING_INTERVAL && value <= MAX_HALVING_INTERVAL);
  return <label className="settings-dialog-field">
    <span className="settings-dialog-label" {...term('settings.halving')}>{t('Halving interval')}</span>
    <span className="settings-dialog-control">
      <input aria-label={t('Halving interval')} type="number" inputMode="numeric" min={MIN_HALVING_INTERVAL} max={MAX_HALVING_INTERVAL}
        disabled={busy} value={draft ?? interval} aria-invalid={!valid} aria-describedby={lockedBy ? `${help} ${lockedBy}` : help}
        onChange={event => setDraft(event.target.value)} onBlur={() => {
          if (busy || !valid) return;
          if (value !== interval) change?.(value);
          setDraft(null);
        }} onKeyDown={event => {
          if (event.key === 'Enter' && valid) event.currentTarget.blur();
          if (event.key === 'Escape' && draft !== null) { event.preventDefault(); setDraft(null); }
        }} />
      <span className="settings-dialog-unit">{t('blocks')}</span>
    </span>
    <span id={help} className="settings-dialog-help" role={valid ? undefined : 'alert'}>{valid
      ? t('{min}–{max} blocks. Only future rewards change.', { min: MIN_HALVING_INTERVAL, max: MAX_HALVING_INTERVAL })
      : t('Enter a whole number from {min} to {max}.', { min: MIN_HALVING_INTERVAL, max: MAX_HALVING_INTERVAL })}</span>
  </label>;
}

const challenges = Array.from({ length: MAX_DIFFICULTY - MIN_CHALLENGE + 1 }, (_, i) => MIN_CHALLENGE + i);

// Reserve room for the preview so the keys stay still on hover and focus.
function Challenge({ zeros, busy, chainValid, lockedBy, onDifficulty, onResume }) {
  const [pointed, setPointed] = useState(null);
  const [focused, setFocused] = useState(null);
  const labelId = useId();
  const valueId = useId();
  const helpId = useId();
  const shown = pointed ?? focused ?? zeros;
  const key = (n, text, choose) => <button key={n} type="button" disabled={busy || !chainValid} aria-pressed={n === zeros} aria-describedby={valueId}
    onPointerEnter={() => setPointed(n)} onPointerLeave={() => setPointed(null)} onFocus={() => setFocused(n)} onBlur={() => setFocused(null)}
    onMouseDown={event => event.preventDefault()} onClick={choose}>{text}</button>;
  return <div className="settings-dialog-field" role="group" aria-labelledby={labelId} aria-describedby={lockedBy ? `${helpId} ${lockedBy}` : helpId}>
    <span className="settings-dialog-label" id={labelId} {...term('settings.challenge')}>{t('Leading zeros')}</span>
    <span className="settings-dialog-value" id={valueId}>{!chainValid ? t('Paused while the chain is invalid') : shown
      ? <>{shown !== zeros && <>{t('Preview {n}', { n: shown })} · </>}
        {/* eslint-disable-next-line pow/plural-by-count -- one zero already takes 16 attempts */}
        {t('About {count} attempts on average.', { count: (16 ** shown).toLocaleString(locale()) })}</>
      : t('Auto follows the target time. A number fixes the goal.')}</span>
    <div className="block-time-presets is-challenge">
      {key(0, t('Auto'), () => { if (zeros) onResume?.(); })}
      {challenges.map(n => key(n, n, () => onDifficulty?.(n, { source: 'challenge' })))}
    </div>
    <span className="settings-dialog-help" id={helpId}>
      {t('Each extra zero takes about 16× the work: 6 often takes minutes, 8 hours, 10 months.')}</span>
  </div>;
}

function Dialog({ onClose, coinName, onCoinName, difficulty, onDifficulty, halvingInterval, onHalvingInterval,
  targetBlockTime, onTargetBlockTime, busy, stepByStep, challenge, chainValid = true, onResume }) {
  const ref = useRef(null);
  const shortcut = useMiningShortcut();
  const titleId = useId();
  const helpId = useId();
  const busyId = useId();
  const difficultyId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    enterDialog(dialog, { transform: 'translateY(-15px) scale(.978)', opacity: 0 }, 240, .76, 160);
    return () => {
      late(dialog, moves => moves.leaveDialog(dialog));
      // Close before React detaches the dialog so the browser restores opener focus.
      dialog.close();
    };
  }, []);
  const lockedBy = busy ? busyId : undefined;
  const coinLabel = t('Coin name');
  const coinError = useId();
  const [blankName, setBlankName] = useState(null);
  function done() {
    const invalid = ref.current.querySelector('input:enabled[aria-invalid="true"]');
    if (invalid) invalid.focus();
    else onClose?.();
  }
  const difficultyLabel = t('Mining difficulty');
  return (
    // eslint-disable-next-line jsx-a11y-x/click-events-have-key-events, jsx-a11y-x/no-noninteractive-element-interactions -- a click beside the dialog closes it, as Escape does (onCancel)
    <dialog ref={ref} className="settings-dialog" aria-labelledby={titleId} aria-describedby={helpId}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose?.(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose?.(); }}>
      <div className="settings-dialog-panel">
        <div className="settings-dialog-head">
          <h2 id={titleId}>{t('Settings')}</h2>
          <CloseButton className="settings-dialog-close" aria-label={t('Close settings')} onClick={() => onClose?.()} />
        </div>
        <p className="settings-dialog-intro" id={helpId}>{t('Changes apply as you make them.')} <LanguageSwitch /></p>

        <div className="settings-dialog-fields">
          <label className="settings-dialog-field">
            <span className="settings-dialog-label" {...term('settings.coin')}>{coinLabel}</span>
            <span className="settings-dialog-control">
              <input aria-label={coinLabel} value={blankName ?? coinName} maxLength={MAX_COIN_NAME}
                aria-invalid={blankName !== null} aria-describedby={blankName !== null ? coinError : undefined}
                onChange={event => {
                  const name = event.target.value;
                  if (!name.trim()) return setBlankName(name);
                  setBlankName(null);
                  onCoinName?.(name);
                }} onKeyDown={event => {
                  if (event.key === 'Escape' && blankName !== null) { event.preventDefault(); setBlankName(null); }
                }} />
            </span>
            {blankName !== null && <span id={coinError} className="settings-dialog-help" role="alert">{t('Enter a coin name.')}</span>}
          </label>
          <BlockTime seconds={targetBlockTime} change={onTargetBlockTime} busy={busy} lockedBy={lockedBy} challenge={challenge} />
          {(!stepByStep || challenge) && <Challenge zeros={challenge ? difficulty : 0} busy={busy} chainValid={chainValid} lockedBy={lockedBy} onDifficulty={onDifficulty} onResume={onResume} />}
          {stepByStep && !challenge && <label className="settings-dialog-field">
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
          </label>}
          <HalvingInterval interval={halvingInterval} busy={busy} lockedBy={lockedBy} change={onHalvingInterval} />
        </div>

        <label className="settings-dialog-shortcut" {...term('settings.shortcut')}>
          <input type="checkbox" checked={shortcut} onChange={event => setMiningShortcut(event.target.checked)} />
          {t('Enable M to mine or re-mine a block')}
        </label>
        {busy && <p className="settings-dialog-busy" id={busyId} role="status">{t('Mining is running. You can change difficulty, halving interval and target block time when it stops.')}</p>}

        <div className="settings-dialog-foot">
          <button type="button" className="settings-dialog-done" onClick={done}>{t('Done')}</button>
        </div>
      </div>
    </dialog>
  );
}

/** @param {{ open?: boolean } & Parameters<typeof Dialog>[0]} props */
export function SettingsDialog({ open = false, ...props }) {
  return open ? <Dialog {...props} /> : null;
}
