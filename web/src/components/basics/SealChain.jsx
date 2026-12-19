import { t } from '../../i18n.js';
import { useState } from 'react';
import SealDisc from '../SealDisc';
import block from './block.webp';
import layers from './layers.webp';
import './SealChain.css';

const views = { Blocks: () => t('Blocks'), Layers: () => t('Layers'), Prints: () => t('Prints') };
const short = value => value.slice(0, 6) + '…' + value.slice(-2);

export function SealChain({ replay, checks }) {
  const [view, setView] = useState('Blocks');
  const { shown, repair } = replay;
  return <section className="seal-chain" aria-label={t('Page seals')}>
    <div className="seal-views" role="group" aria-label={t('View seals')}>
      {Object.keys(views).map(name => <button type="button" className="btn" key={name}
        aria-pressed={name === view} onClick={() => setView(name)}>{views[name]()}</button>)}
    </div>
    <ol className="seal-strip" data-view={view}>
      {shown.map((page, i) => {
        const state = checks[i].status;
        const oldLink = i > 0 && page.previous !== shown[i - 1].seal;
        const caption = oldLink ? t('Old link') : state === 'broken' ? t('Seal mismatch')
          : state === 'built-on-broken' ? t('Depends on an error')
            : repair?.hashes[i] ? t('Re-sealed') : t('Fits');
        return <li key={i} data-state={state}>
          <b>{t('Page')} {i + 1}</b>
          <div className="seal-model" aria-hidden="true">
            {view !== 'Prints' && <img alt="" src={view === 'Layers' ? layers : block} />}
            <div className="seal-stamp"><SealDisc hash={page.seal}/></div>
          </div>
          <span className="seal-text" dir="auto">{page.text}</span>
          <code title={page.seal}>{short(page.seal)}</code>
          <span className="seal-caption">{caption}</span>
          {i > 0 && <span className={oldLink ? 'seal-link is-old' : 'seal-link'} aria-hidden="true">{oldLink ? '×' : '→'}</span>}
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
