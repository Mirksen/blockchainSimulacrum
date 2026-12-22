import { describe, expect, it } from 'vitest';
import { AFTERGLOW, emberLights } from '../components/workbench/emberLights';
import { seed } from '../components/workbench/sparkCanvas';

const duration = 790;
const point = f => [100 + 900 * f, 500 - 60 * f];
const smooth = t => t * t * (3 - 2 * t);
const flight = (t, reward = true) => emberLights({ point, t, duration, reward, amount: 1, grains: seed(0, 82),
  q: smooth(Math.min(1, Math.max(0, t / duration))) });
const power = lights => lights.reduce((sum, light) => sum + light[3], 0);
// The brightest light sits under the head in flight and at the wallet on arrival.
const brightest = lights => lights.reduce((a, b) => (b[3] > a[3] ? b : a));

describe('light on the cards below a flight', () => {
  it('starts dark, follows the head and flashes at the wallet', () => {
    expect(flight(-1)).toEqual([]);
    const [x, y] = point(smooth(400 / duration));
    expect(brightest(flight(400)).slice(0, 2)).toEqual([x, y]);
    expect(brightest(flight(duration + 60)).slice(0, 2)).toEqual(point(1));
  });

  it('never lights ground ahead of the head', () => {
    for (const t of [120, 300, 520, 700]) {
      const [head] = point(smooth(t / duration));
      expect(Math.max(...flight(t).map(([x]) => x))).toBeLessThanOrEqual(head + 1e-6);
    }
  });

  it('cools along the path, fades steadily and ends dark', () => {
    // After the flash only the path is left: oldest and reddest at the start.
    const path = flight(duration + 700).filter(([x]) => x < 990);
    expect(path[0][4]).toBe(0);
    expect(path.at(-1)[4]).toBeGreaterThanOrEqual(path[0][4]);
    const fading = [300, 800, 1300, 1800, AFTERGLOW].map(age => power(flight(duration + age)));
    expect(fading).toEqual([...fading].sort((a, b) => b - a));
    expect(fading[2]).toBeGreaterThan(0);
    expect(fading.at(-1)).toBeLessThan(0.01);
  });

  it('shrinks and dims on a short hop', () => {
    const hop = emberLights({ point: f => [100 + 120 * f, 500], t: 400, duration, reward: true, grains: seed(0, 82), q: smooth(400 / duration) });
    const [, , height, strength] = brightest(hop), [, , far, full] = brightest(flight(400));
    expect(height).toBeLessThan(far / 2);
    expect(strength).toBeLessThan(full / 2);
  });

  it('keeps payments dimmer and shorter than the reward', () => {
    expect(power(flight(400, false))).toBeLessThan(power(flight(400)));
    expect(power(flight(duration + 640, false))).toBeLessThan(0.05);
    expect(flight(400, false).length).toBeLessThan(12);
  });
});
