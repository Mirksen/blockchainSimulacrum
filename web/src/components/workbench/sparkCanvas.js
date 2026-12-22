export const tau = Math.PI * 2,
  sin = Math.sin,
  cos = Math.cos,
  lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x) => Math.min(1, Math.max(0, x)),
  ease = (x, start, end) => {
    let t = clamp((x - start) / (end - start));
    return t * t * (3 - 2 * t);
  };
// Stable trajectories keep the same spark moving between frames.
export const seed = (id, n) => {
  let s = 72419 + 3 * id;
  return Array.from({ length: n }, () =>
    Array.from({ length: 9 }, () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296),
  );
};
export function layer(node, route) {
  const el = document.createElement('canvas');
  el.className = 'spark-layer';
  el.dataset.route = route;
  el.setAttribute('aria-hidden', 'true');
  node.append(el);
  return el;
}
// Clip the backing-store cost of long, diagonal flights on high-density screens.
export function fit(el, w, h) {
  const d = Math.min(
    3,
    Math.max(2, window.devicePixelRatio || 1),
    4096 / Math.max(w, h),
    Math.sqrt(4_000_000 / (w * h)),
  );
  const dx = Math.ceil(w * d),
    dy = Math.ceil(h * d);
  if (el.width !== dx || el.height !== dy) {
    el.width = dx;
    el.height = dy;
  }
  const g = el.getContext('2d');
  g.setTransform(dx / w, 0, 0, dy / h, 0, 0);
  g.clearRect(0, 0, w, h);
  return g;
}
// Bake one soft point per colour. Sharp dots and strokes stay vector paths.
export function brush(g) {
  const light = document.documentElement.dataset.theme === 'light';
  const css = getComputedStyle(document.documentElement);
  const token = (k) => css.getPropertyValue('--' + k).trim();
  // The one stroke colour: molten orange, paler on a dark page.
  const line = light ? token('nova-deep') : `color-mix(in srgb,${token('nova-rim')} 86%,white)`;
  const texture = document.createElement('canvas');
  texture.width = texture.height = 96;
  const stamp = texture.getContext('2d'),
    halo = stamp.createRadialGradient(48, 48, 0, 48, 48, 48);
  for (const [f, a] of [
    [0, 100],
    [0.12, 77],
    [0.34, 32],
    [0.56, 13],
    [0.78, 4],
    [1, 0],
  ])
    halo.addColorStop(f, `color-mix(in srgb, ${token('lamp-spark')} ${a}%, transparent)`);
  stamp.fillStyle = halo;
  stamp.fillRect(0, 0, 96, 96);
  function begin() {
    g.globalCompositeOperation = light ? 'source-over' : 'lighter';
    g.lineCap = 'round';
    g.lineJoin = 'round';
  }
  function glow(x, y, r, alpha, ry = r) {
    if (alpha < 0.005) return;
    g.globalAlpha = clamp(alpha * (light ? 0.69 : 1));
    g.drawImage(texture, x - r, y - ry, r * 2, ry * 2);
  }
  function dot(x, y, r, col, a) {
    if (a <= 0.004) return;
    g.globalAlpha = clamp(a);
    g.fillStyle = col;
    g.beginPath();
    g.arc(x, y, r, 0, tau);
    g.fill();
  }
  function stroke(path, left, right, w, alpha, color = line, steps = 32) {
    if (alpha < 0.005 || right <= left) return;
    g.globalAlpha = clamp(alpha);
    g.beginPath();
    g.moveTo(...path(left));
    for (let i = 1; i <= steps; i++) g.lineTo(...path(lerp(left, right, i / steps)));
    g.strokeStyle = color;
    g.lineWidth = w;
    g.stroke();
  }
  return { begin, glow, dot, stroke, light, token };
}
