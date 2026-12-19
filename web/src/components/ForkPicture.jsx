import { t } from '../i18n.js';
import { LabBlock } from './LabBlock';

const TRACKS = [
  { id: 'original', name: 'Original' },
  { id: 'alternative', name: 'Alternative' },
];

function Track({ blocks, name, initial }) {
  return <div className="fork-picture-track">
    {blocks.map(block => <div key={block.hash} className={block.number > initial ? 'lab-arrival' : undefined}>
      <LabBlock block={block} context={name} />
    </div>)}
  </div>;
}

export function ForkPicture({ branches, shared, check }) {
  const ancestry = shared.length
    ? t('Shared blocks {p0}.', { p0: shared.map(block => block.number).join(', ') })
    : t('Shared starting anchor.');
  const summary = TRACKS.map(({ id, name }) => {
    const { valid, work } = check.branches[id];
    const count = branches[id].length;
    return t('{p0}, {p1} {p2}, {p3} work units, {p4}{p5}.', { p0: name, p1: count, p2: count === 1 ? t('block') : t('blocks'), p3: work, p4: valid ? t('valid') : t('invalid'), p5: check.selected === id ? t(', selected') : '' });
  }).join(' ');

  return <div className="fork-picture" role="region" aria-label={t('Fork picture')} tabIndex={0}>
    <div className="fork-picture-paths" role="group" aria-label={`${ancestry} ${summary}${check.tied ? t(' Work is tied.') : ''}`}>
      {shared.length ? <Track blocks={shared} name={t('Shared ancestor')} initial={shared.length} />
        : <span className="fork-picture-root">{t('Root')}</span>}
      {TRACKS.map(({ id, name }) => {
        const selected = check.selected === id;
        return <div key={id} className={`fork-picture-branch${selected ? ' is-selected' : ''}`}>
          <div className="fork-picture-label">
            {selected && <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14"><path d="M1 7l4 4 8-8" fill="none" stroke="currentColor" strokeWidth="2" /></svg>}
            {name} · {check.branches[id].work} {t('work units')}
          </div>
          <Track blocks={branches[id].slice(shared.length)} name={name}
            initial={id === 'alternative' && !shared.length ? 1 : 3} />
        </div>;
      })}
    </div>
  </div>;
}
