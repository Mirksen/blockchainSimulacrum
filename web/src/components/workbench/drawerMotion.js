import { canMove, highlightRow, inertCopy } from './motion';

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
    const image = inertCopy(panel);
    // React also runs cleanup on a breakpoint change or a development remount.
    queueMicrotask(() => {
      if (panel.isConnected || !shell.isConnected || !shell.matches('.is-panorama:not(.has-miner-drawer)')) return;
      image.style.animation = 'none';
      shell.append(image);
      image.querySelector('.miner-drawer-body').scrollTop = scroll;
      const duration = overlay ? 235 : 302;
      const timing = { duration, easing: 'cubic-bezier(.27,.29,.19,1)' };
      /** @type {Keyframe[]} */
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

// MinerContents is keyed by public key. Keep the same drawer, including its
// close button location, while the two identities cross at the header.
export function changeMiner(panel, old) {
  if (!canMove(panel)) return;
  const head = panel.querySelector('.miner-drawer-head');
  const body = panel.querySelector('.miner-drawer-body');
  const image = inertCopy(old.head);
  image.style.cssText += ';position:absolute;inset:0 0 auto;overflow:hidden;background:var(--panel)';
  image.style.setProperty('--miner-color', old.color);
  const input = image.querySelector('input');
  if (input) input.replaceWith(input.value);
  const close = image.querySelector('button');
  if (close) close.disabled = true;
  panel.append(image);
  const exit = image.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-8px)' }],
    { duration: 93, easing: 'ease-out', fill: 'forwards' });
  exit.onfinish = () => image.remove();
  head.animate([{ transform: 'translateY(8px)', opacity: 0 }, { transform: 'none', opacity: 1 }],
    { duration: 142, delay: 63, fill: 'backwards', easing: 'ease-out' });
  head.querySelector('.miner-av').animate([{ scale: .82 }, { scale: 1.05, offset: .66 }, { scale: 1 }],
    { duration: 211, delay: 62, fill: 'backwards' });
  body.animate([{ opacity: .55 }, { opacity: 1 }], { duration: 210, delay: 20, fill: 'backwards' });
  const lane = panel.closest('.app-shell')?.querySelector('.next-block-lane.is-selected');
  const flash = lane && highlightRow(lane, 'var(--miner-color)', 0, 323);
  return () => {
    image.remove();
    flash?.cancel();
  };
}
