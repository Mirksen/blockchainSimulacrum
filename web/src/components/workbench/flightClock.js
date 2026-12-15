import { paymentFlights } from './paymentFlights';
import { rewardFlight } from './rewardFlight';
import './flights.css';

// One clock per mounted workbench. New flights never replace existing ones.
export function flightClock() {
  const active = new Set();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  function clear() {
    cancelAnimationFrame(frame);
    frame = 0;
    for (const flight of active) flight.dispose();
    active.clear();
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
    reward: (origin) => rewardFlight(flights, origin),
    payments: paymentFlights(flights),
    dispose() {
      motion.removeEventListener('change', hide);
      document.removeEventListener('visibilitychange', hide);
      clear();
    },
  };
}
