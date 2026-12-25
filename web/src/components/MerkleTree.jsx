import { t } from '../i18n.js';
import { hint } from '../lib/hints/labs';
import { shortHash } from '../lib/shortHash';

// The block's tree with one payment's way up to the root. Small blocks show every hash and
// let the payment be picked at the bottom; large ones show only what the proof carries.
export function MerkleTree({ levels, index, path, result, full, onChoose, describe }) {
  const top = levels.length - 1;
  const slots = full ? 2 ** top : 2;
  const broken = level => result.failedAt !== null && level >= result.failedAt;
  const rows = levels.map((hashes, level) => {
    const own = Math.floor(index / 2 ** level);
    const sibling = path[level] && (path[level].side === 'left' ? own - 1 : Math.min(own + 1, hashes.length - 1));
    const shown = full ? hashes.map((_, position) => position)
      : level === top ? [0] : path[level].side === 'left' ? [own - 1, own] : [own, own + 1];
    return { level, own, sibling, nodes: shown.map((position, column) => ({ position, column: full ? position : column,
      span: full ? 2 ** level : level === top ? 2 : 1 })) };
  });
  const x = node => (node.column + .5) * node.span;
  const y = level => top - level + .5;

  const dense = full && slots > 8;
  return <div className="merkle-tree" data-full={full} data-dense={dense} style={{ '--slots': slots, '--levels': levels.length }}>
    <svg className="merkle-tree-wires" viewBox={`0 0 ${slots} ${levels.length}`} preserveAspectRatio="none" aria-hidden="true">
      {rows.slice(0, -1).flatMap(({ level, own, nodes }) => nodes.map(node => {
        const parentRow = rows[level + 1];
        const parent = parentRow.nodes.find(({ position }) => position === (full ? Math.floor(node.position / 2) : parentRow.own));
        const lit = node.position === own;
        return <path key={`${level}-${node.column}`} data-lit={lit} data-broken={lit && broken(level)} d={`M${x(node)} ${y(level)}L${x(parent)} ${y(level + 1)}`} />;
      }))}
    </svg>
    {rows.toReversed().map(({ level, own, sibling, nodes }) => <div key={level} className="merkle-tree-level" role={full && level === 0 ? 'group' : undefined}
      aria-label={full && level === 0 ? t('Transactions in the block') : undefined} aria-hidden={full && level === 0 ? undefined : true}>
      {dense && level === 0 && <>
        <div className="merkle-endpoints" aria-hidden="true">
          {nodes.map(({ position }) => <i key={position} data-selected={position === own} />)}
        </div>
        <strong className="merkle-pick-label">{t('Choose payment')}</strong>
      </>}
      {nodes.map(({ position, column, span }) => {
        const role = position === own ? 'path' : position === sibling ? 'sibling' : 'rest';
        const hash = role === 'path' ? result.steps[level].hash : role === 'sibling' ? path[level].hash : levels[level][position];
        const props = { className: 'merkle-tree-node', 'data-role': role, 'data-broken': role === 'path' ? broken(level) : role === 'sibling' && hash !== levels[level][position], style: { '--column': `${column * span + 1} / span ${span}` } };
        const text = level === 0 ? <b>{position}</b> : <span>{hash ? shortHash(hash, 4) : '?'}</span>;
        return full && level === 0
          ? <button key={position} type="button" {...props} aria-pressed={position === index} aria-label={describe(position)} {...hint('lab.merkle.tx', position)} onClick={() => onChoose(position)}>{text}</button>
          : <span key={`${position}-${column}`} {...props}>{text}</span>;
      })}
    </div>)}
  </div>;
}
