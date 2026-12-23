// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const UNMASKED = 37446;
function webgl(renderer) {
  return new Proxy({
    getExtension: name => (name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: UNMASKED } : null),
    getParameter: key => (key === UNMASKED ? renderer : 'WebKit WebGL'),
    getProgramParameter: () => true,
  }, { get: (gl, key) => gl[key] ?? (/^[A-Z]/.test(key) ? key : () => ({})) });
}
async function flash(renderer) {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(webgl(renderer));
  const { drawFloor, shine } = await import('../components/workbench/floorLight');
  shine([[200, 200, 20, 1, 0]], [[1, .5, .1]]);
  drawFloor();
  return document.querySelector('.floor-light');
}
beforeEach(() => vi.resetModules());
afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });

it('lights the cards on a graphics card', async () => {
  expect(await flash('ANGLE (Apple, ANGLE Metal Renderer: Apple M5)')).not.toBeNull();
});
it.each(['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)', 'llvmpipe (LLVM 17.0.6, 256 bits)',
  'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)'])('leaves them unlit on %s', async renderer => {
  expect(await flash(renderer)).toBeNull();
});
