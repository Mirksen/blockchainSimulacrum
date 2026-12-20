import { brush, clamp, ease, fit, layer, seed, sin } from './sparkCanvas';

const spray = Array.from({ length: 6 }, (_, i) => seed(i, 82));
// A tight braid just behind the tapered SVG line, then a wider scatter.
export function walletTrail(host, ink, index = 0) {
  const reward = ink === undefined;
  const points = spray[(index + Number(!reward)) % spray.length];
  let canvas, palette, box;
  function clear() {
    canvas?.remove();
    canvas = palette = box = null;
  }
  function render(point, q, t, duration, amount = 1) {
    const age = Math.max(0, t - duration),
      visibility = ease(t, -44, 77) * (1 - ease(age, 0, 405));
    if (visibility <= 0.002) {
      clear();
      return;
    }
    if (!canvas) {
      canvas = layer(host, reward ? 'reward' : 'payment');
      palette = brush(canvas.getContext('2d'), ink);
    }
    const { pin, glow, spark } = palette;
    const a = point(0),
      b = point(1),
      mid = point(0.5),
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      length = Math.max(1, Math.hypot(dx, dy));
    const left = Math.floor(Math.min(a[0], b[0], mid[0]) - 62),
      top = Math.floor(Math.min(a[1], b[1], mid[1]) - 72),
      width = Math.ceil(Math.max(a[0], b[0], mid[0]) - left + 62),
      height = Math.ceil(Math.max(a[1], b[1], mid[1]) - top + 72);
    const shape = [left, top, width, height].join();
    if (box !== shape) {
      box = shape;
      canvas.style.cssText = `left:${left}px;top:${top}px;width:${width}px;height:${height}px`;
    }
    fit(canvas, width, height);
    palette.begin();
    const pos = (f) => {
      let [x, y] = point(clamp(f));
      return [x - left, y - top];
    };
    const scale = reward ? 1.13 : Math.min(1.02, amount * 0.92),
      power = reward ? 1 : 0.93,
      spread = Math.min(1, length / 260),
      alpha = visibility * power;
    const life = clamp(t / duration);
    for (let i = 0; i < (reward ? 48 : 31); i++) {
      const [a, b, c, d, , f, , , r] = points[i],
        at = life - 0.31 * a;
      if (at <= 0) continue;
      const u = at * at * (3 - 2 * at),
        offset = (b - 0.5) * Math.sqrt(a) * (reward ? 25 : 17) * spread;
      const strand = (v) => {
        const [x, y] = pos(v);
        return [x + (f - 0.5) * 4 * spread, y + offset];
      };
      const opacity = alpha * (1 - a * 0.57) * (0.81 + 0.19 * sin(11 * d + t * 0.016)) * ease(at, 0, 0.06);
      const tip = strand(u);
      spark(
        tip,
        strand(u - ((2 + 14 * c * c) * scale * spread) / length),
        (0.48 + 1.02 * r * r) * scale,
        opacity,
        i % 5 === 1,
      );
      if (i % 12 === 0) glow(...tip, 4 * scale, opacity * 0.66);
    }
    const tip = pos(q);
    pin(tip, 2.91 * scale, alpha * (1 - ease(age, 0, 240)));
    glow(...tip, scale * 14, alpha * (1 - ease(age, 0, 232)) * 0.71);
    const span = Math.min(0.63, 338 / length),
      drift = age / 405;
    for (let i = 0; i < (reward ? 82 : 55); i++) {
      const [a, b, c, , e, f, k, z, r] = points[i],
        lag = a ** 1.38 * span,
        p = q - lag * (1 - 0.18 * drift);
      if (p < 0) continue;
      const driftY = (2 * b - 1) * (3 + (reward ? 25 : 17) * Math.sqrt(a)) * spread;
      if (Math.abs(driftY) < 6 * spread || i % 3 === 0) continue;
      const at = (v) => {
        const [x, y] = pos(v);
        return [x + (c - 0.5) * 9 * spread, y + driftY + sin(e * 24 + v * 5) * 3 * spread - 11 * drift * z];
      };
      const opacity = alpha * ease(p, 0, 0.045) * (1 - a * 0.54) * (0.81 + 0.19 * sin(17 * f + t * 0.015));
      const px = (3 + 23 * k * k) * scale * (1 - 0.75 * drift) * spread;
      spark(at(p), at(p - px / length), (0.48 + 1.07 * r ** 1.35) * scale, opacity, i % 5 === 0);
    }
  }
  return { render, clear };
}
