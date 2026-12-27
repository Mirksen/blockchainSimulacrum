// Time-based, deterministic strokes. The ring straddles the housing, so its
// front edge and the lightning need a second drawing surface above the block.
export const LAND = 536;
export const END = 860;
const TAU = Math.PI * 2;
const wave = n => Math.sin(n * 51.913 + Math.sin(n * 7.43) * 11.72);
const clamp = t => Math.max(0, Math.min(1, t));

export function smooth(start, end, t) {
  const x = clamp((t - start) / (end - start));
  return x * x * (3 - 2 * x);
}

const pulse = (start, peak, end, t) => smooth(start, peak, t) * (1 - smooth(peak, end, t));

// Anticipation, acceleration through the ring, a short brake, then contact.
// The trails sample this very same path at earlier times.
export function flightPath(source, goal, exit) {
  const x = source.left + source.width / 2, y = source.top + source.height / 2;
  const dx = goal.left + goal.width / 2 - x, dy = goal.top + goal.height / 2 - y;
  const ratio = goal.width / source.width;
  const narrow = innerWidth < 600;
  return t => {
    const travel = .35 * smooth(128, LAND, t) + .65 * smooth(217, LAND - 55, t);
    const tension = pulse(0, 173, 386, t);
    const speed = pulse(166, 329, LAND, t);
    const impact = exit ? 0 : pulse(LAND - 50, LAND + 16, LAND + 120, t);
    const shrink = exit ? 1 - .97 * smooth(302, LAND - 12, t) : 1;
    const lift = (narrow ? .32 : .47) * (speed * .58 + tension * .27);
    return {
      x: x + dx * travel + tension * (narrow ? 12 : 26),
      y: y + dy * travel + goal.width * (.016 * impact - lift),
      scale: (1 + (ratio - 1) * travel) * (1 + .042 * tension - .15 * speed - .022 * impact) * shrink,
      angle: tension * 4 - speed * 7
    };
  };
}

// Sample the desk once on entry. The amber conductor stays warm in both
// themes, while the flare at the base follows the housing.
export function energyPalette(shell, light) {
  const style = getComputedStyle(shell);
  const token = name => style.getPropertyValue('--' + name).trim();
  const white = token('ember-white');
  const amber = { tint: token('lamp-halo'), core: token('forge-mark'), white };
  const blue = { tint: token('warp'), core: token('warp-core'), white };
  return {
    amber, blue, spark: light ? blue : amber,
    ray: `color-mix(in srgb, ${blue.tint} 48%, ${light ? token('warp-deep') : blue.core})`,
    well: light ? token('warp-deep') : token('polar-night'),
    shadow: token('polar-ink'), charge: token('lamp-flash')
  };
}

function halo(c, x, y, rx, ry, color, opacity, falloff = .4) {
  if (opacity < .005) return;
  c.save();
  c.translate(x, y);
  c.scale(rx, ry);
  const gradient = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, color);
  gradient.addColorStop(.4, `color-mix(in srgb, ${color} ${falloff * 100}%, transparent)`);
  // Keep the hue of these six-digit tokens even at zero opacity.
  // Interpolating to transparent black leaves a grey rim on the light desk.
  gradient.addColorStop(1, color + '00');
  c.globalAlpha = clamp(opacity);
  c.fillStyle = gradient;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

function trace(c, path, color, size, alpha) {
  if (alpha <= 0) return;
  c.globalAlpha = clamp(alpha);
  c.lineWidth = size;
  c.strokeStyle = color;
  c.stroke(path);
  c.globalAlpha = 1;
}

function filament(c, path, p, width, { tint, core, white }) {
  trace(c, path, tint, width * 10, .065 * p);
  trace(c, path, tint, width * 5.2, .15 * p);
  trace(c, path, tint, width * 2.7, .45 * p);
  trace(c, path, core, width * 1.6, .88 * p);
  trace(c, path, white, width * .82, p);
}

function flare(c, x, y, size, p, { tint, white }) {
  if (p < .005) return;
  halo(c, x, y, size, size, tint, .6 * p, .26);
  c.save();
  c.translate(x, y);
  c.rotate(-.08);
  halo(c, 0, 0, size * 1.4, size * .08, tint, .98 * p);
  halo(c, 0, 0, size * .62, size * .04, white, p);
  halo(c, 0, 0, size * .032, size * .28, white, p * .83);
  halo(c, 0, 0, size * .15, size * .15, white, p);
  c.restore();
}

// Large bends stay in place while the fine branches crawl along the arc.
function bolt(c, ink, x, y, endX, endY, p, seed, ms, width, branch = true) {
  if (p < .02) return;
  const dx = endX - x, dy = endY - y;
  const distance = Math.hypot(dx, dy);
  if (distance < 5) return;
  // On wide desks the conductor can span a dozen controls. Keep the
  // forks near the path even when the ring is at the far edge.
  const spread = Math.min(1, 320 / distance);
  const count = branch ? 30 : 14;
  const path = new Path2D();
  path.moveTo(x, y);
  for (let i = 1; i <= count; i++) {
    const t = i / count, envelope = spread * Math.sin(Math.PI * t), k = seed + i / 3;
    const bend = envelope * (wave(seed + Math.floor(i / 4)) * .039 + wave(k) * .048 +
      Math.sin(ms * .026 + 4 * k) * .043 + Math.cos(ms * .012 + seed + 8 * t) * .103);
    const along = t + envelope * wave(i * 3 + seed) * .023;
    const a = x + dx * along - dy * bend, b = y + dy * along + dx * bend;
    path.lineTo(a, b);
    if (branch && i >= 6 && i <= 21 && i % 5 === 1) {
      const side = spread * (i % 2 ? 1 : -1) * (.11 + .12 * Math.abs(wave(seed + i - 1)));
      bolt(c, ink, a, b, a + dx * .13 * spread - side * dy, b + dy * .13 * spread + side * dx,
        p * (.57 + .24 * Math.sin(ms * .016 + i - 1)), i - 1 + seed, ms, width * .51, false);
    }
  }
  filament(c, path, p, width, ink);
}

const TILT = -.42;
const DEPTH = .64;

function ring(c, ink, x, y, radius, p, t, front) {
  if (p <= .01) return;
  c.save();
  c.translate(x, y);
  c.rotate(TILT);
  c.scale(1, DEPTH);
  const start = front ? 0 : Math.PI;
  const path = new Path2D();
  path.arc(0, 0, radius, start, start + Math.PI);
  filament(c, path, p * .62, Math.max(1, radius * .012), ink);
  for (let i = 0; i < 19; i++) {
    const k = i * 7.35, r = radius * (1 + .088 * wave(k));
    const from = (t * (.004 + .001 * wave(i)) + i * 2.8) % TAU;
    const length = .16 + .75 * Math.abs(wave(k * 2));
    for (const base of [from, from - TAU]) {
      const a = Math.max(start, base), b = Math.min(start + Math.PI, base + length);
      if (a >= b) continue;
      const arc = new Path2D();
      arc.arc(0, 0, r, a, b);
      filament(c, arc, p * (.58 + .34 * wave(k)), radius * (.006 + .008 * Math.abs(wave(i))), ink);
    }
  }
  c.restore();
}

function warp(c, front, frame, flight, colors, t) {
  const { tx, ty, d, k, width } = frame;
  const tunnel = pulse(44, 211, LAND + 148, t);
  if (!tunnel) return;
  const speed = pulse(211, 385, LAND + 10, t);
  const close = frame.exit ? smooth(406, LAND + 90, t) : 0;
  const r = d * (.38 + .31 * smooth(38, 255, t) + .12 * smooth(LAND - 50, END, t)) * (1 - .97 * close);
  const x = tx + .04 * d, y = ty - .03 * d;
  halo(c, x, y, r * 1.35, r * 1.25, colors.well, tunnel * .78, .8);
  const through = smooth(LAND - 130, LAND + 15, t);
  ring(c, colors.blue, x, y, r, tunnel, t, false);
  ring(c, colors.blue, x, y, r * .83, tunnel * .55, t + 40, false);
  ring(front, colors.blue, x, y, r, tunnel * (1 - through), t, true);
  ring(c, colors.blue, x, y, r, tunnel * through, t, true);
  if (!speed) return;
  c.save();
  c.translate(x, y);
  c.rotate(TILT);
  for (let i = 0; i < 60; i++) {
    const n = (t / 500 + i * .618) % 1, angle = i * 2.4 + n * .4;
    const length = r * (.08 + .43 * Math.abs(wave(i))) * speed;
    const dx = Math.cos(angle), dy = Math.sin(angle) * DEPTH;
    const dist = r * (1.02 + .62 * (1 - n));
    const ray = new Path2D();
    ray.moveTo(dist * dx, dist * dy);
    ray.lineTo((dist + length) * dx, (dist + length) * dy);
    trace(c, ray, i % 4 ? colors.ray : colors.blue.white, k * (1.5 + wave(i)), Math.sin(Math.PI * n) * tunnel * .74);
  }
  c.restore();
  for (let i = 0; i < 24; i++) {
    const angle = i * 2.4, radius = width * (.35 + .095 * wave(i));
    const path = new Path2D();
    for (let j = 0; j <= 9; j++) {
      const prev = flight(t - j * (14 + wave(i) * 5));
      path.lineTo(prev.x + Math.cos(angle) * prev.scale * radius, prev.y + Math.sin(angle) * prev.scale * radius);
    }
    trace(c, path, i % 4 ? colors.ray : colors.blue.white, k * (2 + wave(i)), speed * .6);
  }
}

function impact(back, front, { tx, ty, d, k }, t, ink, strength) {
  const touch = clamp((t - LAND + 12) / (END - LAND + 12));
  if (!touch) return;
  const radius = d * (.24 + .52 * (1 - (1 - touch) ** 2));
  const ripple = new Path2D();
  ripple.ellipse(tx, ty + .348 * d, radius, radius * .206, .026, 0, TAU);
  filament(back, ripple, strength, Math.max(1, 2.1 * k), ink);
  flare(front, tx - .11 * d, ty + d * .365, d * .44, strength, ink);
  const sparks = new Path2D();
  for (let i = 0; i < 21; i++) {
    const side = i % 2 ? 1 : -1, angle = -.35 + .49 * wave(i);
    const u = touch * (.86 + .25 * wave(i + 6));
    const x = tx + side * d * .245, y = ty + d * (.286 + .04 * wave(i * 2));
    const range = d * (.21 + .34 * Math.abs(wave(i + 5)));
    /** @returns {[number, number]} */
    const point = q => [x + side * range * q, y + range * (angle * q + .35 * q * q)];
    sparks.moveTo(...point(u));
    sparks.lineTo(...point(Math.max(0, u - .075)));
  }
  filament(front, sparks, strength * .82, k * 1.45, ink);
}

// A short trail carries the last light through the edge of the band.
// The list puts older blocks below the current one.
function departure(c, { tx, ty, d, k, exit }, t, colors) {
  const p = pulse(LAND - 96, LAND, END, t);
  if (!p) return;
  const travel = smooth(LAND - 54, END, t);
  c.save();
  c.translate(tx, ty);
  if (exit === 'down') c.rotate(-Math.PI / 2);
  flare(c, d * .1, 0, d * .48, p, colors.spark);
  for (let i = 0; i < 9; i++) {
    const y = d * wave(i) * .17;
    const x = d * (.36 - travel * (1.3 + .46 * wave(i + 3)));
    const ray = new Path2D();
    ray.moveTo(x, y * travel);
    ray.lineTo(Math.min(d * .36, x + d * .45), y * travel * .6);
    filament(c, ray, p * .68, 1.4 * k, i % 3 ? colors.blue : colors.amber);
  }
  c.restore();
}

export function paintEnergy(back, front, frame, flight, colors, t) {
  const { tx, ty, d, k, width } = frame;
  const { x, y, scale } = flight(t);
  const size = width * scale;
  const power = pulse(28, 220, LAND + 100, t);
  const charge = pulse(26, 158, LAND - 65, t);
  const discharge = pulse(LAND - 48, LAND + 6, END, t);
  const tint = colors.spark.tint;
  halo(back, tx, ty + d * .37, d * .79, d * .18, colors.shadow, .52 * power);
  // Light the housing on the same surface as the ring. A changing CSS
  // drop shadow would rasterize the entire moving block on every frame.
  halo(back, x, y, size * .84, size * .77, tint, .56 * power, .62);
  halo(back, x, y, size * .59, size * .58, tint, .25 * power, .9);
  halo(back, tx, ty, d * .98, d * .78, tint, .34 * power, .52);
  warp(back, front, frame, flight, colors, t);

  const contact = pulse(82, 226, LAND + 26, t);
  const conductor = Math.max(1.45, 2.4 * k);
  bolt(front, colors.amber, x - .396 * size, y - .106 * size, tx - .32 * d, ty + .24 * d, contact, 7, t, conductor);
  bolt(front, colors.amber, x - .19 * size, y - .362 * size, tx + .28 * d, ty - .19 * d, contact * .89, 22, t + 90, conductor * .79);
  flare(front, x - .396 * size, y - .106 * size, size * .21, contact, colors.amber);
  flare(front, x - .19 * size, y - .362 * size, size * .16, contact, colors.amber);
  flare(back, tx - .32 * d, ty + .24 * d, d * .30, contact, colors.amber);
  flare(back, tx + .28 * d, ty - .19 * d, d * .28, contact, colors.amber);
  if (charge) {
    const rx = x + size * .027, ry = y - size * .225;
    halo(front, rx, ry, size * .21, size * .1, colors.charge, charge * .37);
    const arc = new Path2D();
    arc.ellipse(rx, ry, size * .178, size * .092, .135, t * .004, t * .004 + 4.4);
    filament(front, arc, charge * .76, 1.6 * k, colors.amber);
  }
  if (frame.exit) departure(front, frame, t, colors);
  else impact(back, front, frame, t, colors.spark, discharge);
}
