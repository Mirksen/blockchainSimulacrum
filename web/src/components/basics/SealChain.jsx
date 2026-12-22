import { t } from '../../i18n.js';
import { shortHash as short } from '../../lib/shortHash';
import { StageBlock } from '../Stage';

// How a page's check (lib/sealedPages.js) reads on the stage.
export const CONDITION = { fits: 'intact', broken: 'broken', 'built-on-broken': 'dependent' };

// The three pages as linked blocks. A page whose text changed lifts its stored seal;
// an outdated copy of the previous seal cuts the link instead.
export function SealChain({ replay, checks }) {
  const { shown, repair } = replay;
  return <section className="seal-chain" aria-label={t('Page seals')}>
    <ol className="stage-trace">
      {shown.map((page, i) => {
        const state = checks[i].status;
        const oldLink = i > 0 && page.previous !== shown[i - 1].seal;
        const caption = oldLink ? t('Old link') : state === 'broken' ? t('Seal no longer fits')
          : state === 'built-on-broken' ? t('Earlier page broken')
            : repair?.hashes[i] ? t('Re-sealed') : t('Seal fits');
        return <li key={i} data-state={CONDITION[state]} data-seal={page.seal}>
          {i > 0 && <span className="stage-link" data-broken={oldLink} aria-hidden="true" />}
          <span className="stage-model" aria-hidden="true">
            <StageBlock hash={page.seal} lifted={state === 'broken' && !oldLink}>{t('Page')} {i + 1}</StageBlock>
          </span>
          <span className="stage-caption"><span className="card-kit-sr">{t('Page')} {i + 1}: </span>{caption}</span>
        </li>;
      })}
    </ol>
    {replay.count > 0 && <Playback replay={replay} />}
  </section>;
}

function Playback({ replay }) {
  const { pending: [next], shown, last, step, count, motion, running, slow, setSlow, seek, toggle } = replay;
  const oldLink = next > 0 && shown[next].previous !== shown[next - 1].seal;
  const summary = next === undefined ? t('All seals fit again.')
    : oldLink ? t('Page {p0} still points to the old seal of page {p1}.', { p0: next + 1, p1: next })
      : t('Page {p0} needs a new seal.', { p0: next + 1 });
  return <div className="seal-replay">
    <div className="seal-transport">
      <button type="button" className="btn" onClick={toggle}>
        {running ? t('Pause') : step === count ? t('Replay') : motion ? t('Resume') : t('Next step')}
      </button>
      <input aria-label={t('Repair step')} type="range" min="0" max={count} value={step}
        aria-valuetext={step ? t('Re-sealed page {p0}', { p0: last + 1 }) : t('Before repair')}
        onChange={event => seek(Number(event.target.value))}/>
      {motion && <button type="button" className="btn" aria-pressed={slow} onClick={() => setSlow(!slow)}>{t('Slow motion')}</button>}
    </div>
    <p aria-live="polite">{t('Repair replay ·')} {step} {t('of')} {count}. {summary}</p>
    {oldLink && <p className="seal-difference">
      {t('Stored')} <code>{short(shown[next].previous)}</code> {t('≠ new')} <code>{short(shown[next - 1].seal)}</code>
    </p>}
  </div>;
}
