// Use the same bounded perceptual scale for all payments.
export function sparkStyle(amount) {
  const n = Number(amount);
  const weight = !Number.isFinite(n) ? 0.5 : Math.min(1, Math.log1p(Math.max(0, n) * 75) / Math.log(76));
  return { radius: 2.9 + weight * 2.7, dust: 0.82 + 0.28 * weight, blur: 3.6 + 6.6 * weight };
}

// A fixed seed per ember
// keeps its position continuous across frames, even during overlapping flights.
export function emberAt(j, count, q, elapsed, decay, pos, spread, scale, phase = 0) {
  const lag = (j + 0.5) / count,
    seed = 47.3 * j + phase;
  const drift = Math.min(1, decay / (0.8 + 0.19 * Math.sin(seed + 2)));
  const fraction = q - 0.63 * lag ** 1.25 * (1 - 0.18 * drift);
  const f = Math.max(0, fraction);
  const [x, y] = pos(f);
  const width = spread * (3 + 17 * Math.sqrt(lag) + drift * 10);
  const twinkle = 0.84 + 0.16 * Math.sin(j * 17 + phase + elapsed * 0.017);
  const r = (j % 5 === 0 ? 2.45 : j % 2 === 0 ? 1.9 : 1.36) * scale * (1 - 0.45 * drift);
  const alpha = Math.min(1, f * 28) * twinkle * (1 - 0.7 * lag) * (1 - drift) ** 1.18;
  return {
    x: x + width * Math.sin(j * 17.3 + phase + f * 7 + drift * 0.7),
    y: y + width * Math.cos(j * 4.25 + phase - f * 9 + drift * 0.8) - drift * 8,
    r,
    alpha,
    f,
  };
}
export function setEmber(dot, point, gain = 1) {
  dot.setAttribute('cx', point.x);
  dot.setAttribute('cy', point.y);
  dot.setAttribute('r', point.r);
  dot.style.opacity = point.alpha * gain;
}

// A narrow ribbon riding just behind the spark. Width tapers to zero,
// and its short fade leaves only the original embers on arrival.
function lightPath(q, at) {
  if (q <= 0.001) return '';
  const span = Math.min(0.48, q),
    left = [],
    right = [];
  let [x, y] = at(q - span);
  left.push([x, y]);
  for (let k = 1; k <= 20; k++) {
    const t = k / 20;
    const [u, v] = at(q - span + span * t);
    const s = (1.42 * t ** 1.25) / Math.max(0.001, Math.hypot(u - x, v - y));
    left.push([u - (v - y) * s, v + (u - x) * s]);
    right.push([u + (v - y) * s, v - (u - x) * s]);
    x = u;
    y = v;
  }
  return 'M' + left.concat(right.reverse()).join('L') + 'Z';
}
function lightAlpha(q, after) {
  return 0.38 * Math.min(1, q * 5) * Math.max(0, 1 - after / 320) ** 2;
}
export function lightTrail(parent) {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('class', 'light-tail');
  parent.prepend(path);
  return (q, at, after, color) => {
    const alpha = lightAlpha(q, after);
    path.style.opacity = alpha;
    if (!alpha) return;
    path.setAttribute('d', lightPath(q, at));
    path.style.fill = color;
    path.style.color = color;
  };
}
