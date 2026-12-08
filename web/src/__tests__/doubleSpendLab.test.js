import { describe, expect, it } from 'vitest';
import { CONFIRMATIONS, GIVE_UP_BEHIND, SHARES, reversalChance, runAttempt, runBatch } from '../lib/doubleSpendLab';
import { CONFIRMATION_COUNTS, CONFIRMATION_SHARES } from '../lib/missions';

// Deterministic PRNG (mulberry32) so the Monte Carlo check never flakes.
function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

// Draws below the share go to the attacker; the listed values come first, then `rest`.
function sequence(values, rest = 0.99) {
  let index = 0;
  return () => index < values.length ? values[index++] : rest;
}
const A = 0.01;
const H = 0.99;

describe('double spend model', () => {
  it('offers the same settings as the mission', () => {
    expect(SHARES).toEqual(CONFIRMATION_SHARES);
    expect(CONFIRMATIONS).toEqual(CONFIRMATION_COUNTS);
    expect(GIVE_UP_BEHIND).toBe(20);
  });

  it('matches the analytic reversal chances', () => {
    const expected = {
      10: [11.11, 3.11, 0.95, 0.30, 0.01],
      25: [33.33, 20.83, 13.80, 9.41, 3.24],
      40: [66.67, 58.67, 52.91, 48.30, 38.14]
    };
    for (const share of SHARES) {
      CONFIRMATIONS.forEach((confirmations, index) => {
        expect(Math.abs(reversalChance(share, confirmations) * 100 - expected[share][index])).toBeLessThanOrEqual(0.01);
      });
    }
  });

  it('ships at broadcast with 0 confirmations and reverses on the first attacker block', () => {
    expect(runAttempt({ share: 25, confirmations: 0, random: sequence([A]) }))
      .toEqual({ reversed: true, blocks: ['attacker'], shippedAfter: 0, honest: 0, attacker: 1 });
  });

  it('keeps the honest tip on a tie and reverses only with strictly more work', () => {
    const tie = runAttempt({ share: 25, confirmations: 1, random: sequence([A, H]) });
    expect(tie.reversed).toBe(false);
    expect(tie.shippedAfter).toBe(2);
    expect(tie.blocks.slice(0, 2)).toEqual(['attacker', 'honest']);
    expect(tie.honest - tie.attacker).toBe(GIVE_UP_BEHIND);

    const ahead = runAttempt({ share: 25, confirmations: 1, random: sequence([A, H, A]) });
    expect(ahead).toEqual({ reversed: true, blocks: ['attacker', 'honest', 'attacker'], shippedAfter: 2, honest: 1, attacker: 2 });
  });

  it('reverses immediately when the secret chain is already longer at shipping time', () => {
    const result = runAttempt({ share: 40, confirmations: 2, random: sequence([A, A, A, H, H]) });
    expect(result).toEqual({ reversed: true, blocks: ['attacker', 'attacker', 'attacker', 'honest', 'honest'],
      shippedAfter: 5, honest: 2, attacker: 3 });
  });

  it('gives up 20 blocks behind after shipping', () => {
    const result = runAttempt({ share: 40, confirmations: 0, random: sequence([], H) });
    expect(result).toEqual({ reversed: false, blocks: Array(20).fill('honest'), shippedAfter: 0, honest: 20, attacker: 0 });

    const later = runAttempt({ share: 10, confirmations: 6, random: sequence([A, A, H, H, H, H, H, H], H) });
    expect(later.reversed).toBe(false);
    expect(later.shippedAfter).toBe(8);
    expect([later.honest, later.attacker]).toEqual([22, 2]);
  });

  it('counts a batch', () => {
    expect(runBatch({ share: 25, confirmations: 0, count: 3, random: sequence([A, H, A, H, A], H) }))
      .toEqual({ attempts: 3, reversed: 1 });
    expect(() => runBatch({ share: 25, confirmations: 0, count: 0, random: Math.random })).toThrow(RangeError);
  });

  it('rejects settings outside the model', () => {
    expect(() => runAttempt({ share: 50, confirmations: 0, random: Math.random })).toThrow(RangeError);
    expect(() => runAttempt({ share: 25, confirmations: 1.5, random: Math.random })).toThrow(RangeError);
    expect(() => reversalChance(25, -1)).toThrow(RangeError);
  });

  // 20,000 attempts give a standard error below 0.36 percentage points. Giving up 20
  // blocks behind lowers the observed share by far less than that, so 1.5 points is a
  // margin of more than four standard errors.
  it.each([[25, 1], [40, 3], [10, 0]])('stays near the model at %i %% and %i confirmations', (share, confirmations) => {
    const attempts = 20_000;
    const { reversed } = runBatch({ share, confirmations, count: attempts, random: seeded(share * 100 + confirmations + 1) });
    expect(Math.abs(reversed / attempts - reversalChance(share, confirmations)) * 100).toBeLessThan(1.5);
  });
});
