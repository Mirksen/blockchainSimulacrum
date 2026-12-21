import { brush, clamp, cos, ease, fit, layer, sin, tau } from './sparkCanvas';
import { sparkReflections } from './sparkReflections';
import { forgeBrush } from './forgeBrush';
import { filings, forgeSparks, position } from './forgeSparks';
import './forge.css';

// A single metal strike. Everything is expressed in lid coordinates; the view may
// scroll during the hit. The burst never targets the ticker.
export function forge(clock, el, index) {
  if (!el || document.hidden || clock.motion.matches) return;
  const w = el.offsetWidth,
    h = el.offsetHeight;
  if (!w || !h) return;
  const s = w / 250,
    px = Math.max(0.78, s),
    W = w * 1.4,
    H = h * 1.03;
  el.dataset.forging = '';
  const canvas = layer(el, 'block'),
    g = fit(canvas, W, H),
    p = brush(g, null);
  const { dot, glow, stroke, light, token } = p,
    mirror = sparkReflections(el, w, h, token);
  const x0 = W / 2,
    y0 = h * 0.35642,
    rx = w * 0.2014,
    ry = w * 0.0997;
  const circle = (f, r = 1) => [x0 + cos(tau * f) * rx * r, y0 + sin(tau * f) * ry * r];
  const white = token('forge-white'),
    gold = token('forge-gold'),
    red = token('forge-red'),
    amber = token('forge-amber');
  // The disk's landing frame at 545 ms is the time origin for the shower.
  const fall = el
    .querySelector('.block-stamp')
    ?.getAnimations?.()
    .find((a) => a.animationName === 'steel-drop');
  const strike = performance.now() + 545;
  const sparks = forgeSparks(index, w, h, circle);
  const fleck = forgeBrush(g, p, px);

  // A pair of smaller grains glances off the cover. Falling metal misses the cover entirely.
  function scatter({ origin, vx, end, size, l, n }, i, elapsed, fade) {
    const age = elapsed / (170 + 145 * l);
    if (age >= 1) return;
    const energy = 0.49 * (1 - ease(age, 0.04, 0.94)) * fade;
    for (let j = 0; j < 2; j++) {
      const dx = (j ? 1 : -1) * (7 + 24 * filings[i + j][1]) * s;
      const up = (3 + filings[i + j][3] * 13) * s;
      const x = origin[0] + vx + dx * age;
      const y = origin[1] + end - up * 4 * age * (1 - age) + age * 5 * s;
      fleck(x, y, x - dx * 0.105, y + up * 0.35 * (1 - 2 * age), (0.42 + 0.23 * n) * px, energy, 0.96 - age * 0.65, j === 0);
      if (j === 0) mirror.hit(x, y, energy * 0.92, size * 0.6, true, false, i);
    }
  }

  function drawSparks(t) {
    const cooling = 1 - ease(t, 1260, 1450);
    for (let i = 0; i < sparks.length; i++) {
      const spark = sparks[i];
      const { heavy, large, fine, lag, life, drop, size, gain, exposure, k, l, n } = spark;
      const a = (t - lag) / life;
      if (a <= 0 || a > (heavy ? 1.5 : 1)) continue;
      const [x, y] = position(spark, a);
      const bounds =
        ease(Math.min(x, W - x), 3 * s, 26 * s) * ease(y, 13 * s, 27 * s) * (1 - ease(y, 0.72 * H, 0.896 * H));
      const fade = heavy ? 1 - ease(a, drop ? 1.17 : 0.85, 1.47) : 1 - ease(a, fine ? 0.27 : 0.49, 1);
      const alpha =
        fade *
        ease(a, 0, 0.052) *
        bounds *
        (0.76 + 0.24 * cos(41 * k + t * (0.014 + 0.009 * l))) *
        cooling;
      if (alpha < 0.024) continue;
      const roll = 0.5 + 0.5 * cos(31 * k + (17 + n * 19) * a);
      const width = Math.max(0.38 * px, size * 0.78 * (large ? 0.95 : 1) * (0.87 + 0.24 * roll) *
        (1 - 0.20 * ease(a, 0.6, 1.35))) * (light ? 1.09 : 1);
      const bright = alpha * gain * 1.26 * (fine ? 0.83 : 1) * (large ? 1.13 : 1) * (0.93 + 0.07 * roll);
      const temp = clamp(1.18 - 0.88 * a + 0.09 * k);
      const heat = clamp(temp + (large ? 0.06 : 0) + 0.08 * (l - 0.5));
      const span = exposure * (0.78 + 0.22 * Math.min(a, 1)) / life;
      const [tx, ty] = position(spark, a - span);
      if (large && a <= 1 && a > 0.03) {
        // Fit a faint curved strand through the midpoint of the longer exposure.
        const [bx, by] = position(spark, a - span * 1.57);
        const [cx, cy] = position(spark, a - span * 0.785);
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(2 * cx - (x + bx) / 2, 2 * cy - (y + by) / 2, bx, by);
        g.lineWidth = width * 0.67;
        g.strokeStyle = amber;
        g.globalAlpha = clamp(bright * 0.16);
        g.stroke();
      }
      fleck(x, y, tx, ty, width, bright, heat, large);
      if (large) {
        const split = ease(a, 0.09, 0.38) * (1 - ease(a, 0.55, 1.08));
        const ox = x + split * (3 + 7 * n) * s, oy = y - split * 6 * l * s;
        fleck(ox, oy, ox - (x - tx) * 0.31, oy - (y - ty) * 0.31, Math.max(0.26 * px, width * 0.52),
          bright * split * 0.81, heat * 0.76, false);
      }
      if (large || (!fine && i % 5 === 0)) {
        mirror.hit(x, y, bright * 1.21 * (heavy ? 1 : 0.43), size, a > 0.5, large, i);
      }
      if (heavy && !drop && a > 0.97) scatter(spark, i, (a - 0.97) * life, 1 - ease(t, 1250, 1440));
    }
  }

  function draw(now) {
    const t = fall && fall.currentTime != null ? fall.currentTime - 545 : now - strike;
    if (t >= 1450 || !el.isConnected || !el.hasAttribute('data-forging')) return false;
    if (t < 0) return;
    g.clearRect(0, 0, W, H);
    p.begin();
    mirror.frame();
    const impact = ease(t, 0, 38) * (1 - ease(t, 57, 255)),
      heat = ease(t, 0, 52) * (1 - ease(t, 226, 1370)),
      hot = ease(t, 0, 43) * (1 - ease(t, 116, 655));
    // Heating is confined to the annulus. The fingerprint and display stay legible.
    stroke(circle, 0, 1, 18 * s, 0.045 * heat, red, 84);
    stroke(circle, 0, 1, 8 * s, 0.28 * heat, amber, 84);
    stroke(circle, 0, 1, 3.8 * px, heat, light ? red : gold, 84);
    stroke(circle, 0, 1, 1.85 * px, Math.min(1, hot + 0.34 * heat), white, 84);
    glow(x0, y0, 138 * s, impact * 0.42, 11 * s);
    // A low ring of pressure breaks into arcs, rather than a second full flash.
    const wave = clamp(t / 395),
      rad = 1 + 1.23 * (1 - (1 - wave) ** 2.1);
    if (wave < 1)
      for (let j = 0; j < 6; j++) {
        const at = j / 6 + 0.012 * wave,
          arc = (f) => circle(f, rad),
          a = (1 - wave) ** 1.4 * impact;
        stroke(arc, at, at + 0.15 - 0.08 * wave, 6 * s, a * 0.36, amber, 18);
        stroke(arc, at, at + 0.15 - 0.08 * wave, 1.7 * px, a, white, 18);
      }
    drawSparks(t);
    // Small, slow pieces of scale on the hot bevel outlive the fast flight.
    for (let i = 0; i < 56; i++) {
      const [a, b, c, d, e] = filings[i],
        u = clamp((t - 250 * d - 180) / (400 + b * 675)),
        alpha = sin(u * Math.PI) ** 0.8;
      if (alpha < 0.02) continue;
      const [x, y] = circle(a + 0.023 * u, 1.04 + c * 0.38);
      glow(x, y, s * (4 + 4 * d), alpha * 0.79);
      dot(x, y, px * (0.54 + 0.81 * e), u < 0.5 ? gold : red, alpha);
    }
  }
  // The clock owns canvas cleanup (including visibility and reduced motion).
  // Keep the landed CSS state until React clears is-found, or the fallback seal would drop again.
  clock.add(draw, () => {
    canvas.remove();
    mirror.stop();
  });
  return () => {
    delete el.dataset.forging;
  };
}
