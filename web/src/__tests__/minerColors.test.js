import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { COLOR_KEYS, colorKeyOf, colorOf } from '../components/workbench/minerColors';

describe('minerColors', () => {
  it('resolves distinct wallet and miner colors in both themes', () => {
    const tokens = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');
    expect(COLOR_KEYS).toHaveLength(17);
    for (const theme of [':root', 'html[data-theme="light"]']) {
      const declarations = tokens.split(`${theme} {`)[1].split('}')[0];
      const colors = COLOR_KEYS.map(key => {
        expect(colorOf(key)).toBe(`var(--${key})`);
        const value = declarations.split(`--${key}:`)[1]?.split(';')[0].trim();
        expect(value, key).toBeTruthy();
        return value;
      });
      expect(new Set(colors).size).toBe(COLOR_KEYS.length);
    }
  });

  it('maps a known key regardless of letter case to its color token', () => {
    expect(colorKeyOf('Laszlo')).toBe('laszlo');
    expect(colorOf('DORIAN')).toBe('var(--dorian)');
    expect(colorOf('hal')).toBe('var(--hal)');
  });

  it('has no color for other names', () => {
    expect(colorKeyOf('Quill')).toBeNull();
    expect(colorOf('Quill')).toBeNull();
    expect(colorOf(undefined)).toBeNull();
    expect(colorOf(null)).toBeNull();
  });
});
