// Luminous sparks: a white-hot core, a coloured halo and a tail that cools as it falls behind.
const HEAT = ['ember-ash', 'ember-red', 'ember-orange', 'ember-gold', 'ember-pale'];
const palettes = new Map();
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const paint = (c, alpha) => `color(srgb ${c.join(' ')} / ${alpha})`;

// Any CSS colour as red, green and blue from 0 to 1.
function channels(color) {
  const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  g.fillStyle = color;
  g.fillRect(0, 0, 1, 1);
  return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255);
}
function stamp(stops) {
  const el = document.createElement('canvas');
  el.width = el.height = 128;
  const g = el.getContext('2d'),
    fill = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, color, alpha] of stops) fill.addColorStop(at, paint(color, alpha));
  g.fillStyle = fill;
  g.fillRect(0, 0, 128, 128);
  return el;
}
// Light falls off with the square of the distance and reaches zero at the rim.
const falloff = (x) => ((1 / (1 + 22 * x * x) - 1 / 23) * 23) / 22;

// Baked once per colour and theme, not per spark. No ink means the orange reward.
export function emberPalette(ink) {
  const light = document.documentElement.dataset.theme === 'light';
  const key = (ink ?? 'reward') + light;
  if (palettes.has(key)) return palettes.get(key);
  const css = getComputedStyle(document.documentElement);
  const token = (name) => channels(css.getPropertyValue('--' + name).trim());
  const white = token('ember-white');
  let levels;
  if (ink) {
    // The light a wallet throws is purer than its pastel tile.
    const own = channels(ink), peak = Math.max(0.01, ...own);
    const pure = own.map((v) => (v / peak) ** 2.1);
    levels = HEAT.map((_, i) => mix(pure, own, i / 4));
  } else levels = HEAT.map(token);
  const palette = {
    light,
    halo: levels.map((c) => stamp(Array.from({ length: 13 }, (_, i) => [i / 12, c, falloff(i / 12).toFixed(4)]))),
    body: levels.map((c, i) => {
      const hot = light ? c : mix(c, white, 0.35 + i * 0.15);
      return stamp([[0, hot, 1], [0.28, hot, 0.95], [0.52, c, 0.62], [0.78, c, 0.16], [1, c, 0]]);
    }),
    core: stamp([
      [0, light ? mix(levels[2], [1, 1, 1], 0.3) : white, 1],
      [0.34, light ? levels[2] : white, 0.97],
      [0.62, levels[4], 0.4],
      [1, levels[3], 0],
    ]),
    cast: levels.map((c) => c.map((v) => v ** 1.3)),
  };
  palettes.set(key, palette);
  return palette;
}

export function emberBrush(g, { light, halo, body, core }) {
  const dim = light ? 0.42 : 1;
  function put(image, x, y, rx, ry, alpha) {
    if (alpha < 0.005) return;
    g.globalAlpha = Math.min(1, alpha);
    g.drawImage(image, x - rx, y - ry, 2 * rx, 2 * ry);
  }
  function along(x, y, angle, draw) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    draw();
    g.restore();
  }
  return {
    begin() { g.globalCompositeOperation = light ? 'source-over' : 'lighter'; },
    spark([x, y], [u, v], r, alpha, heat) {
      const i = Math.round(Math.min(1, Math.max(0, heat)) * 4),
        length = Math.hypot(x - u, y - v);
      put(halo[i], x, y, r * 13, r * 13, alpha * 0.5 * dim);
      along(x, y, Math.atan2(y - v, x - u), () => put(body[i], -length / 2, 0, length / 2 + r * 2.2, r * 1.7, alpha));
      if (heat > 0.3) put(core, x, y, r * 1.9, r * 1.9, alpha * Math.min(1, heat * 1.5));
    },
    head([x, y], angle, r, alpha) {
      put(halo[1], x, y, r * 30, r * 30, alpha * 0.42 * dim);
      put(halo[2], x, y, r * 14, r * 14, alpha * 0.85 * dim);
      along(x, y, angle, () => put(halo[3], -r * 5, 0, r * 22, r * 2.6, alpha * 0.85 * dim));
      put(body[4], x, y, r * 3, r * 3, alpha);
      put(core, x, y, r * 2.3, r * 2.3, alpha);
    },
  };
}
