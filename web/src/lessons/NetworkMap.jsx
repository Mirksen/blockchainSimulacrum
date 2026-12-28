import { nodes, pending, tip } from './network.js';
import { links, payload, route } from './networkTime.js';
import { NetworkModel } from './NetworkBlocks.jsx';

const points = { A: [0, 0], B: [100, 0], C: [50, 100] };
const arrows = { AB: '→', BA: '←', AC: '↘', CA: '↖', BC: '↙', CB: '↗' };

function Path({ link, message, cut, time }) {
  const [x1, y1] = points[link[0]];
  const [x2, y2] = points[link[1]];
  const vector = { x1: `${x1}%`, y1: `${y1}%`, x2: `${x2}%`, y2: `${y2}%` };
  const reverse = message?.from === link[1];
  const progress = message ? (time - message.start) / (message.due - message.start) : 0;
  // Keep the entire label between the nodes, including at the narrowest width.
  const fraction = reverse ? 1 - progress : progress;
  const part = link === 'AB' ? fraction : 0.40 + 0.20 * fraction;
  const style = { '--part': part, '--x': `${x1 + (x2 - x1) * part}%`, '--y': `${y2 * part}%` };
  return <div className={`net-path net-${link}`} data-cut={cut} data-reverse={reverse} data-kind={message?.tx ? 'payment' : 'block'} style={style}>
    <svg aria-hidden="true">
      <line {...vector} />
      {message && <line {...vector} className="net-trail" x1={reverse ? vector.x2 : vector.x1}
        y1={reverse ? vector.y2 : vector.y1} x2={style['--x']} y2={style['--y']} />}
    </svg>
    {cut && <span className="net-cut">×</span>}
    {message && <span className="net-packet">
      {!message.tx && <NetworkModel id={payload(message)} />}
      <span>{arrows[message.from + message.to]} {payload(message)}</span>
    </span>}
  </div>;
}

export function NetworkMap({ state, time, selected, select, de }) {
  const { queue, isolated, peers } = state;
  const waiting = de ? 'Wartet' : 'Waiting';
  const active = queue.filter(m => m.start !== null && m.start <= time);
  const held = queue.filter(m => m.due === null).length;
  return <div className="net-figure">
    <div className="net-map">
      <div className="net-routes" aria-hidden="true">
        {links.map(link => <Path key={link} link={link} message={active.find(m => route(m) === link)}
          cut={!!isolated && link.includes(isolated)} time={time} />)}
      </div>
      {nodes.map(id => {
        const pool = pending(peers[id]).join(' ') || '–';
        const head = tip(peers[id]);
        // eslint-disable-next-line jsx-a11y-x/role-supports-aria-props -- aria-description is in ARIA 1.3 for every role
        return <button className={`net-node net-node-${id}`} key={id} onClick={() => select(id)}
          aria-pressed={selected === id} data-offline={id === isolated}
          aria-label={`${de ? 'Rechner' : 'Node'} ${id} ${head} ${waiting} · ${pool}`}
          aria-description={`${de ? 'Spitze' : 'Tip'} ${head}`}>
          <span className="net-address">{id} </span>
          <span className="net-housing" key={head}><NetworkModel id={head} /><b>{head} </b></span>
          <small key={pool}>{waiting} · {pool}</small>
        </button>;
      })}
    </div>
    <div className="net-legend">
      <span className="net-payment">{de ? 'Zahlung' : 'Payment'}</span><span className="net-block">Block</span>
      <strong>{isolated ? (de ? `${isolated} getrennt · ${held} warten` : `${isolated} isolated · ${held} held`)
        : (de ? `${active.length} unterwegs` : `${active.length} in transit`)}</strong>
    </div>
  </div>;
}
