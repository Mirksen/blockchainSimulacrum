/**
 * A WebGL 2 context on graphics hardware, or null. Chrome lets SwiftShader pass the caveat check
 * when it is the regular renderer, so its name decides too.
 * @returns {WebGL2RenderingContext | null}
 */
export function hardwareWebgl(canvas, options = {}) {
  const gl = canvas.getContext('webgl2', { ...options, failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer) ? null : gl;
}
