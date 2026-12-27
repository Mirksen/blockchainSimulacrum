import { useEffect, useRef } from 'react';
import { t } from '../i18n.js';
import { LabBlock } from './LabBlock';
import './ForkPicture.css';

const BRANCHES = ['original', 'alternative'];

function Track({ blocks, name, arrivals = undefined }) {
  return <div className="fork-picture-track">
    {blocks.map(block => <div key={block.hash} data-arrival={arrivals?.get(block.hash)}>
      <LabBlock block={block} context={name} />
    </div>)}
    {!blocks.length && <span className="fork-picture-slot" />}
  </div>;
}

// Two histories from one ancestor. `names` label the branches, `columns` reserves room for blocks to come.
export function ForkPicture({ branches, shared, check, names, arrivals, columns = 0, label = t('Fork picture') }) {
  const view = useRef(null);
  const tails = BRANCHES.map(id => branches[id].slice(shared.length));
  const longest = Math.max(1, ...tails.map(tail => tail.length));
  const count = Math.max(columns, (shared.length || 1) + longest);
  // A long history is wider than a phone: keep the newest blocks in view.
  useEffect(() => { if (view.current) view.current.scrollLeft = view.current.scrollWidth; }, [count, longest]);

  const ancestry = shared.length
    ? t('Shared blocks {p0}.', { p0: shared.map(block => block.number).join(', ') })
    : t('Shared start.');
  const summary = BRANCHES.map((id, index) => {
    const { valid, work } = check.branches[id];
    const total = branches[id].length;
    // eslint-disable-next-line pow/plural-by-count -- every block adds 16 units
    return t('{p0}, {p1} {p2}, {p3} work units, {p4}{p5}.', { p0: names[index], p1: total, p2: total === 1 ? t('block') : t('blocks'), p3: work, p4: valid ? t('valid') : t('invalid'), p5: check.selected === id ? t(', selected') : '' });
  }).join(' ');

  // eslint-disable-next-line pow/plural-by-count -- every block adds 16 units
  const workLabel = (id, index) => tails[index].length ? t('{n} work units', { n: check.branches[id].work }) : t('Awaiting block');
  return <div className="fork-picture" role="region" aria-label={label} tabIndex={0} ref={view}>
    <div className="fork-picture-paths" style={{ '--cols': count, '--shared': shared.length || 1 }} role="group" aria-label={`${ancestry} ${summary}${check.tied ? t(' Work is tied.') : ''}`}>
      <div className="fork-picture-branch is-shared">
        <div className="fork-picture-label">{shared.length ? t('Shared ancestor') : t('Shared start')}</div>
        {shared.length ? <Track blocks={shared} name={t('Shared ancestor')} />
          : <div className="fork-picture-track"><span className="fork-picture-root">{t('start')}</span></div>}
      </div>
      {BRANCHES.map((id, index) => {
        const selected = check.selected === id && tails[index].length > 0;
        return <div key={id} className={`fork-picture-branch${selected ? ' is-selected' : ''}`}>
          <div className="fork-picture-label"><span>
            {selected && <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14"><path d="M1 7l4 4 8-8" fill="none" stroke="currentColor" strokeWidth="2" /></svg>}
            {names[index]}<span className="fork-picture-units"> · {workLabel(id, index)}</span>
          </span></div>
          <Track blocks={tails[index]} name={names[index]} arrivals={arrivals} />
        </div>;
      })}
    </div>
    <div className="fork-picture-totals" aria-hidden="true">
      {/* eslint-disable-next-line pow/plural-by-count -- every block adds 16 units */}
      {check.tied && tails.every(tail => tail.length) ? t('Tie: {n} work units each.', { n: check.branches.original.work })
        : BRANCHES.map((id, index) => <div key={id}>{names[index]}: {workLabel(id, index)}</div>)}
    </div>
  </div>;
}
