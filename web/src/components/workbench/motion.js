export function canMove(node) {
  return !!node?.animate && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

// Transform the centre and width of the same object between two layouts.
export function fromBox(source, target) {
  const box = source?.getBoundingClientRect();
  if (!box?.width || box.bottom <= 0 || box.top >= innerHeight || box.right <= 0 || box.left >= innerWidth) return;
  const port = source.closest('.wallets-card-list, .chain-band-scroll, .net-desk');
  if (port) {
    const clip = port.getBoundingClientRect();
    if (box.right <= clip.left || box.left >= clip.right || box.bottom <= clip.top || box.top >= clip.bottom) return;
  }
  const dest = target.getBoundingClientRect();
  if (!dest.width) return;
  const x = box.left - dest.left + (box.width - dest.width) / 2;
  const y = box.top - dest.top + (box.height - dest.height) / 2;
  return `translate(${x}px, ${y}px) scale(${box.width / dest.width})`;
}
