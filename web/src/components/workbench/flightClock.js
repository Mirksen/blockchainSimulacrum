import { paymentFlights } from './paymentFlights';
import { rewardFlight } from './rewardFlight';
import { drawFloor } from './floorLight';
import { forge } from './forge';
import './flights.css';

// One clock per mounted workbench. New flights never replace existing ones.
export function flightClock() {
  const active = new Set();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  // The text, CSS landing and wallet balances work without a canvas renderer.
  const supported = typeof CanvasRenderingContext2D !== 'undefined' &&
    CSS.supports('color', 'color-mix(in srgb, white 50%, transparent)') &&
    !!document.createElement('canvas').getContext('2d');
  let frame = 0;
  function clear() {
    cancelAnimationFrame(frame);
    frame = 0;
    for (const flight of active) flight.dispose();
    active.clear();
    drawFloor();
  }
  function tick(now) {
    frame = 0;
    if (motion.matches || document.hidden) {
      clear();
      return;
    }
    for (const flight of active) {
      if (flight.draw(now) === false) {
        active.delete(flight);
        flight.dispose();
      }
    }
    drawFloor();
    if (active.size) frame = requestAnimationFrame(tick);
  }
  function add(draw, dispose) {
    if (motion.matches || document.hidden) {
      dispose();
      return;
    }
    active.add({ draw, dispose });
    if (!frame) frame = requestAnimationFrame(tick);
  }

  const flights = { add, clear, motion };
  const hide = () => {
    if (document.hidden || motion.matches) clear();
  };
  motion.addEventListener('change', hide);
  document.addEventListener('visibilitychange', hide);
  return {
    clear,
    forge: supported ? (block, index) => forge(flights, block, index) : undefined,
    reward: (origin) => { if (supported) void rewardFlight(flights, origin); },
    payments: supported ? paymentFlights(flights) : () => {},
    dispose() {
      motion.removeEventListener('change', hide);
      document.removeEventListener('visibilitychange', hide);
      clear();
    },
  };
}
