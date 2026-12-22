import { useId, useState } from 'react';
import { t } from '../../../i18n.js';
import { CoachMark } from '../../workbench/CoachMark';
import { StagePill } from '../../Stage';
import { HashGrid } from '../HashGrid';
import { SealFigure } from '../SealFigure';
import { pointAt } from '../pointAt';
import { hint, term } from '../../../lib/hints/basics';
import { textHash } from '../../../lib/textHash';

// Scene 2, mission "see-a-fingerprint": type, watch the fingerprint, type the first text again.
// The scene opens with an example text, so the stage already shows a fingerprint.
// Keep typing live. Evidence starts only when the learner pins a complete example.

export function FingerprintScene({ head, coach, onEvent, done, guided = Boolean(onEvent) }) {
  const inputId = useId();
  const [text, setText] = useState(() => t('Hello'));
  const [example, setExample] = useState(null);
  // A free-play example is still editable when guidance starts. Ask the learner
  // to pin it explicitly before using it as mission evidence.
  const first = guided && !example?.guided ? null : example;
  const [changed, setChanged] = useState(false);
  const hash = text ? textHash(text) : null;
  const same = Boolean(first && hash === first.hash);
  const again = changed && same;

  function edit(next) {
    setText(next);
    if (!first || !next) return;
    const nextHash = textHash(next);
    if (nextHash !== first.hash) setChanged(true);
    onEvent?.({ type: 'fingerprint_made', hash: nextHash });
  }

  return <>
    <div className="stage">
      {head(first && hash && changed && <StagePill tone={same ? 'ok' : 'quiet'}>{same ? t('Same fingerprint') : t('Different fingerprint')}</StagePill>)}
      <div className="stage-body">
        <div className="basics-readout" data-pair={Boolean(first)}>
          {first && <>
            <SealFigure hash={first.hash} className="basics-first"><span {...term('basics.first')}>{t('Your first fingerprint')}</span>
              <q className="basics-first-text">{first.text}</q></SealFigure>
            <span className="basics-relation" data-same={same} aria-hidden="true">{same ? '=' : '≠'}</span>
          </>}
          <SealFigure hash={hash}><span {...term('basics.drawing')}>{t('Drawn fingerprint')}</span></SealFigure>
          <div className="basics-values">
            <HashGrid hash={hash} />
            <p className="basics-quiet">{t('Always 64 characters, for one letter or a whole book.')}</p>
          </div>
        </div>
      </div>
      <p className={`stage-say${again ? ' is-positive' : ''}`} role="status">
        {again ? t('Same text, same fingerprint.')
          : first && changed ? t('A different text, a different fingerprint. Now type your first text again.')
          : first ? t('Now change the text and watch the fingerprint.')
          : ''}
      </p>
    </div>
    <div className="stage-cards">
      <section className="stage-card basics-entry">
        <label className="stage-label" htmlFor={inputId}>{t('Your text')}</label>
        <CoachMark target="basics.text" coach={coach ?? pointAt('basics.text', !done && first)}>
          <textarea id={inputId} className="stage-input" rows={1} maxLength={1000} value={text} placeholder={t('Type anything')}
            {...hint('basics.text')} onChange={event => edit(event.target.value)} />
        </CoachMark>
        {!first && <span className="hint-wrap" {...hint('basics.pin')}>
          <button type="button" className={done ? 'btn btn-default' : 'btn btn-emphasized'} disabled={!text} onClick={() => {
            setChanged(false);
            setExample({ text, hash, guided });
            onEvent?.({ type: 'fingerprint_made', hash, baseline: true });
            document.getElementById(inputId)?.focus();
          }}>{t('Use this text')}</button>
        </span>}
      </section>
    </div>
  </>;
}
