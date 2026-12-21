import { clamp, cos, ease, fit, sin } from './sparkCanvas';

// Small reflected images of the flying metal, projected onto Polar's actual WebP
// masks. No travelling spotlight: a surface has no light without a nearby spark.
export function sparkReflections(el, w, h, token) {
  const slate = document.documentElement.dataset.theme === 'light';
  const band = el.closest('.chain-band'),
    all = [...band.querySelectorAll('.block-assembly')],
    at = all.indexOf(el),
    layers = [];
  function coat(parent, surface, mask) {
    const c = document.createElement('canvas');
    c.className = 'forge-reflection';
    c.dataset.surface = surface;
    c.setAttribute('aria-hidden', 'true');
    c.style.maskImage = mask || getComputedStyle(parent).backgroundImage;
    parent.append(c);
    const g = fit(c, w, h);
    layers.push({ c, g });
    return g;
  }
  const lid = coat(el.querySelector('.block-lid'), 'lid'),
    foot = coat(el.querySelector('.block-base'), 'lower');
  const sides = [-1, 1].map((sign) => {
    const tile = all[at + sign];
    if (!tile) return null;
    const mask = ['.block-base', '.block-lid']
      .map((sel) => getComputedStyle(tile.querySelector(sel)).backgroundImage)
      .join(',');
    const g = coat(tile, 'edge', mask);
    return { tile, g, dx: 0, dy: 0 };
  });
  function stamp(color) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d'),
      grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [r, a] of [
      [0, 1],
      [0.18, 0.83],
      [0.4, 0.47],
      [0.69, 0.13],
      [1, 0],
    ])
      grad.addColorStop(r, `color-mix(in srgb, ${color} ${a * 100}%, transparent)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return c;
  }
  const spill = stamp(token('forge-spill')),
    warm = stamp(token('forge-warm')),
    core = stamp(token('forge-core'));
  // Normalised object space. Match each bevel's tangent and keep light off the OLED.
  function pool(g, x, y, angle, strength, width, deep) {
    if (strength < 0.032) return;
    g.save();
    g.translate(x * w, y * h);
    g.rotate(angle);
    g.scale((w / 250) * width, (h / 250) * width);
    function spot(img, rx, ry, p) {
      g.globalAlpha = clamp(strength * p);
      g.drawImage(img, -rx, -ry, rx * 2, ry * 2);
    }
    // A thin specular line inside the wider warm image, stretched along the bevel.
    const flank = deep && Math.abs(angle) > 1;
    const length = (deep ? 6.2 : 3.85) * 1.32 * (flank ? 1.26 : 1);
    strength *= g !== lid && g !== foot ? 1.67 : deep ? 0.89 : 0.82;
    spot(spill, length * 2.55, (deep ? 6.6 : 4.6) * (slate ? 1.15 : 1), slate ? 0.51 : 0.44);
    spot(warm, length * 1.18, deep ? 2.1 : 1.69, 0.75);
    spot(core, length, deep ? 0.77 : 0.68, 1.14);
    if (deep) {
      g.translate(0, 1.77);
      spot(warm, length * 0.64, 0.6, 0.54);
    }
    g.restore();
  }
  function frame() {
    for (const { g } of layers) {
      g.clearRect(0, 0, w, h);
      g.globalCompositeOperation = 'source-over';
    }
    const center = el.getBoundingClientRect();
    for (const n of sides)
      if (n) {
        const r = n.tile.getBoundingClientRect();
        n.dx = (r.left - center.left) / center.width;
        n.dy = (r.top - center.top) / center.height;
      }
  }
  function hit(tx, ty, a, r, fall, heavy, idx) {
    const x = tx / w - 0.2,
      y = ty / h - 0.09,
      side = x < 0.5 ? -1 : 1,
      dx = x - 0.5,
      dy = y - 0.26642;
    const power = a * (heavy ? 1.24 : 0.68) * (slate ? 1.12 : 1) * (fall ? 0.99 : 0.74),
      width = Math.min(1.32, 0.54 + (r / (w / 250)) * 0.34);
    // Oblique incidence across the upper surface: compress the vertical component.
    // The highlight leaves the bezel as the chip rises and meets the chip on descent.
    if (y < 0.46 && Math.abs(dx) < 0.54) {
      const theta = Math.atan2(dy * 1.72, dx),
        ax = cos(theta),
        ay = sin(theta),
        d = Math.hypot(dx, dy * 1.72);
      const rad = Math.min(0.399, 0.229 + Math.max(0, d - 0.2) * 0.61),
        px = 0.5 + ax * rad,
        py = 0.26642 + ay * rad * 0.46;
      const fade = ease(d, 0.185, 0.25) * (1 - ease(d, 0.39, 0.61)) * (1 - ease(y, 0.355, 0.46));
      pool(lid, px, py, 0.127 + ax * ay * 0.3, power * fade, width, false);
    }
    // Grazing glints on the two slanted front edges are only bright at contact.
    const front = 0.438 + (x - 0.448) * 0.128;
    if (x > 0.11 && x < 0.755 && y > 0.21) {
      const contact = 1 - ease(Math.abs(y - front), 0.015, 0.19);
      pool(lid, x, front, 0.128, power * contact, width, true);
      if (y > 0.41)
        pool(
          foot,
          x,
          0.571 + (x - 0.448) * 0.128,
          0.128,
          power * (1 - ease(Math.abs(y - 0.56), 0.03, 0.15)),
          width,
          true,
        );
    }
    const sx = side < 0 ? 0.117 : 0.753,
      top = side < 0 ? 0.39 : 0.47;
    if (y > 0.17) {
      const gap = Math.abs(x - sx),
        dist = 1 - ease(gap, 0.025, 0.291),
        f = ease(y, 0.17, top);
      // Catch individual shots on the swept side of the lid, then step onto the case.
      const u = side < 0 ? 0.114 + Math.max(0, 0.37 - y) * 0.51 : 0.743 + Math.max(0, 0.46 - y) * 0.5;
      const edge = power * (1 - ease(Math.abs(x - u), 0.02, 0.224)) * (1 - ease(y, top + 0.015, top + 0.12));
      pool(lid, u, Math.min(top, y), -1.11, edge, width, true);
      if (fall || y > top) {
        const v = y + 0.022 + (0.038 + (0.034 * (idx % 7)) / 6) * f;
        const weight = power * dist * ease(v, top + 0.03, top + 0.13) * (1 - ease(v, 0.8, 0.91));
        const lowerX = side < 0 ? 0.116 : 0.741 + 0.075 * clamp((x - 0.72) * 4);
        pool(foot, lowerX, v, 1.56, weight * (side < 0 ? 0.94 : 1.16), width * 0.77, true);
        if (side > 0 && weight > 0.1 && idx % 2 === 0)
          pool(foot, lowerX + 0.043, v - 0.054, 1.53, weight * 0.52, 0.59 * width, true);
      }
    }
    const n = sides[side < 0 ? 0 : 1];
    if (!n || !heavy) return;
    const nx = x - n.dx,
      ny = y - n.dy;
    const lip = side < 0 ? 0.742 + 0.5 * Math.max(0, 0.46 - ny) : 0.116 + 0.49 * Math.max(0, 0.38 - ny);
    const strength =
      power *
      0.69 *
      (1 - ease(Math.abs(nx - lip), 0.04, 0.49)) *
      ease(ny, 0.075, 0.22) *
      (1 - ease(ny, 0.77, 0.91));
    pool(n.g, lip, ny, ny > 0.47 ? 1.56 : -1.12, strength, width, true);
  }
  return { frame, hit, stop: () => layers.forEach(({ c }) => c.remove()) };
}
