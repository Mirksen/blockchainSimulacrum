import { useId, useState } from 'react';
import { MAX_MINERS } from '../../lib/blockchain';
import { prepareCreation } from './creationMotion';
import { t } from '../../i18n.js';
import './cardKit.css';
import './CreateNameForm.css';

// The inline form behind "Create wallet" and "Create miner": one name, checked here
// against the shared rule, then by `onCreate(name)` -> { ok, error }.
// noun: 'wallet' | 'miner'; label: the field's name, visible while typing too; hint: the quiet line under the field.
// example: a free name to start with, left out once one of `people` has it.
// draft, onDraft({ draft }): the text so far, held by the card. locked: a run is on, so the draft waits.

const NAME_RULE = /^[A-Za-z0-9]{2,16}$/;

// Keep validation codes and the session's original error until render, even across a language switch.
function nameError(error, noun) {
  const miner = noun === 'miner';
  if (error === 'missing') return miner
    ? t('Enter a name for the miner.')
    : t('Enter a name for the wallet.');
  if (error === 'invalid' || error === `Use 2–16 letters or digits for the ${noun} name.`) return miner
    ? t('Use 2–16 letters or digits for the miner name.')
    : t('Use 2–16 letters or digits for the wallet name.');
  if (error === 'failed') return miner
    ? t('The miner could not be created. Try again.')
    : t('The wallet could not be created. Try again.');
  if (error === 'Wait until the current block is found.') return t('Wait until the current block is found.');
  const taken = error.match(/^A wallet named (.+) already exists\.$/);
  if (taken) return t('A participant named {name} already exists.', { name: taken[1] });
  if (/^At most \d+ miners race in this simulation\.$/.test(error)) return t('At most {max} miners race in this simulation.', { max: MAX_MINERS });
  return error;
}

export function CreateNameForm({ noun, label, example, people, hint, draft: name, onDraft, locked = false, onCreate, onClose }) {
  const id = useId();
  const [error, setError] = useState('');
  // Only a created name and a deliberate Cancel drop the text.
  const leave = play => { onDraft({ draft: '' }); onClose(play); };
  const submit = event => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return setError('missing');
    if (!NAME_RULE.test(trimmed)) return setError('invalid');
    const result = onCreate?.(trimmed);
    if (result?.ok) leave(prepareCreation(event.currentTarget, trimmed, noun));
    else setError(result?.error || 'failed');
  };
  return (
    <form className="create-name-form" onSubmit={submit}
      onKeyDown={event => { if (event.key === 'Escape') leave(); }} aria-label={noun === 'miner' ? t('Create miner') : t('Create wallet')} noValidate>
      <label className="card-kit-field" htmlFor={`${id}-name`}>{label}</label>
      <div className="create-name-form-line">
        <input id={`${id}-name`} className="card-kit-input" placeholder={people.some(p => p.name.toLowerCase() === example.toLowerCase()) ? undefined : t('e.g. {name}', { name: example })} autoComplete="off"
          // The form opens because the visitor pressed its button.
          autoFocus={!locked} disabled={locked} value={name} maxLength={32}
          aria-invalid={error ? 'true' : 'false'} aria-describedby={`${id}-${error ? 'error' : 'hint'}`}
          onChange={event => { onDraft({ draft: event.target.value }); setError(''); }} />
        <button type="submit" className="card-kit-btn" disabled={locked}>{t('Create')}</button>
        <button type="button" className="card-kit-btn is-ghost" onClick={() => leave()}>{t('Cancel')}</button>
      </div>
      {error
        ? <p className="card-kit-error" role="alert" id={`${id}-error`}>{nameError(error, noun)}</p>
        : <p className="card-kit-t3 create-name-form-hint" id={`${id}-hint`}>{locked ? t('Your entry stays here until you can add a miner again.') : hint}</p>}
    </form>
  );
}
