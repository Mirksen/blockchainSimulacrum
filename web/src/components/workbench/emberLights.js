import { clamp, ease, sin } from './sparkCanvas';

// The lights one flight throws on the cards. Each is [x, y, height above the card, power, heat].
// Heat indexes the ember colours: 0 is a dying red, 4 almost white.
export const AFTERGLOW = 2200;

// A short hop, as on a phone, gets a smaller and dimmer light than a flight across the desk.
export const reachOf = (length) => Math.min(1, Math.max(0.35, length / 420));

// When the head passed a point of the route: the smoothstep of its progress, solved for time.
const passed = (f) => 0.5 - sin(Math.asin(1 - 2 * f) / 3);

export function emberLights({ point, q, t, duration, amount = 1, reward, grains }) {
  const lights = [];
  if (t < 0) return lights;
  const a = point(0), b = point(1),
    length = Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1])),
    reach = reachOf(length),
    size = (reward ? 1 : 0.62 * amount) * reach,
    age = Math.max(0, t - duration),
    on = ease(t, 0, 90);
  const add = (at, height, power, heat, dy = 0) => {
    if (power > 0.004) lights.push([at[0], at[1] + dy, Math.max(4, height), power, heat]);
  };
  const head = point(q);
  add(head, 77 * size, 0.306 * size * on * (1 - ease(age, 60, 420)), 2);
  add(head, 28.8 * size, 1.125 * size * on * (1 - ease(age, 0, 260)), 3);
  if (age > 0) add(point(1), (38.4 + age * 0.176) * size, 1.36 * size * Math.exp(-age / 210), 3);

  // Single sparks light their own spot beside the route.
  const spread = Math.min(1, length / 260),
    span = Math.min(0.63, 338 / length);
  for (let i = 0; i < (reward ? 15 : 3); i++) {
    const [back, side, , , , , near] = grains[i * 5 + 1],
      p = q - back ** 1.38 * span;
    if (p <= 0) continue;
    const flicker = 0.7 + 0.3 * sin(t * 0.03 + i * 2);
    add(point(p), (17 + 11.6 * near) * reach, 0.306 * size * (1 - back * 0.6) * (1 - ease(age, 0, 380)) * flicker,
      back > 0.5 ? 1 : 2, (2 * side - 1) * (3 + (reward ? 25 : 17) * Math.sqrt(back)) * spread);
  }

  // The ground keeps glowing where the head has been and cools from orange to red.
  const steps = reward ? 32 : 4,
    fade = reward ? 1 - ease(age, 900, AFTERGLOW) : 1 - ease(age, 200, 640);
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    if (f > q) break;
    const since = t - duration * passed(f);
    add(point(f), (reward ? 24.1 : 19.3) * reach,
      0.378 * size * ease(f, -0.06, 0.16) * clamp(since / 60) * Math.exp(-since / 1010) * fade,
      since > 900 ? 0 : since > 320 ? 1 : 2);
  }
  return lights;
}
