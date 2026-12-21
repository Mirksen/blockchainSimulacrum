import { clamp, ease, lerp, tau } from './sparkCanvas';

// Bake the tapered exposure and its hot, round end once per theme, not per spark.
const palettes = new Map();
function texture(width, height, sample) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  const image = g.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, alpha] = sample((x + 0.5) / width, (y + 0.5) / height);
      image.data.set([r, g, b, 255 * alpha], 4 * (y * width + x));
    }
  }
  g.putImageData(image, 0, 0);
  return canvas;
}

function palette(light, token) {
  if (palettes.has(light)) return palettes.get(light);
  // The forge tokens are six-digit sRGB colours in both themes.
  const channels = (name) => token(name).slice(1).match(/../g).map((hex) => parseInt(hex, 16));
  const stops = ['forge-red', 'forge-amber', 'forge-gold', 'forge-white'].map(channels);
  const spill = channels('forge-spill');
  function color(heat) {
    const v = clamp(heat) * 2.999; // Stay inside the three interpolation intervals.
    const i = Math.floor(v);
    return stops[i].map((c, channel) => lerp(c, stops[i + 1][channel], v - i));
  }
  const bands = Array.from({ length: 8 }, (_, band) => {
    const heat = band / 7;
    const trail = texture(192, 32, (x, y) => {
      const d = (Math.abs(2 * y - 1) * 2) / (0.18 + 0.82 * Math.sqrt(x));
      const core = Math.exp(-d * d * 3.1);
      const temp = heat * (0.095 + x ** 1.8 * 0.65 + core * 0.32) - 0.12 * d - (light ? 0.175 : 0);
      return [...color(temp), x ** 0.59 * (0.71 * Math.exp(-d * d * 1.22) + core * 0.59)];
    });
    const tip = texture(32, 32, (x, y) => {
      const d = Math.hypot((x - 0.5) * 3.2, (y - 0.5) * 3.2);
      return [...color(heat * 1.22 - 0.49 * d - (light ? 0.14 : 0)), 1 - ease(d, 0.36, 1.25)];
    });
    return { trail, tip };
  });
  const halo = texture(64, 64, (x, y) => [...spill, (1 - clamp(Math.hypot(x - 0.5, y - 0.5) * 2)) ** 3.1]);
  const result = { bands, halo };
  palettes.set(light, result);
  return result;
}

export function forgeBrush(g, { light, token }, px) {
  const { bands, halo } = palette(light, token);
  const white = token('forge-white'), gold = token('forge-gold');
  return function fleck(x, y, backX, backY, r, energy, heat, large) {
    if (energy < 0.019) return;
    const dx = x - backX, dy = y - backY;
    const length = Math.max(2.2 * r, Math.hypot(dx, dy));
    const { trail, tip } = bands[Math.round(heat * (bands.length - 1))];
    g.save();
    g.translate(x, y);
    g.rotate(Math.atan2(dy, dx));
    if (large || r > 0.52 * px) {
      g.globalAlpha = clamp(energy * (large ? 0.85 : 0.54) * (0.38 + 0.62 * heat) * (light ? 0.67 : 1));
      const radius = (large ? 9 : 6.7) * r;
      g.drawImage(halo, -length * 0.1 - radius, -radius * 0.85, radius * 2, radius * 1.7);
    }
    g.globalAlpha = clamp(energy * (light ? 1.14 : 1.04));
    g.drawImage(trail, -length, -r * 2, length, 4 * r);
    g.drawImage(tip, -1.79 * r, -1.79 * r, 3.58 * r, 3.58 * r);
    if (!light && heat > 0.44) {
      g.fillStyle = heat > 0.8 ? white : gold;
      g.globalAlpha = clamp(energy * heat * 0.68);
      g.beginPath();
      g.ellipse(-length * 0.18, 0, length * 0.23, r * 0.43, 0, 0, tau);
      g.fill();
    }
    if (large) {
      g.globalAlpha = clamp(energy * heat * 0.84);
      g.fillStyle = white;
      g.beginPath();
      g.ellipse(-r * 0.36, 0, r * 0.89, r * 0.39, 0, 0, tau);
      g.fill();
    }
    g.restore();
  };
}
