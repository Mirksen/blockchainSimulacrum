import { describe, expect, it } from 'vitest';
import { advance, blockLimit, network, nodes, pending, replay, tip, traces } from '../lessons/network';
import { intervalMinutes, mark, payouts, topics } from '../lessons/models';
import { catalog, languages, pages, url } from '../lessons/catalog';

const views = state => nodes.map(id => [tip(state.peers[id]), pending(state.peers[id])]);

describe('local information and equal-work histories', () => {
  it('only considers known payments, propagates the winning block, then confirms the waiting one', () => {
    const start = replay('fees', 0);
    expect(views(start)).toEqual([['G', ['X']], ['G', ['Z', 'X']], ['G', []]]);
    const atA = advance(start, { type: 'mine', at: 'A' });
    expect(atA.peers.A.chain[0].tx).toBe('X');
    expect(views(start)[0]).toEqual(['G', ['X']]);
    expect(views(replay('fees', 1))).toEqual([['G', ['X']], ['B1', ['X']], ['G', []]]);
    expect(views(replay('fees', 6))).toEqual(nodes.map(() => ['A2', []]));
  });

  it('keeps the first equal-work tip, returns X on a reorg, and separates agreement from identical pools', () => {
    expect(views(replay('fork', 5))).toEqual([['A1', ['Y']], ['B2', []], ['B2', ['X']]]);
    const end = replay('fork', 8);
    expect(views(end)).toEqual([['B3', ['X']], ['B3', []], ['B3', ['X']]]);
    expect(end.peers.A.chain.map(b => b.id)).toEqual(['B2', 'B3']);
    expect(views(advance(end, { type: 'deliver', index: 0 }))[1]).toEqual(['B3', ['X']]);
  });

  it('delivers immutable histories even if the miner has moved on, ignores stale tips and duplicate payments', () => {
    const send = { type: 'send', at: 'A', tx: 'Z' };
    const mine = { type: 'mine', at: 'A' };
    const sent = advance(network(), send);
    expect(advance(sent, send)).toBe(sent);
    const mined = advance(advance(sent, mine), mine);
    const later = advance(mined, { type: 'deliver', index: 4 });
    const earlier = advance(later, { type: 'deliver', index: 2 });
    expect(views(advance(earlier, { type: 'deliver', index: 0 }))[1]).toEqual(['A2', []]);
    expect(views(advance(mined, { type: 'deliver', index: 2 }))[1]).toEqual(['A1', []]);
    expect(advance(mined, { type: 'deliver', index: -1 })).toBe(mined);
    const full = Array(blockLimit).fill(mine).reduce(advance, network());
    expect(advance(full, mine)).toBe(full);
  });
});

describe('same challenge on every device', () => {
  it('compares expected times, not deterministic block arrivals; halves subsidy only', () => {
    expect([25, 50, 100, 200].map(intervalMinutes)).toEqual([40, 20, 10, 5]);
    expect(payouts(2).map(p => p.total)).toEqual([10, 6]);
    expect(payouts(0).map(p => p.total)).toEqual([8, 4]);
  });
  it('scores choices in topic order and rejects invalid input', () => {
    expect(mark('BABA')).toEqual([true, true, true, true]);
    expect(mark('AAAA')).toEqual([false, true, false, true]);
    for (const invalid of ['', 'AB', 'BABAA', 'BABA\n', 'BABX']) expect(mark(invalid)).toBeNull();
  });
  it('generates distinct routes and a caption for each delivery in both languages', () => {
    const links = new Set();
    for (const lang of languages) {
      for (const page of pages) {
        expect(catalog[lang][page].intro).toBeTruthy();
        links.add(url(lang, page));
      }
      for (const topic of topics) expect(catalog[lang][topic].options).toHaveLength(2);
      for (const [topic, trace] of Object.entries(traces)) expect(catalog[lang][topic].steps).toHaveLength(trace.steps.length);
    }
    expect(links.size).toBe(languages.length * pages.length);
  });
});
