import { canMove } from './motion';

const exits = new WeakMap();

// Close the actual drawer and restore focus immediately, even during a race.
// Only its non-interactive image stays for the short trip to the edge.
export function drawerMotion(panel, overlay) {
  const shell = panel.closest('.app-shell');
  if (!shell) return;
  exits.get(shell)?.();
  return () => {
    if (!canMove(panel) || document.hidden) return;
    const elements = overlay ? [] : [...shell.querySelectorAll(
      '.top-bar, .leaderboard-ticker, .wb-rail, .wb-band, .wb-next, .wb-mempool, .wb-wallets')];
    const before = elements.map(node => node.getBoundingClientRect());
    const { transform, opacity } = getComputedStyle(panel);
    const scroll = panel.querySelector('.miner-drawer-body').scrollTop;
    const image = panel.cloneNode(true);
    // React also runs cleanup on a breakpoint change or a development remount.
    queueMicrotask(() => {
      if (panel.isConnected || !shell.isConnected || !shell.matches('.is-panorama:not(.has-miner-drawer)')) return;
      image.inert = true;
      image.setAttribute('aria-hidden', 'true');
      for (const node of image.querySelectorAll('[id], [name], [for]')) {
        node.removeAttribute('id');
        node.removeAttribute('name');
        node.removeAttribute('for');
      }
      image.style.animation = 'none';
      image.style.pointerEvents = 'none';
      shell.append(image);
      image.querySelector('.miner-drawer-body').scrollTop = scroll;
      const duration = overlay ? 235 : 302;
      const timing = { duration, easing: 'cubic-bezier(.27,.29,.19,1)' };
      const frames = [{ transform, opacity }];
      if (overlay) frames.push({ offset: .82, opacity });
      frames.push({ transform: 'translateX(-100%)', opacity: overlay ? 0 : opacity });
      const exit = image.animate(frames, timing);
      const animations = [exit];
      if (overlay) {
        image.style.boxShadow = '0 0 0 100vmax color-mix(in srgb, var(--bg) 76%, transparent)';
      } else {
        const after = elements.map(node => node.getBoundingClientRect());
        const race = elements.findIndex(node => node.matches('.wb-next'));
        animations.push(shell.animate({ overflowX: ['clip', 'clip'] }, timing));
        elements.forEach((node, i) => {
          const start = before[i], end = after[i];
          if (!start.width || !end.width) return;
          // When the race occupied the entire first row, the other cards
          // return beside it as its right edge moves back into place.
          const rising = race >= 0 && node.matches('.wb-mempool, .wb-wallets') &&
            start.top > before[race].bottom && end.top === after[race].top;
          const x = rising ? before[race].right - after[race].right : start.x - end.x;
          const y = rising ? 12 : start.y - end.y;
          const width = rising ? end.width : start.width;
          animations.push(node.animate([
            { transform: `translate(${x}px, ${y}px)`, width: `${width}px` },
            { transform: 'none', width: `${end.width}px` }
          ], timing));
          if (rising) animations.push(node.animate([{ opacity: 0 }, { opacity: 1 }],
            { delay: 44, duration: 160, fill: 'backwards' }));
        });
      }
      function clear() {
        exit.onfinish = exit.oncancel = null;
        animations.forEach(animation => animation.cancel());
        image.remove();
        exits.delete(shell);
        window.removeEventListener('resize', clear);
      }
      exits.set(shell, clear);
      window.addEventListener('resize', clear);
      exit.onfinish = exit.oncancel = clear;
    });
  };
}
