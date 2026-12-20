import { brush, clamp, cos, ease, fit, layer, lerp, seed, sin, tau } from './sparkCanvas';
import { sparkReflections } from './sparkReflections';
import './forge.css';

// A single metal strike. Everything is expressed in lid coordinates; the view may
// scroll during the hit. The burst never targets the ticker.
const filings = seed(91, 468);
export function forge(clock, el) {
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
  const sparks = filings.map(([a, b, c, d, e, k, l, m, n], i) => {
    // Tangential jets of scale shear off the lip; a slower layer breaks into coals.
    const flank = i % 5 < 3,
      side = i % 2 ? 1 : -1,
      heavy = i % 11 === 0,
      fine = i % 3 === 0 && !heavy;
    const angle = flank ? (side < 0 ? Math.PI : 0) + (a - 0.54) * 1.95 : a * tau;
    const origin = circle(angle / tau, 0.83 + 0.17 * l),
      dir = cos(angle);
    const lag = i % 7 === 0 ? 153 + 198 * d : 9 + 172 * d * d,
      life = (heavy ? 650 : 398) + 348 * e;
    const rise = Math.min(
      (origin[1] / s - 15) * (0.79 + 0.21 * k),
      (flank ? 10 + 54 * c * c : 17 + 62 * c) * (0.91 + 0.15 * n),
    );
    const reach = (flank ? 46 + 84 * b : 13 + 69 * b) * (heavy ? 1.13 : 1),
      vx = (dir * reach + (k - 0.5) * 16) * s;
    const end = (sin(angle) * 18 + (flank ? 12 : 15) * l) * s;
    const size = (fine ? 0.42 + 0.52 * m : heavy ? 1.24 + 0.84 * m : 0.65 + 0.78 * m * m) * px;
    return { origin, heavy, fine, lag, life, rise: rise * s, vx, end, size, k, l, n };
  });
  function ember(x, y, u, v, r, alpha, heat, hot) {
    if (alpha < 0.025) return;
    const len = Math.max(0.1, Math.hypot(x - u, y - v)),
      nx = (r * (y - v)) / len,
      ny = (r * (u - x)) / len;
    if (hot || r > 0.94 * px) glow(x, y, (hot ? 8 : 5.7) * r, alpha * (0.48 + 0.38 * heat));
    // Hot white cutting edge over the orange, cooling outer wedge.
    g.beginPath();
    g.moveTo(u, v);
    g.lineTo(x + nx, y + ny);
    g.lineTo(x - nx, y - ny);
    g.closePath();
    g.fillStyle = heat > 0.61 && !light ? amber : red;
    g.globalAlpha = clamp(alpha);
    g.fill();
    if (heat > 0.38 && len > 1.3) {
      g.lineWidth = r * (hot ? 1.15 : 0.8);
      g.strokeStyle = light ? (hot ? gold : amber) : heat > 0.79 ? white : gold;
      g.globalAlpha = clamp(alpha * heat);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(lerp(x, u, 0.74 * heat), lerp(y, v, 0.74 * heat));
      g.stroke();
    }
    dot(x, y, r, light ? (heat > 0.72 ? amber : red) : heat > 0.5 ? gold : red, alpha);
    if (hot) dot(x, y, r * 0.79, white, alpha * heat);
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
    // Drag bends the brighter jets. Heavier droplets glance off the cover once.
    for (let i = 0; i < sparks.length; i++) {
      const { origin, heavy, fine, lag, life, rise, vx, end, size, k, l, n } = sparks[i];
      const a = (t - lag) / life;
      if (a <= 0 || a > 1.5) continue;
      const bounce = a > 1;
      if (bounce && !heavy) continue;
      const u = Math.min(a, 1),
        rebound = clamp((a - 1) / 0.47),
        drag = u * (2 - u),
        x = origin[0] + vx * (drag + 0.105 * rebound);
      const airborne = Math.abs(origin[0] + vx - x0) > 0.335 * w;
      const dropping = heavy && airborne,
        tail = clamp((a - 0.79) / 0.64);
      const y =
        origin[1] -
        4 * rise * u * (1 - u) +
        end * u +
        (dropping
          ? h * (0.36 + 0.2 * k) * tail * tail
          : airborne
            ? rebound * (rise + 20 * s)
            : -4 * rise * 0.21 * rebound * (1 - rebound));
      const bounds =
        ease(Math.min(x, W - x), 3 * s, 26 * s) * ease(y, 13 * s, 27 * s) * (1 - ease(y, 0.72 * H, 0.896 * H));
      const fade = heavy ? 1 - ease(a, dropping ? 1.17 : 0.85, 1.47) : 1 - ease(a, fine ? 0.27 : 0.49, 1);
      const alpha =
        fade *
        ease(a, 0, 0.052) *
        bounds *
        (0.76 + 0.24 * cos(41 * k + t * (0.014 + 0.009 * l))) *
        (1 - ease(t, 1260, 1450));
      if (alpha < 0.024) continue;
      const streak = (fine ? 0.026 : heavy ? 0.132 : 0.073) * (0.54 + 1.17 * n) * (1 - 0.59 * u),
        q = Math.max(0, u - streak);
      const hx = bounce ? x - vx * 0.023 : origin[0] + vx * q * (2 - q),
        hy = bounce
          ? y + (airborne ? -rise * 0.11 : rise * 0.15 * (1 - 2 * rebound))
          : origin[1] - rise * 4 * q * (1 - q) + end * q;
      const temp = clamp(1.18 - 0.88 * a + 0.09 * k);
      ember(x, y, hx, dropping && bounce ? y - tail * 14 * s : hy, size, alpha, temp, heavy || i % 8 === 2);
      if (heavy && alpha > 0.25) {
        glow(x, y, 10 * size, alpha * 0.68, 1.3 * size);
        if (u > 0.26) dot(lerp(x, hx, 0.67), lerp(y, hy, 0.67), size * 0.6, white, alpha * 0.67);
      }
      if (heavy || i % 13 === 0) mirror.hit(x, y, alpha, size, u > 0.5, heavy, i);
    }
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
