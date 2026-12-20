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
// Bake one soft point per colour. The metal core and its sharp edge stay vector paths.
export function brush(g, ink) {
  const light = document.documentElement.dataset.theme === 'light';
  const css = getComputedStyle(document.documentElement);
  const token = (k) => css.getPropertyValue('--' + k).trim();
  const base = ink || token('nova-ember'),
    hot = ink ? base : token('nova-rim'),
    pale = token('nova-glint');
  const blend = (a, b, f) => `color-mix(in srgb,${a} ${100 - 100 * f}%,${b})`;
  const hue = ink
    ? blend(base, light ? 'black' : 'white', light ? 0.09 : 0.04)
    : token(light ? 'nova-deep' : 'lamp-halo');
  const line = light ? hue : blend(hot, 'white', ink ? 0.22 : 0.14);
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
    halo.addColorStop(f, `color-mix(in srgb, ${ink || token('lamp-spark')} ${a}%, transparent)`);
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
  function spark(tip, back, r, a, hotTip = false) {
    if (a < 0.018) return;
    const [x, y] = tip,
      [u, v] = back,
      len = Math.hypot(x - u, y - v) || 1,
      ox = ((y - v) / len) * r,
      oy = ((u - x) / len) * r;
    g.beginPath();
    g.moveTo(u, v);
    g.lineTo(x + ox, y + oy);
    g.lineTo(x - ox, y - oy);
    g.closePath();
    g.globalAlpha = clamp(a * 0.94);
    g.fillStyle = hue;
    g.fill();
    if (hotTip || r > 0.91) {
      glow(x, y, r * 6, 0.63 * a);
      g.strokeStyle = line;
      g.lineWidth = r * 0.74;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(lerp(x, u, 0.69), lerp(y, v, 0.69));
      g.globalAlpha = clamp(a * 0.89);
      g.stroke();
    }
    dot(x, y, r, line, a);
    if (hotTip) dot(x, y, r * 0.58, pale, a);
  }
  function pin([x, y], r, a) {
    glow(x, y, 6 * r, a * 0.88);
    glow(x, y, 9 * r, a * 0.67, r * 1.1);
    dot(x, y, r * 1.22, hue, a);
    dot(x, y, r * 0.77, pale, a);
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
  return { begin, glow, dot, spark, pin, stroke, light, token };
}
