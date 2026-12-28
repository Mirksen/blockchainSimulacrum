import { advance, network, nodes, pending, tip } from './network.js';

// One tick is 100 ms of model time. A link carries one envelope at a time,
// in either direction. A cut holds the envelopes, not a reference to a peer.
/**
 * @import { Message, ModelBlock, NetworkState } from './network.js'
 * @typedef {Message & { start: number | null, due: number | null }} TimedMessage  Both null while a cut holds it.
 * @typedef {Omit<NetworkState, 'queue'> & { queue: TimedMessage[], isolated: string | null, delay: Record<string, number> }} TimedState
 * @typedef {{ type: 'send', at: string, tx: string } | { type: 'mine', at: string } | { type: 'isolate', at: string | null }
 *   | { type: 'delay', link: string, ticks: number } | { type: 'deliver', index: number }} NetworkAction
 * @typedef {Exclude<NetworkAction, { type: 'mine' | 'deliver' }> | { type: 'mine', at: string, block: ModelBlock }
 *   | { type: 'deliver', message: TimedMessage, reorg: boolean, returned: string[], tie: boolean, changed: boolean, before: string, after: string,
 *     manual?: boolean }} NetworkEvent
 * @typedef {{ state: TimedState, time: number, events: NetworkEvent[] }} Frame
 */
export const links = ['AB', 'AC', 'BC'];
export const delays = [6, 12, 16, 24, 40];
export const route = ({ from, to }) => [from, to].sort().join('');
export const payload = message => message.tx ?? tip(message);
export const frameAt = (/** @type {Frame[]} */ frames, /** @type {number} */ time) => frames.findLast(frame => frame.time <= time);
export const end = (/** @type {Frame[]} */ frames) => frames.at(-1).time;
export const seconds = (ticks, de) => (ticks / 10).toFixed(1).replace('.', de ? ',' : '.');

function schedule(state, time, restart = []) {
  const free = {};
  const queue = state.queue.map(message => {
    const link = route(message);
    if (state.isolated && link.includes(state.isolated)) return { ...message, start: null, due: null };
    if (message.due != null && !restart.includes(link)) {
      free[link] = message.due;
      return message;
    }
    const start = free[link] ?? time;
    free[link] = start + state.delay[link];
    return { ...message, start, due: free[link] };
  });
  return { ...state, queue };
}

// Facts, not captions: both languages and both timelines report the actual
// transition. A longer history that merely extends our tip is not a reorg.
function deliver(state, index, time) {
  const message = state.queue[index];
  if (!message || message.due === null) return null;
  const { to, chain } = message;
  const old = state.peers[to];
  const next = advance(state, { type: 'deliver', index });
  const peer = next.peers[to];
  const changed = tip(old) !== tip(peer);
  const reorg = changed && old.chain.some((b, i) => peer.chain[i].id !== b.id);
  const returned = pending(peer).filter(tx => old.chain.some(b => b.tx === tx));
  const tie = chain?.length === old.chain.length && tip(message) !== tip(old);
  const event = { type: 'deliver', message, reorg, returned, tie, changed, before: tip(old), after: tip(peer) };
  // Only an early, manual delivery frees the lane ahead of schedule.
  return { state: message.due > time ? schedule(next, time, [route(message)]) : next, event };
}

function apply(state, action, time) {
  if (action.type === 'deliver') {
    const result = deliver(state, action.index, time);
    if (result) result.event.manual = true;
    return result;
  }
  if (action.type === 'isolate') {
    if (action.at === state.isolated || !(action.at === null || nodes.includes(action.at))) return null;
    return { state: schedule({ ...state, isolated: action.at }, time), event: action };
  }
  if (action.type === 'delay') {
    const { link, ticks } = action;
    if (!links.includes(link) || !delays.includes(ticks) || state.delay[link] === ticks) return null;
    const delay = { ...state.delay, [link]: ticks };
    return { state: schedule({ ...state, delay }, time, [link]), event: action };
  }
  const next = advance(state, action);
  if (next === state) return null;
  const event = action.type === 'mine' ? { ...action, block: next.peers[action.at].chain.at(-1) } : action;
  return { state: schedule(next, time), event };
}

// Project only queued deliveries. Each point is a complete immutable snapshot,
// so seeking never replays side effects. Simultaneous arrivals share a frame.
function drain(frames, state, time, events) {
  for (;;) {
    let index;
    while ((index = state.queue.findIndex(message => message.due === time)) !== -1) {
      const result = deliver(state, index, time);
      events.push(result.event);
      state = result.state;
    }
    frames.push({ state, time, events });
    time = Math.min(...state.queue.map(message => message.due ?? Infinity));
    if (!Number.isFinite(time)) return frames;
    events = [];
  }
}

export function start(state = network()) {
  const initial = schedule({ ...state, isolated: null, delay: { AB: 16, AC: 24, BC: 12 } }, 0);
  return drain([], initial, 0, []);
}

// The intervention occurs on the next tick, before deliveries at that tick.
// Keep the exact prefix (including partly travelled messages), not a reseed.
function insert(frames, time, action) {
  const result = apply(frameAt(frames, time - 1).state, action, time);
  if (!result) return frames;
  return drain(frames.filter(frame => frame.time < time), result.state, time, [result.event]);
}

export function branch(frames, cursor, action) {
  const time = Math.floor(cursor) + 1;
  const next = insert(frames, time, action);
  if (action.type !== 'delay' || next === frames) return next;
  // Retiming must not silently cancel a planned find or the reunion. Replay
  // the remaining inputs against the new arrivals, never the old outcomes.
  let cursorTime = time;
  let retimed = next;
  for (const frame of frames) {
    if (frame.time < time) continue;
    for (const event of frame.events) {
      if (event.type === 'deliver' && !event.manual) continue;
      if (event.type === 'delay' && event.link === action.link) continue;
      const at = Math.max(frame.time, cursorTime + 1);
      let input = event;
      if (event.manual) {
        const index = frameAt(retimed, at - 1).state.queue.findIndex(m =>
          m.to === event.message.to && payload(m) === payload(event.message));
        if (index < 0) continue; // Already delivered at the new speed.
        input = { type: 'deliver', index };
      }
      retimed = insert(retimed, at, input);
      cursorTime = at;
    }
  }
  return retimed;
}

export const decisionTime = 90;
export function demonstration(winner = 'B') {
  const plan = [
    [10, { type: 'isolate', at: 'A' }],
    [24, { type: 'send', at: 'A', tx: 'X' }],
    [38, { type: 'send', at: 'B', tx: 'Y' }],
    [57, { type: 'mine', at: 'A' }],
    [74, { type: 'mine', at: 'B' }],
    [104, { type: 'mine', at: winner }],
    [124, { type: 'isolate', at: null }]
  ];
  return plan.reduce((frames, [time, action]) => insert(frames, time, action), start());
}
