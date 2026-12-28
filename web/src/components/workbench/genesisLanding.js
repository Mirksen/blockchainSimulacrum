import { canMove, inertCopy, visibleBox } from './motion';
import { END, LAND, energyPalette, flightPath, paintEnergy, smooth } from './genesisEnergy';

// Bound both drawing buffers to the flight, even on a large Retina display.
function surface(source, goal, light) {
  const pad = Math.max(source.width * .55, goal.width);
  const x = Math.max(0, Math.min(source.left, goal.left) - pad);
  const y = Math.max(0, Math.min(source.top, goal.top) - pad);
  const width = Math.min(innerWidth, Math.max(source.right, goal.right) + pad) - x;
  const height = Math.min(innerHeight, Math.max(source.bottom, goal.bottom) + pad) - y;
  const dpr = Math.min(devicePixelRatio, 2, 1400 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${width}px;height:${height}px`;
  canvas.width = Math.ceil(width * dpr);
  canvas.height = Math.ceil(height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  ctx.translate(-x, -y);
  ctx.lineCap = ctx.lineJoin = 'round';
  if (!light) ctx.globalCompositeOperation = 'lighter';
  return ctx;
}

function position(node, rect) {
  Object.assign(node.style, {
    position: 'absolute', margin: 0, left: rect.left + 'px', top: rect.top + 'px',
    width: rect.width + 'px', height: rect.height + 'px'
  });
}

// Short windows omit the illustration. Let a small copy emerge as the
// panel fades, without taking any space away from its controls.
function compactSource(panel) {
  const box = panel.getBoundingClientRect();
  const size = Math.min(140, box.width * .35, box.height * .38);
  return new DOMRect(box.left + (box.width - size) / 2, box.top + box.height * .33 - size / 2, size, size);
}

// The horizontal band runs oldest to newest, the phone list runs newest
// to oldest. Genesis can be clipped or completely absent from a long chain.
// Only the real Genesis housing can dock. A later seal disappears through
// the ring on the history side without replacing or scrolling a single tile.
function destination(shell, index) {
  const band = shell.querySelector('.chain-band-scroll');
  // The phone list loads on demand. Its outer slot is already present
  // if Welcome closes while the rows are still loading.
  const port = band || shell.querySelector('.wb-band.is-list');
  if (!port) return;
  const first = port.querySelector('[data-index="0"] .block-assembly');
  const origin = visibleBox(first);
  if (!index && origin) return { goal: origin, tile: first, port };

  const box = port.getBoundingClientRect();
  const sample = port.querySelector('.block-assembly')?.getBoundingClientRect();
  const d = Math.min(244, Math.max(120, sample?.width || 0));
  const lane = sample || box;
  // With Genesis offscreen let the viewport cut across the ring. An
  // aperture over a visible neighbour would read as a landing on it.
  const leftEdge = Math.max(0, (origin?.left ?? 0) - d * .36);
  const bottomEdge = Math.min(innerHeight, (origin?.bottom ?? innerHeight) + d * .36);
  const x = band ? leftEdge : lane.left + (sample ? lane.width / 2 : d * .3);
  const y = band ? Math.max(0, Math.min(innerHeight, lane.top + lane.height / 2)) : bottomEdge;
  return { goal: new DOMRect(x - d / 2, y - d / 2, d, d), port, exit: band ? 'left' : 'down' };
}

// Capture the original seal before the dialog closes. Resolve the chain
// only after the desk has laid out, leaving its controls available.
export function prepareLanding(art, light, index) {
  const shell = art.closest('.app-shell');
  const panel = art.closest('.pan-welcome');
  const model = art.querySelector('.pan-model');
  if (!shell || !canMove(model) || !model.querySelector('.block-assembly') || !globalThis.Path2D) return;
  if (!globalThis.CSS?.supports('color', 'color-mix(in srgb, white 50%, transparent)')) return;
  const visible = visibleBox(model);
  const source = visible || compactSource(panel);
  if (!source.width) return;

  const layer = document.createElement('div');
  layer.className = 'genesis-landing';
  layer.inert = true;
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = 'position:fixed;inset:0;z-index:1000;overflow:hidden;pointer-events:none';
  const veil = document.createElement('div');
  veil.className = 'modal-overlay';
  veil.style.cssText = 'position:absolute;inset:0';
  veil.style.backgroundColor = getComputedStyle(panel.closest('dialog')).backgroundColor;
  const page = inertCopy(panel);
  position(page, panel.getBoundingClientRect());
  const block = page.querySelector('.pan-model');
  // Leave the figure's space in the welcome spread as the block lifts off.
  block.replaceWith(block.cloneNode(false));
  position(block, source);
  block.querySelector('.pan-screen').style.fontSize = visible
    ? getComputedStyle(model.querySelector('.pan-screen')).fontSize : '4.4cqi';
  const clip = block.querySelector('clipPath');
  if (clip) {
    clip.id = 'landing-print';
    block.querySelector('[clip-path]').setAttribute('clip-path', 'url(#landing-print)');
  }
  veil.append(page);
  const scroll = panel.scrollTop;
  return () => {
    const target = destination(shell, index);
    if (!target) return;
    const { goal } = target;
    const back = surface(source, goal, light), front = surface(source, goal, light);
    if (!back || !front) return;
    layer.append(veil, back.canvas, block, front.canvas);
    shell.append(layer);
    page.scrollTop = scroll;
    const colors = energyPalette(shell, light);
    fly({ ...target, source, compact: !visible, back, front, block, layer, page, veil, colors });
  };
}

function fly({ source, compact, goal, tile = undefined, port, exit = undefined, back, front, block, layer, page, veil, colors }) {
  const flight = flightPath(source, goal, exit);
  const geometry = {
    tx: goal.left + goal.width / 2, ty: goal.top + goal.height / 2,
    d: goal.width, k: goal.width / 265, width: source.width, exit
  };
  // Let the compositor interpolate the housing independently of the canvas
  // frame rate. The drawing and both trails follow this same flight clock.
  const steps = Math.ceil(END / 20);
  const fadeStart = exit ? LAND - 98 : LAND - 1;
  const fadeEnd = exit ? LAND - 12 : LAND + 26;
  const keyframes = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i * END / steps;
    const { x, y, angle, scale } = flight(t);
    const dx = x - source.left - source.width / 2;
    const dy = y - source.top - source.height / 2;
    return {
      transform: `translate(${dx}px,${dy}px) rotate(${angle}deg) scale(${scale})`,
      opacity: (compact ? smooth(38, 158, t) : 1) * (1 - smooth(fadeStart, fadeEnd, t))
    };
  });
  const housing = block.animate(keyframes, { duration: END, fill: 'forwards' });
  // Hold a little of the dialog shade behind a long flight across the
  // other housings. The panel itself always clears at the same time.
  const fade = veil.animate([{ opacity: 1 }, { opacity: 0 }],
    { duration: exit ? LAND : 224, easing: 'ease-in-out', fill: 'forwards' });
  fade.onfinish = () => veil.remove();
  page.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(8px) scale(.985)', opacity: exit ? 0 : 1 }],
    { duration: 224, easing: 'ease-in-out', fill: 'forwards' }).onfinish = () => page.remove();
  const face = tile?.closest('.chain-band-tile-face') || tile;
  const landing = face?.animate([{ opacity: 0 }, { opacity: 1 }],
    { delay: LAND - 20, duration: 28, fill: 'backwards' });
  const controller = new AbortController();
  const { signal } = controller;
  let frame;
  function end() {
    controller.abort();
    cancelAnimationFrame(frame);
    landing?.cancel();
    layer.remove();
  }
  function draw() {
    const t = housing.currentTime;
    if (t == null || t >= END || !port.isConnected || !canMove(port)) return end();
    // Block 1 may arrive before contact. Follow the moving Genesis tile
    // with all three layers, leaving the lift-off point in Welcome fixed.
    if (tile) {
      const now = tile.getBoundingClientRect();
      const follow = smooth(128, LAND - 55, t);
      const dx = (now.left - goal.left) * follow, dy = (now.top - goal.top) * follow;
      const shift = dx || dy ? `${dx}px ${dy}px` : '';
      for (const part of [block, back.canvas, front.canvas]) part.style.translate = shift;
    }
    for (const ctx of [back, front]) ctx.clearRect(0, 0, innerWidth, innerHeight);
    paintEnergy(back, front, geometry, flight, colors, t);
    frame = requestAnimationFrame(draw);
  }
  // A fast find scrolls the band itself. Only a viewport scroll or actual
  // user input should interrupt the flight, not the band's own follow.
  window.addEventListener('scroll', end, { signal });
  for (const event of ['pointerdown', 'keydown', 'wheel', 'resize', 'pagehide']) {
    window.addEventListener(event, end, { signal, capture: true });
  }
  document.addEventListener('visibilitychange', end, { signal });
  frame = requestAnimationFrame(draw);
}
