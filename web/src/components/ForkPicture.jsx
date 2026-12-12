const TRACKS = [
  { id: 'original', name: 'Original', y: 40 },
  { id: 'alternative', name: 'Alternative', y: 108 },
];
const START_X = 32;
const STEP = 46;
const ANCESTOR_Y = 74;
const TILE_RADIUS = 18;

function BlockTile({ block, x, y, added = false }) {
  return <g className={added ? 'fork-picture-tile is-added' : 'fork-picture-tile'} transform={`translate(${x} ${y})`}>
    <path className="fork-picture-left" d="M-18 0 0 10 0 20 -18 10Z" />
    <path className="fork-picture-right" d="M0 10 18 0 18 10 0 20Z" />
    <path className="fork-picture-top" d="M-18 0 0 -10 18 0 0 10Z" />
    <text y="4" textAnchor="middle">#{block.number}</text>
  </g>;
}

export function ForkPicture({ branches, shared, check }) {
  const ancestorTipX = START_X + Math.max(0, shared.length - 1) * STEP;
  const branchStart = ancestorTipX + STEP + 24;
  const trackLength = Math.max(branches.original.length, branches.alternative.length) - shared.length;
  const width = Math.max(branchStart + 180, branchStart + (trackLength - 1) * STEP + START_X);
  const height = 144;
  const forkStart = ancestorTipX + TILE_RADIUS;
  const forkEnd = branchStart - TILE_RADIUS;
  const bend = (forkStart + forkEnd) / 2;

  const ancestry = shared.length
    ? `Shared blocks ${shared.map(block => block.number).join(', ')}.`
    : 'Shared starting anchor.';
  const summary = TRACKS.map(({ id, name }) => {
    const { valid, work } = check.branches[id];
    const count = branches[id].length;
    return `${name}, ${count} ${count === 1 ? 'block' : 'blocks'}, ${work} work units, ${valid ? 'valid' : 'invalid'}${check.selected === id ? ', selected' : ''}.`;
  }).join(' ');

  return <div className="fork-picture" role="region" aria-label="Fork picture" tabIndex={0}>
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label={`${ancestry} ${summary}${check.tied ? ' Work is tied.' : ''}`}>
      <g aria-hidden="true">
        {shared.slice(1).map(({ hash }, index) => {
          const left = START_X + index * STEP + TILE_RADIUS;
          return <path key={hash} className="fork-picture-link" d={`M${left} ${ANCESTOR_Y}h${STEP - TILE_RADIUS * 2}`} />;
        })}
        {shared.length ? shared.map((block, index) =>
          <BlockTile key={block.hash} block={block} x={START_X + index * STEP} y={ANCESTOR_Y} />
        ) : <g className="fork-picture-root" transform={`translate(${START_X} ${ANCESTOR_Y})`}>
          <circle r={TILE_RADIUS} /><text y="4" textAnchor="middle">Root</text>
        </g>}
        {TRACKS.map(({ id, name, y }) => {
          const selected = check.selected === id;
          const blocks = branches[id].slice(shared.length);
          const labelX = Math.min(forkEnd, width - 190);
          const labelY = y - 18;
          return <g key={id} className={`fork-picture-branch${selected ? ' is-selected' : ''}`}>
            <text className="fork-picture-label" x={labelX + 14} y={labelY}>{name} · {check.branches[id].work} work units</text>
            {selected && <path className="fork-picture-check" d={`M${labelX} ${labelY - 5}l3 3 6 -6`} />}
            <path className="fork-picture-link" d={`M${forkStart} ${ANCESTOR_Y} C${bend} ${ANCESTOR_Y} ${bend} ${y} ${forkEnd} ${y}`} />
            {blocks.map((block, index) => {
              const x = branchStart + index * STEP;
              return <g key={block.hash}>
                {index > 0 && <path className="fork-picture-link" d={`M${x - STEP + TILE_RADIUS} ${y}h${STEP - TILE_RADIUS * 2}`} />}
                <BlockTile block={block} x={x} y={y}
                  added={block.number > (id === 'alternative' && !shared.length ? 1 : 3)} />
              </g>;
            })}
          </g>;
        })}
      </g>
    </svg>
  </div>;
}
