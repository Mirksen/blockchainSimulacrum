import { describe, expect, it } from 'vitest';
import { coinNameFor, DEFAULT_COIN_NAME, MAX_COIN_NAME } from '../lib/coinName';

describe('coinNameFor', () => {
  it.each([
    ['RogerThat', 'RogerThatscoin'],
    ['Satoshis', 'Satoshiscoin'],
    ['BOSS', 'BOSScoin'],
  ])('names the coin of %s %s', (signingName, coin) => {
    expect(coinNameFor({ signingName, generated: false })).toBe(coin);
  });

  it('keeps the default for a generated or unfinished miner name', () => {
    expect(coinNameFor({ signingName: 'Hal-Finney-21', generated: true })).toBe(DEFAULT_COIN_NAME);
    for (const signingName of ['', 'Ro', 'not valid', undefined]) {
      expect(coinNameFor({ signingName, generated: false })).toBe(DEFAULT_COIN_NAME);
    }
  });

  it('fits the longest miner name into the settings field', () => {
    expect(coinNameFor({ signingName: 'A'.repeat(20), generated: false })).toHaveLength(MAX_COIN_NAME);
  });
});
