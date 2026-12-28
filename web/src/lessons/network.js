// A delivery carries a snapshot, not a live reference to the sender's view.
// Independent, equally sized payments and one slot per block isolate fee ordering.
// Blocks have equal work. Only this model creates messages; no external ledger input.
/**
 * @typedef {{ id: string, parent?: string, tx?: string }} ModelBlock  The shared start G has no parent.
 * @typedef {{ chain: ModelBlock[], pool: string[], blocks: ModelBlock[] }} Peer
 * @typedef {{ from: string, to: string, tx?: string, chain?: ModelBlock[] }} Message  Carries a payment or a whole chain.
 * @typedef {{ peers: Record<string, Peer>, queue: Message[], count: number }} NetworkState
 */
export const nodes = ['A', 'B', 'C'];
export const rates = { X: 1, Y: 5, Z: 20 };
const emptyNode = () => ({ chain: [], pool: [], blocks: [] });
export function network() {
  return { peers: Object.fromEntries(nodes.map(id => [id, emptyNode()])), queue: [], count: 0 };
}

export function tip(peer) { return peer.chain.at(-1)?.id ?? 'G'; }
export function pending(peer) {
  return peer.pool.filter(tx => !peer.chain.some(block => block.tx === tx));
}

function broadcast(state, from, payload) {
  return [...state.queue, ...nodes.filter(to => to !== from).map(to => ({ from, to, ...payload }))];
}

export const blockLimit = 12;
export function advance(state, action) {
  const { peers, count } = state;
  if (action.type === 'send') {
    const { at, tx } = action;
    if (!nodes.includes(at) || !Object.hasOwn(rates, tx) || nodes.some(id => peers[id].pool.includes(tx))) return state;
    const peer = peers[at];
    return { ...state, peers: { ...peers, [at]: { ...peer, pool: [...peer.pool, tx] } },
      queue: broadcast(state, at, { tx }) };
  }
  if (action.type === 'mine') {
    const { at } = action;
    if (!nodes.includes(at) || count >= blockLimit) return state;
    const peer = peers[at];
    const tx = pending(peer).sort((a, b) => rates[b] - rates[a])[0];
    const block = { id: `${at}${count + 1}`, parent: tip(peer), tx };
    const chain = [...peer.chain, block];
    return { ...state, count: count + 1, peers: { ...peers, [at]: { ...peer, chain, blocks: [...peer.blocks, block] } },
      queue: broadcast(state, at, { chain }) };
  }
  const { index } = action;
  if (action.type !== 'deliver' || !Number.isInteger(index) || !state.queue[index]) return state;
  const { to, chain, tx } = state.queue[index];
  const peer = peers[to];
  // Remember known payments even when confirmed. A reorg can return one to the pool.
  const learned = tx ? [tx] : chain.map(block => block.tx).filter(Boolean);
  const unseen = chain?.filter(block => !peer.blocks.some(known => known.id === block.id)) ?? [];
  const next = { blocks: [...peer.blocks, ...unseen], pool: [...new Set([...peer.pool, ...learned])],
    chain: chain?.length > peer.chain.length ? chain : peer.chain };
  return { ...state, peers: { ...peers, [to]: next }, queue: state.queue.filter((_, i) => i !== index) };
}

const send = (at, tx) => ({ type: 'send', at, tx });
const mine = at => ({ type: 'mine', at });
const relay = (from, to, payload) => ({ type: 'relay', from, to, payload });

// Both languages and the class challenge run these exact traces. The fork starts
// with X only at A and Y only at B; C sees B's history before A's.
export const traces = {
  fees: { setup: [send('A', 'X'), send('B', 'Z'), relay('A', 'B', 'X')],
    steps: [mine('B'), relay('B', 'A', 'B1'), relay('B', 'C', 'B1'), mine('A'), relay('A', 'B', 'A2'), relay('A', 'C', 'A2')] },
  fork: { setup: [send('A', 'X'), send('B', 'Y')],
    steps: [mine('A'), mine('B'), relay('B', 'C', 'B2'), relay('A', 'C', 'A1'), relay('B', 'A', 'B2'), mine('B'), relay('B', 'A', 'B3'), relay('B', 'C', 'B3')] }
};

export function replay(topic, through) {
  const { setup, steps } = traces[topic];
  return [...setup, ...steps.slice(0, through)].reduce((state, action) => {
    if (action.type !== 'relay') return advance(state, action);
    const index = state.queue.findIndex(message => message.from === action.from && message.to === action.to &&
      (message.tx ?? tip(message)) === action.payload);
    if (index < 0) throw new Error('Missing lesson delivery');
    return advance(state, { type: 'deliver', index });
  }, network());
}
