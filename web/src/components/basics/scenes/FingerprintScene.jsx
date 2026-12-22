import { useId, useState } from 'react';
import { t } from '../../../i18n.js';
import { CoachMark } from '../../workbench/CoachMark';
import SealDisc from '../../SealDisc';
import { HashGrid } from '../HashGrid';
import { hint, term } from '../../../lib/hints/basics';
import { textHash } from '../../../lib/textHash';

// Scene 2, mission "see-a-fingerprint": type, watch the fingerprint, type the first text again.
// Keep typing live. Evidence starts only when the learner pins a complete example.

export function FingerprintScene({ coach, onEvent, done, guided = Boolean(onEvent) }) {
  const inputId = useId();
  const [text, setText] = useState('');
  const [example, setExample] = useState(null);
  // A free-play example is still editable when guidance starts. Ask the learner
  // to pin it explicitly before using it as mission evidence.
  const first = guided && !example?.guided ? null : example;
  const [changed, setChanged] = useState(false);
  const hash = text ? textHash(text) : null;
  const again = Boolean(first && changed && hash === first.hash);

  function edit(next) {
    setText(next);
    if (!first || !next) return;
    const nextHash = textHash(next);
    if (nextHash !== first.hash) setChanged(true);
    onEvent?.({ type: 'fingerprint_made', hash: nextHash });
  }

  return (
    <div className="basics-scene-body basics-fingerprint-scene">
      <div className="basics-field">
        <label htmlFor={inputId}>{t('Your text')}</label>
        <CoachMark target="basics.text" coach={coach}>
          <textarea id={inputId} rows={3} maxLength={1000} value={text} placeholder={t('Type anything')}
            {...hint('basics.text')} onChange={event => edit(event.target.value)} />
        </CoachMark>
        {!first && <span className="hint-wrap basics-pin" {...hint('basics.pin')}>
          <button type="button" className={done ? 'btn btn-default' : 'btn btn-emphasized'} disabled={!text} onClick={() => {
            setChanged(false);
            setExample({ text, hash, guided });
            onEvent?.({ type: 'fingerprint_made', hash, baseline: true });
            document.getElementById(inputId)?.focus();
          }}>{t('Use this text')}</button>
        </span>}
        {first && <figure className="basics-first">
          <SealDisc hash={first.hash} />
          <figcaption><span {...term('basics.first')}>{t('Your first fingerprint')}</span>
            <q className="basics-first-text">{first.text}</q></figcaption>
        </figure>}
      </div>
      <div className="basics-output">
        {hash ? <div className="basics-print-row">
          <figure className="basics-drawing"><SealDisc hash={hash} className="basics-fingerprint-main" />
            <figcaption><span {...term('basics.drawing')}>{t('Drawn fingerprint')}</span></figcaption></figure>
          <HashGrid hash={hash} />
        </div> : <p className="basics-empty">{t('Type something to see its fingerprint.')}</p>}
        <p className="basics-quiet">{t('Always 64 characters, for one letter or a whole book.')}</p>
      </div>
      <p className={`basics-status${again ? ' is-positive' : ''}`} role="status">
        {again ? t('Same text, same fingerprint.')
          : first && changed ? t('A different text, a different fingerprint. Now type your first text again.')
          : first ? t('Now change the text and watch the fingerprint.')
          : ''}
      </p>
    </div>
  );
}
