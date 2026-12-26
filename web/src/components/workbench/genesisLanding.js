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

// The dialog closes immediately. Only an inert image remains for the first
// 224 ms. The real controls are available throughout the flight.
export function prepareLanding(button, light) {
  const shell = button.closest('.app-shell');
  const panel = button.closest('.pan-welcome');
  const model = panel?.querySelector('.welcome-art .pan-model');
  if (!shell || !canMove(model) || !model.querySelector('.block-assembly') || !globalThis.Path2D) return;
  if (!globalThis.CSS?.supports('color', 'color-mix(in srgb, white 50%, transparent)')) return;
  const source = visibleBox(model);
  if (!source) return;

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
  block.querySelector('.pan-screen').style.fontSize = getComputedStyle(model.querySelector('.pan-screen')).fontSize;
  const clip = block.querySelector('clipPath');
  if (clip) {
    clip.id = 'landing-print';
    block.querySelector('[clip-path]').setAttribute('clip-path', 'url(#landing-print)');
  }
  veil.append(page);
  const scroll = panel.scrollTop;
  return () => {
    const destination = shell.querySelector(':is(.chain-band-item,.chain-timeline-row)[data-index="0"] .block-assembly');
    const goal = visibleBox(destination);
    if (!goal || !canMove(destination)) return;
    const back = surface(source, goal, light), front = surface(source, goal, light);
    if (!back || !front) return;
    layer.append(veil, back.canvas, block, front.canvas);
    shell.append(layer);
    page.scrollTop = scroll;
    const colors = energyPalette(shell, light);
    fly({ source, goal, destination, back, front, block, layer, page, veil, colors });
  };
}

function fly({ source, goal, destination, back, front, block, layer, page, veil, colors }) {
  const tile = destination.closest('.chain-band-tile-face') || destination;
  const flight = flightPath(source, goal);
  const geometry = {
    tx: goal.left + goal.width / 2, ty: goal.top + goal.height / 2,
    d: goal.width, k: goal.width / 265, width: source.width
  };
  // Let the compositor interpolate the housing independently of the canvas
  // frame rate. The drawing and both trails follow this same flight clock.
  const steps = Math.ceil(END / 20);
  const keyframes = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i * END / steps;
    const { x, y, angle, scale } = flight(t);
    const dx = x - source.left - source.width / 2;
    const dy = y - source.top - source.height / 2;
    return {
      transform: `translate(${dx}px,${dy}px) rotate(${angle}deg) scale(${scale})`,
      opacity: 1 - smooth(LAND - 1, LAND + 26, t)
    };
  });
  const housing = block.animate(keyframes, { duration: END, fill: 'forwards' });
  const fade = veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 224, easing: 'ease-in-out', fill: 'forwards' });
  fade.onfinish = () => veil.remove();
  page.animate([{ transform: 'none' }, { transform: 'translateY(8px) scale(.985)' }],
    { duration: 224, easing: 'ease-in-out' });
  const landing = tile.animate([{ opacity: 0 }, { opacity: 1 }],
    { delay: LAND - 20, duration: 28, fill: 'backwards' });
  const controller = new AbortController();
  const { signal } = controller;
  let frame;
  function end() {
    controller.abort();
    cancelAnimationFrame(frame);
    landing.cancel();
    layer.remove();
  }
  function draw() {
    const t = housing.currentTime;
    if (t == null || t >= END || !tile.isConnected || !canMove(tile)) return end();
    for (const ctx of [back, front]) ctx.clearRect(0, 0, innerWidth, innerHeight);
    paintEnergy(back, front, geometry, flight, colors, t);
    frame = requestAnimationFrame(draw);
  }
  for (const event of ['pointerdown', 'keydown', 'resize', 'pagehide', 'scroll']) {
    window.addEventListener(event, end, { signal, capture: true });
  }
  document.addEventListener('visibilitychange', end, { signal });
  frame = requestAnimationFrame(draw);
}
