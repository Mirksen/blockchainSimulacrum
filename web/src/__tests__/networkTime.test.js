import { describe, expect, it } from 'vitest';
import { nodes, pending, replay, tip } from '../lessons/network';
import { branch, decisionTime, demonstration, end, frameAt, start } from '../lessons/networkTime';
import { caption } from '../lessons/networkCaption';

const send = (at, tx) => ({ type: 'send', at, tx });
const mine = at => ({ type: 'mine', at });
const isolate = at => ({ type: 'isolate', at });
const view = (frames, time) => frameAt(frames, time).state;
const tips = state => nodes.map(id => tip(state.peers[id]));
const pools = state => nodes.map(id => pending(state.peers[id]));

describe('local network clock', () => {
  it('starts free play from the exact fee question and preserves a manual delivery order', () => {
    const frames = start(replay('fees', 0));
    expect(view(frames, 0).peers).toEqual(replay('fees', 0).peers);
    const mined = branch(frames, 0, mine('A'));
    const i = view(mined, 1).queue.findIndex(m => m.to === 'C' && m.chain);
    const early = branch(mined, 1, { type: 'deliver', index: i });
    expect(tips(view(early, 2))).toEqual(['A1', 'G', 'A1']);
    expect(pools(view(early, 2))).toEqual([[], ['Z', 'X'], []]);
    expect(pools(early.at(-1).state)).toEqual([['Z'], ['Z'], ['Z']]);
    expect(view(mined, 1).queue[i].chain[0].tx).toBe('X');
  });

  it('stops a packet mid-flight and holds new blocks across a cut, including manual attempts', () => {
    const sent = branch(start(), 0, send('A', 'X'));
    const cut = branch(sent, 8, isolate('A'));
    expect(end(cut)).toBe(9);
    const mined = branch(cut, 9, mine('A'));
    expect(branch(mined, 10, { type: 'deliver', index: 0 })).toBe(mined);
    expect(pools(view(mined, 90))).toEqual([[], [], []]);
    expect(view(mined, 90).peers.B.pool).toEqual([]);
    const joined = branch(mined, 90, isolate(null));
    expect(pools(view(joined, 106))).toEqual([[], [], []]);
    expect(pools(view(joined, 107))).toEqual([[], ['X'], []]);
    expect(tips(view(joined, 123))).toEqual(['A1', 'A1', 'G']);
    expect(tips(view(joined, 139))).toEqual(['A1', 'A1', 'A1']);
    expect(view(joined, 139).queue).toEqual([]);
    expect(view(sent, 17).peers.B.pool).toEqual(['X']);
  });

  it('changes just one link and groups simultaneous arrivals without a wall clock', () => {
    const frames = branch(start(), 0, send('A', 'X'));
    const slower = branch(frames, 8, { type: 'delay', link: 'AB', ticks: 40 });
    expect(pools(view(slower, 25))).toEqual([['X'], [], ['X']]);
    expect(end(slower)).toBe(49);
    expect(branch(frames, 5, { type: 'delay', link: 'AB', ticks: -1 })).toBe(frames);
    const together = branch(frames, 8, { type: 'delay', link: 'AB', ticks: 16 });
    expect(together).toBe(frames);
    const fast = branch(start(), 0, { type: 'delay', link: 'AB', ticks: 24 });
    const broadcast = branch(fast, 1, send('A', 'X'));
    expect(broadcast.at(-1).events).toHaveLength(2);
    expect(pools(view(broadcast, 26))).toEqual([['X'], ['X'], ['X']]);
  });

  it('retimes planned inputs rather than replaying obsolete deliveries or dropping the reunion', () => {
    const original = demonstration();
    const slower = branch(original, 2, { type: 'delay', link: 'AB', ticks: 40 });
    expect(end(slower)).toBeGreaterThan(end(original));
    expect(tips(view(slower, end(original)))).toEqual(['A1', 'B3', 'B3']);
    expect(tips(slower.at(-1).state)).toEqual(['B3', 'B3', 'B3']);
    expect(slower.at(-1).state.isolated).toBeNull();
    expect(slower.at(-1).state.queue).toEqual([]);
  });

  it('keeps an identical prefix, then reverses the reorg and the payment that returns', () => {
    const first = demonstration();
    const second = demonstration('A');
    expect(frameAt(first, decisionTime)).toEqual(frameAt(second, decisionTime));
    expect(tips(view(first, decisionTime))).toEqual(['A1', 'B2', 'B2']);
    for (const [run, expected, tx] of [[first, 'B3', 'X'], [second, 'A3', 'Y']]) {
      const final = run.at(-1).state;
      expect(tips(final)).toEqual(nodes.map(() => expected));
      expect(pools(final)).toEqual(nodes.map(() => [tx]));
      expect(final.queue).toEqual([]);
      expect(final.peers.C.blocks).toHaveLength(3);
      const reorg = run.find(f => f.events.some(event => event.reorg));
      expect(caption(reorg, true)).toContain(`Zurück im Mempool: ${tx}`);
      expect(caption(reorg, false)).toContain(`Back in the mempool: ${tx}`);
      expect(run.some(f => f.events.some(event => event.tie && !event.changed))).toBe(true);
    }
    expect(demonstration()).toEqual(first);
  });

  it('rewinds with in-flight payloads intact and drops only the superseded future', () => {
    const frames = demonstration();
    const original = JSON.stringify(frames);
    const other = branch(frames, 44.5, mine('C'));
    expect(frameAt(other, 44)).toBe(frameAt(frames, 44));
    expect(tips(view(other, 45))).toEqual(['G', 'G', 'C1']);
    expect(pools(view(other, 50))[2]).toEqual(['Y']);
    expect(view(other, 300).isolated).toBe('A');
    expect(JSON.stringify(frames)).toBe(original);
    for (const frame of frames) {
      for (const peer of Object.values(frame.state.peers)) {
        expect(peer.chain.every((b, i) => b.parent === (peer.chain[i - 1]?.id ?? 'G'))).toBe(true);
        expect(peer.chain.every(b => peer.blocks.includes(b))).toBe(true);
      }
    }
  });
});
