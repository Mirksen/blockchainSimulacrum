const reduced = () => !Element.prototype.animate || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// The old candidate becomes the sealed block. Let it land before making
// space for its successor. Preserve manual scroll into older history.
export function slide(index) {
  const tile = document.querySelector(`.chain-band-item[data-index="${index}"]`);
  const next = /** @type {HTMLElement} */ (tile?.nextElementSibling);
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
    for (const { target } of /** @type {(MutationRecord & { target: HTMLElement })[]} */ (changes)) {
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
