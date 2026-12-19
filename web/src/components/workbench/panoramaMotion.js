const reduced = () => !Element.prototype.animate || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const center = element => {
  const box = element.getBoundingClientRect();
  return [box.x + box.width / 2, box.y + box.height / 2];
};

// The old candidate becomes the sealed block. Let it land before making
// space for its successor. Preserve manual scroll into older history.
export function slide(index) {
  const tile = document.querySelector(`.chain-band-item[data-index="${index}"]`);
  const next = tile?.nextElementSibling;
  if (!next || reduced()) return;
  const row = tile.parentElement;
  const scroll = row.parentElement;
  const stride = next.offsetLeft - tile.offsetLeft;
  if (scroll.scrollWidth - scroll.clientWidth - scroll.scrollLeft > stride + 48) return;
  const overflow = scroll.scrollWidth - scroll.clientWidth;
  const shift = Math.min(stride, overflow) + Math.max(0, stride - overflow) / 2;
  scroll.scrollTo({ left: scroll.scrollWidth, behavior: 'instant' });
  const a = row.animate([{ transform: `translateX(${shift}px)` }, { transform: 'none' }],
    { delay: 610, duration: 720, easing: 'cubic-bezier(.27,.83,.25,1)', fill: 'backwards' });
  const b = next.animate([{ opacity: 0, transform: 'translateX(45px)' }, { opacity: 1, transform: 'none' }],
    { delay: 730, duration: 640, easing: 'ease-out', fill: 'backwards' });
  return () => { a.cancel(); b.cancel(); };
}

function particle(parent, size) {
  const node = document.createElement('i');
  node.className = 'pan-ember';
  node.setAttribute('aria-hidden', 'true');
  node.style.width = size + 'px';
  parent.append(node);
  return node;
}

export function sparks() {
  const grid = document.querySelector('.wb-next');
  if (!grid) return;
  const observer = new MutationObserver(changes => {
    if (reduced() || document.hidden) return;
    for (const { target } of changes) {
      const peak = Number(target.dataset.peak);
      if (!peak || !target.closest('.is-live')) continue;
      const runner = target.querySelector('.next-block-track-runner');
      const count = [0, 1, 3, 5, 8, 11][Math.min(peak, 5)];
      for (let i = 0; i < count; i++) {
        const node = particle(runner, 1 + peak * .33);
        const dx = (Math.random() - .5) * (12 + peak * 10);
        const dy = 4 + Math.random() * (4 + peak * 6);
        const flight = node.animate([
          { transform: 'translate(0,0)', opacity: .8 },
          { transform: `translate(${dx}px,-${dy}px)`, opacity: 0 }
        ], { delay: 100, duration: 320 + Math.random() * 200, easing: 'ease-out', fill: 'backwards' });
        flight.onfinish = () => node.remove();
      }
    }
  });
  observer.observe(grid, { subtree: true, attributes: true, attributeFilter: ['data-peak'] });
  return () => observer.disconnect();
}

// A local win is immediate. The rank, when available, comes from the
// server after it has verified the submitted proof.
export function celebrate(target, index) {
  const block = document.querySelector(`.chain-band-item[data-index="${index}"] .filament`);
  if (!block || !target || reduced() || document.hidden) return;
  const lane = document.querySelector('.next-block-lane.is-winner .next-block-track-runner');
  const band = (target.closest('.leaderboard-ticker-button') ?? target).getBoundingClientRect();
  const [x, y] = center(block);
  const [u, v] = center(target);
  const layer = document.createElement('div');
  layer.className = 'pan-sparks';
  document.body.append(layer);
  const point = (left, top, opacity) => ({ transform: `translate(${left}px, ${top}px)`, opacity });
  if (lane) {
    const [a, b] = center(lane);
    particle(layer, 7).animate([point(a, b, 0), point(a, b, 1), point(x, y, 1), point(x, y, 0)], { duration: 550, easing: 'ease-in-out', fill: 'both' });
  }
  for (let i = 0; i < 128; i++) {
    const star = particle(layer, 1 + Math.random() * 2.8);
    const spread = band.left + Math.random() * band.width;
    const dy = Math.random() * 38 - 19;
    star.animate([
      point(x, y, 0), point(x + (spread - x) * .17, y - 47 + dy, .95),
      point(spread, v + dy, .85), point(u + (spread - u) * .16, v, .65), point(u, v, 0)
    ], { delay: 390 + Math.random() * 240, duration: 1180, easing: 'ease-in-out', fill: 'both' });
  }
  const timer = setTimeout(() => layer.remove(), 1850);
  return () => { clearTimeout(timer); layer.remove(); };
}
