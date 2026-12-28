export function canMove(node) {
  return !!node?.animate && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

// Smooth unless the visitor asked for less motion, or `smooth` is false.
/** @returns {ScrollBehavior} */
export function scrollBehavior(smooth = true) {
  return smooth && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'smooth' : 'auto';
}

// A shared element can also be clipped by its own scroller.
export function visibleBox(source) {
  const box = source?.getBoundingClientRect();
  if (!box?.width || box.bottom <= 0 || box.top >= innerHeight || box.right <= 0 || box.left >= innerWidth) return;
  const port = source.closest('.wallets-card-list, .chain-band-scroll, .net-desk, .mempool-card-list, .pan-welcome');
  if (port) {
    const clip = port.getBoundingClientRect();
    if (box.right <= clip.left || box.left >= clip.right || box.bottom <= clip.top || box.top >= clip.bottom) return;
  }
  return box;
}

// Transform the centre and width of the same object between two layouts.
export function fromBox(source, target) {
  const box = visibleBox(source);
  if (!box) return;
  const dest = target.getBoundingClientRect();
  if (!dest.width) return;
  const x = box.left - dest.left + (box.width - dest.width) / 2;
  const y = box.top - dest.top + (box.height - dest.height) / 2;
  return `translate(${x}px, ${y}px) scale(${box.width / dest.width})`;
}

export const travel = 'cubic-bezier(.36,.06,.2,1)';

export function reveal(node, duration, delay = 0) {
  return node?.animate([{ opacity: 0 }, { opacity: 1 }], { duration, delay, easing: 'ease-out', fill: 'backwards' });
}

// A visual copy never becomes another control, label or submission target.
export function inertCopy(source) {
  const copy = source.cloneNode(true);
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  copy.style.pointerEvents = 'none';
  for (const node of [copy, ...copy.querySelectorAll('[id], [name], [for], [autofocus]')]) {
    for (const key of ['id', 'name', 'for', 'autofocus']) node.removeAttribute(key);
  }
  return copy;
}

// Animate the native backdrop separately from the panel. Older engines
// ignore the pseudo-element option and would fade the panel itself.
export function enterDialog(dialog, start, duration, opacity, fade) {
  if (!canMove(dialog)) return;
  dialog.animate([start, { transform: 'none', opacity: 1 }], { duration, easing: 'cubic-bezier(.27,.75,.19,1)' });
  if (globalThis.KeyframeEffect && 'pseudoElement' in KeyframeEffect.prototype) {
    dialog.animate([{ opacity: 0 }, { opacity }], { duration: fade, easing: 'ease-out', pseudoElement: '::backdrop' });
  }
}

export function highlightRow(row, color, delay, duration) {
  return row.animate([{}, { offset: .28, backgroundColor: `color-mix(in srgb, ${color} 17%, transparent)`,
    boxShadow: `inset 3px 0 ${color}` }, {}], { duration, delay, easing: 'ease-out' });
}
