import { describe, expect, it } from 'vitest';
import { forgeSparks, position } from '../components/workbench/forgeSparks';

// The three conspicuous grains at the top of the flight (953 ms into the drop).
const leads = [319, 99, 33];

describe.each([[266, 255], [163, 163]])('gold sparks on a %i × %i block', (w, h) => {
  const x = w * 0.7, y = h * 0.35642;
  const circle = (f, r) => [x + Math.cos(2 * Math.PI * f) * w * 0.2014 * r, y + Math.sin(2 * Math.PI * f) * w * 0.0997 * r];
  const strike = (index) => forgeSparks(index, w, h, circle);
  const [gold, left, right] = [1, 2, 3].map(strike);

  it('cycles by accepted height without changing the launch rhythm', () => {
    const rhythm = (grains) => grains.map(({ lag, life }) => [lag, life]);
    expect(rhythm(left)).toEqual(rhythm(gold));
    expect(rhythm(right)).toEqual(rhythm(gold));
    expect(strike(4)).toEqual(gold);
    expect(strike(302)).toEqual(left);
    expect(strike(303)).toEqual(right);
  });

  it('separates the attention points above the seal, across the left and high on the right', () => {
    function offsets(grains) {
      return leads.map((i) => {
        const spark = grains[i];
        const [u, v] = position(spark, (953 - 545 - spark.lag) / spark.life);
        return [(u - x) / w, (v - y) / h];
      });
    }
    const center = offsets(gold), a = offsets(left), b = offsets(right);
    expect(center.every(([, dy]) => dy < -0.2)).toBe(true);
    expect(center.filter(([dx]) => Math.abs(dx) < 0.1)).toHaveLength(2);
    expect(a.filter(([dx]) => dx < -0.4)).toHaveLength(2);
    expect(b.filter(([dx, dy]) => dx > 0.25 && dy < -0.15)).toHaveLength(2);
    expect(a[2][0]).toBeGreaterThan(0.35);
    expect(b[2][0]).toBeLessThan(-0.35);
  });
});
