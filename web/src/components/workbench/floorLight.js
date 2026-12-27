// The light that reaches the cards. One WebGL layer brightens the page below it by colour-dodge,
// so dark ground, hairlines and text react like lit material. Without WebGL the sparks fly alone.
const MAX = 256;
let surface = null, unavailable = false, lights = [];

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0, 1); }`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D data; // row 0: x, y, height, power. Row 1: colour. Row 2: tiles that keep their colour.
uniform float tall, day;
uniform int count, kept;
out vec4 o;
void main() {
  vec2 p = vec2(gl_FragCoord.x, tall - gl_FragCoord.y);
  vec3 sum = vec3(0);
  for (int i = 0; i < count; i++) {
    vec4 l = texelFetch(data, ivec2(i, 0), 0);
    vec3 d = vec3(l.xy - p, l.z);
    sum += texelFetch(data, ivec2(i, 1), 0).rgb * l.w * pow(l.z * l.z / dot(d, d), 1.42);
  }
  // One exposure for all channels: bright light gets a warmer white and never shifts its hue.
  float peak = max(sum.r, max(sum.g, sum.b)) + 1e-5, e = 1. - exp(-peak);
  vec3 hue = mix(sum / peak, vec3(1, .84, .6), .5 * e * e * e);
  for (int i = 0; i < kept; i++) {
    vec4 tile = texelFetch(data, ivec2(i, 2), 0);
    float r = tile.z > 40. ? tile.w : min(8., min(tile.z, tile.w));
    vec2 q = abs(p - tile.xy) - tile.zw + r;
    e *= mix(.05, 1., smoothstep(-.6, .6, length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r));
  }
  // Dodge divides by (1 - s): this s makes the ground exactly (1 + light) times as bright.
  vec3 s = 1. - 1. / (1. + hue * e * 6.5);
  float grain = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
  o = vec4(day > .5 ? 1. - (1. - hue) * e * .4 : s + grain * step(.002, s), 1);
}`;

function build() {
  const canvas = document.createElement('canvas');
  canvas.className = 'floor-light';
  canvas.setAttribute('aria-hidden', 'true');
  // A software renderer would cost more frames than the light is worth. Chrome lets SwiftShader
  // pass the caveat check when it is the regular renderer, so its name decides too.
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer)) return null;
  const program = gl.createProgram();
  for (const [type, source] of /** @type {[number, string][]} */ ([[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]])) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const at = Object.fromEntries(['tall', 'day', 'count', 'kept'].map((name) => [name, gl.getUniformLocation(program, name)]));
  // The browser may take the context back; the next flight builds a new one.
  canvas.addEventListener('webglcontextlost', () => {
    canvas.remove();
    if (surface?.canvas === canvas) surface = null;
  });
  return { canvas, gl, at, data: new Float32Array(MAX * 3 * 4) };
}

// Avatars and the main action keep their colour: it is how a wallet is recognised.
function keptTiles() {
  const tiles = [...document.querySelectorAll('.wb-wallets .card-kit-av, .wb-next .card-kit-av, .wb-mempool .card-kit-av')];
  let action = document.querySelector('.wb-next .btn-primary');
  if (action) {
    // Play and Auto share one pill: the widest box no taller than the main button.
    const height = action.getBoundingClientRect().height + 8;
    while (action.parentElement.getBoundingClientRect().height <= height) action = action.parentElement;
    tiles.unshift(action);
  }
  return tiles.map((tile) => tile.getBoundingClientRect());
}

export function shine(found, cast) {
  for (const [x, y, height, power, heat] of found) {
    if (lights.length < MAX) lights.push([x, y, height, power, cast[heat]]);
  }
}

// Draw what the flights of this frame collected; an empty frame takes the layer away.
export function drawFloor() {
  const frame = lights;
  lights = [];
  if (!frame.length || unavailable) {
    surface?.canvas.remove();
    return;
  }
  surface ??= build();
  if (!surface) {
    unavailable = true;
    return;
  }
  const { canvas, gl, at, data } = surface;
  const day = document.documentElement.dataset.theme === 'light';
  if (canvas.width !== innerWidth || canvas.height !== innerHeight) {
    canvas.width = innerWidth;
    canvas.height = innerHeight;
  }
  // Shade only where some light is still visible.
  let left = innerWidth, top = innerHeight, right = 0, bottom = 0;
  data.fill(0);
  frame.forEach(([x, y, height, power, color], i) => {
    data.set([x, y, height, power], i * 4);
    data.set(color, (MAX + i) * 4);
    const reach = height * (power / 0.0015) ** 0.352;
    left = Math.min(left, x - reach);
    right = Math.max(right, x + reach);
    top = Math.min(top, y - reach);
    bottom = Math.max(bottom, y + reach);
  });
  left = Math.max(0, Math.floor(left));
  top = Math.max(0, Math.floor(top));
  right = Math.min(innerWidth, Math.ceil(right));
  bottom = Math.min(innerHeight, Math.ceil(bottom));
  if (right <= left || bottom <= top) {
    canvas.remove();
    return;
  }
  const kept = keptTiles().filter((b) => b.width && b.right > left && b.left < right && b.bottom > top && b.top < bottom).slice(0, MAX);
  kept.forEach((b, i) => data.set([b.x + b.width / 2, b.y + b.height / 2, b.width / 2, b.height / 2], (MAX * 2 + i) * 4));
  gl.viewport(0, 0, innerWidth, innerHeight);
  gl.disable(gl.SCISSOR_TEST);
  // Black leaves the page alone under dodge, white under multiply.
  gl.clearColor(day ? 1 : 0, day ? 1 : 0, day ? 1 : 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(left, innerHeight - bottom, right - left, bottom - top);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, MAX, 3, 0, gl.RGBA, gl.FLOAT, data);
  gl.uniform1f(at.tall, innerHeight);
  gl.uniform1f(at.day, day ? 1 : 0);
  gl.uniform1i(at.count, frame.length);
  gl.uniform1i(at.kept, kept.length);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  if (!canvas.isConnected) document.body.append(canvas);
}
