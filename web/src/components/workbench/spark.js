// Use the same bounded perceptual scale for all payments.
export function sparkScale(amount) {
  const n = Number(amount);
  const weight = !Number.isFinite(n) ? 0.5 : Math.min(1, Math.log1p(Math.max(0, n) * 75) / Math.log(76));
  return 0.82 + 0.28 * weight;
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
    const s = (1.87 * t ** 1.25) / Math.max(0.001, Math.hypot(u - x, v - y));
    left.push([u - (v - y) * s, v + (u - x) * s]);
    right.push([u + (v - y) * s, v - (u - x) * s]);
    x = u;
    y = v;
  }
  return 'M' + left.concat(right.reverse()).join('L') + 'Z';
}
function lightAlpha(q, after) {
  return 0.65 * Math.min(1, q * 5) * Math.max(0, 1 - after / 320) ** 2;
}
export function lightTrail(parent) {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('class', 'light-tail');
  parent.prepend(path);
  return (q, at, after, color) => {
    const alpha = lightAlpha(q, after);
    /** @type {{ opacity: string | number }} */ (path.style).opacity = alpha;
    if (!alpha) return;
    path.setAttribute('d', lightPath(q, at));
    path.style.fill = color;
    path.style.color = color;
  };
}
