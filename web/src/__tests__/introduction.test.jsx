// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bitsOfZeros } from '../../../shared/bitcoin-block.mjs';
import { actionAt, wordsAt } from '../components/introduction/words';
import { glideTo, holdMoment, releaseMoment } from '../components/introduction/holdMoment';
import { afterMoment, clock, momentNow } from '../components/workbench/momentClock';
import { setLanguage } from '../i18n.js';
import { chaptersOf, STOPS } from '../lib/introduction';
import { coinsOf } from '../lib/money';

// The order, the words and the held clock of the introduction (web/DESIGN.md, "Introduction"). Light, card and
// exits need a layout: scripts/introduction.acceptance.mjs.

afterEach(async () => { cleanup(); vi.useRealTimers(); await setLanguage('en', false); });

describe('the order', () => {
  it('has every stop once, in three parts', () => {
    expect(chaptersOf({ fixed: false }).flat()).toEqual([...STOPS]);
    expect(chaptersOf({ fixed: false }).map(chapter => chapter.length)).toEqual([5, 5, 2]);
  });

  it('says nothing about the pace when the number of zeros is fixed', () => {
    expect(chaptersOf({ fixed: true }).flat()).toEqual(STOPS.filter(stop => stop !== 'pace'));
  });
});

describe('the words', () => {
  const coins = amount => coinsOf(amount * 1e8);
  const people = ['Hal', 'Dorian', 'Laszlo', 'Ada', 'Eve'].map(name => ({ name, isMiner: true, minerEnabled: true, colorKey: 'a' }));
  const pay = (from, to, more = {}) => ({ txid: `${from}${to}`, from, to, amount: coins(0.09), change: coins(3), fee: coins(0.001), ...more });
  const found = more => ({ height: 1, winner: 'Hal', reward: coins(3.125), zeros: 4, need: 4, exact: true, alone: true, attempts: 1200, ms: 900, picks: [], picked: false, ...more });
  const facts = (more = {}, { miners = 3, balance = 3.125, zeros = 4, seconds = 10 } = {}) => ({
    snapshot: { participants: people.slice(0, miners), difficulty: zeros, targetSeconds: seconds, balances: [{ name: 'Hal', balance: coins(balance) }] },
    height: 1, first: found(), second: found({ height: 2, picks: [pay('Hal', 'Ada'), pay('Ada', 'Eve')], picked: true }), payment: pay('Hal', 'Ada'), spent: true, exact: true, ...more
  });
  const text = (stop, given) => {
    const { title, text: words } = wordsAt(stop, given);
    const { container, unmount } = render(<div><h2>{title}</h2>{words}</div>);
    const said = container.textContent ?? '';
    unmount();
    return said;
  };

  it('names the final choice with or without a time target', () => {
    for (const fixed of [true, false]) {
      const last = chaptersOf({ fixed }).flat().at(-1);
      expect(actionAt(last, { last: true, height: 1, racing: false })).toBe('Keep mining');
    }
    expect(text('pace', facts({}, { seconds: 17 }))).toContain('every 17 seconds');
    expect(text('pace', facts())).toContain('Bitcoin aims for 10 minutes and adjusts every 2,016 blocks.');
  });

  // Watched again later, any two blocks of any chain can stand in the light.
  const cases = {
    'the first two blocks': facts(),
    'one miner, one zero, one second': facts({ first: found({ zeros: 1, need: 1 }), second: found({ zeros: 1, need: 1, attempts: 1 }) }, { miners: 1, zeros: 1, seconds: 1 }),
    'five miners and a target finer than zeros': facts({ exact: false, second: found({ winner: 'Eve', exact: false }) }, { miners: 5 }),
    'a longer chain with payments in both blocks': facts({ height: 41, first: found({ alone: false }), spent: false }, { balance: 90 }),
    'blocks without a measured round, a payment or change': facts({ first: found({ attempts: undefined, ms: undefined }), second: found({ attempts: undefined, ms: undefined, zeros: 6 }), payment: pay('Hal', 'Ada', { change: 0, fee: 0 }) }),
    'before the second block': facts({ second: null, payment: null })
  };
  for (const language of ['en', 'de']) {
    it.each(Object.entries(cases))(`are whole for %s (${language})`, async (_, given) => {
      await setLanguage(language, false);
      for (const stop of STOPS) {
        const said = text(stop, given);
        expect(said, stop).not.toMatch(/undefined|null|NaN|\[object|[{}]/);
        if (stop !== 'again' || given.second) expect(said.trim(), stop).not.toBe('');
        expect(actionAt(stop, { racing: true, last: false, height: given.height }), stop).toMatch(/\S/);
      }
    });
  }

  it('promise a win for zeros only while zeros alone decide', () => {
    expect(text('miners', facts())).toContain('The first to find a hash starting with 0000 gets to add the next block.');
    expect(text('miners', facts({ exact: false }))).toContain('The first to find a hash at or below the target gets to add the next block. It must start with at least 0000.');
    expect(text('again', facts({ second: found({ zeros: 6 }) }))).toContain('4 would have been enough.');
    expect(text('again', facts({ second: found({ zeros: 6, exact: false }) }))).toContain('That puts it below the target.');
  });

  it('introduces the changing number at the slow counter', () => {
    expect(text('miners', facts({}, { miners: 1 }))).toContain('Hal works for you.');
    expect(text('miners', facts())).toContain('Hal, Dorian and Laszlo work for you.');
    expect(text('miners', facts({}, { miners: 5 }))).toContain('5 miners work for you.');
    expect(text('tries', facts())).toContain('changes a number in the block header (the nonce) and computes the hash again');
  });

  it('name the second winner, and the first again', () => {
    expect(text('again', facts())).toContain('Hal again!');
    expect(text('again', facts({ second: found({ winner: 'Eve' }) }))).toContain('This time Eve wins');
  });

  it('knows the target of whole zeros', () => expect(bitsOfZeros(4)).toBe(0x1f00ffff));
});

describe('the held moment', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] }); Object.assign(clock, { still: null, lost: 0 }); });
  afterEach(releaseMoment);

  it('is the time of the page while nobody holds it', () => {
    const done = vi.fn();
    afterMoment(1000, done);
    vi.advanceTimersByTime(999);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('waits as long as it is held, and goes on from there', async () => {
    const done = vi.fn();
    afterMoment(1000, done);
    vi.advanceTimersByTime(300);
    holdMoment();
    const at = momentNow();
    vi.advanceTimersByTime(20_000);
    expect(momentNow()).toBe(at);
    expect(done).not.toHaveBeenCalled();
    releaseMoment();
    vi.advanceTimersByTime(600);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('can be cancelled while it is held', () => {
    const done = vi.fn();
    const cancel = afterMoment(100, done);
    holdMoment();
    vi.advanceTimersByTime(500);
    cancel();
    releaseMoment();
    vi.advanceTimersByTime(5000);
    expect(done).not.toHaveBeenCalled();
  });

  it('glides to a later point and stays there', async () => {
    holdMoment();
    const start = momentNow();
    const there = glideTo(800, 2000);
    await vi.advanceTimersByTimeAsync(2100);
    await there;
    expect(momentNow() - start).toBeCloseTo(800, 0);
    await vi.advanceTimersByTimeAsync(3000);
    expect(momentNow() - start).toBeCloseTo(800, 0);
  });
});
