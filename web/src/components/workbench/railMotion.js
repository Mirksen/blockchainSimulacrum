import { canMove, reveal, travel } from './motion';

// Both columns share one timeline. Keep the contents at their final width
// so text does not rewrap as the drawer is uncovered.
export function resizeRail(rail, from) {
  const shell = rail.closest('.wb-shell');
  const to = rail.getBoundingClientRect().width;
  if (!to || to === from || !canMove(shell)) return;
  const columns = width => `${width}px minmax(0,1fr)`;
  const timing = { duration: 338, easing: travel };
  const full = rail.querySelector('.mission-rail-full');
  const width = full && `${full.getBoundingClientRect().width}px`;
  const effects = [shell.animate([
    { gridTemplateColumns: columns(from) },
    { gridTemplateColumns: columns(to) }
  ], timing)];
  if (full) {
    effects.push(full.animate([
      { width, opacity: .5, transform: `translateX(${from - to}px)` },
      { width, opacity: 1, transform: 'none' }
    ], timing), reveal(full.querySelector('.mission-rail-scroll'), 153, 114));
  }
  // At the phone breakpoint the grid has only one column.
  function stop() {
    window.removeEventListener('resize', stop);
    effects.forEach(effect => effect?.cancel());
  }
  window.addEventListener('resize', stop);
  effects[0].onfinish = stop;
  return stop;
}
