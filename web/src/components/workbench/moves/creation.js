import { revealWallet } from '../creationMotion';
import { highlightRow, inertCopy, reveal, travel, visibleBox } from '../motion';

function initial(icon, field, target) {
  const label = inertCopy(icon);
  const style = getComputedStyle(icon);
  label.classList.add('creation-initial');
  Object.assign(label.style, {
    position: 'fixed', left: target.left + 'px', top: target.top + 'px',
    width: target.width + 'px', height: target.height + 'px',
    borderRadius: style.borderRadius, font: style.font, backgroundColor: style.backgroundColor
  });
  const x = field.left + 18 - target.left - target.width / 2;
  const y = field.top - target.top + (field.height - target.height) / 2;
  label.animate([
    { transform: `translate(${x}px,${y}px) scale(${22 / target.width})` },
    { transform: 'none' }
  ], { duration: 316, easing: travel });
  const fade = label.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 35, delay: 300, fill: 'forwards' });
  fade.onfinish = () => label.remove();
  return label;
}

export function moveCreation(form, grid, name, noun) {
  const shell = grid.closest('.app-shell');
  const field = visibleBox(form.querySelector('input'));
  const box = form.getBoundingClientRect();
  const top = grid.getBoundingClientRect().top;
  const miner = noun === 'miner';
  const copy = inertCopy(form);
  copy.querySelector('input').style.color = 'transparent';
  const fold = document.createElement('div');
  fold.className = 'creation-exit';
  fold.inert = true;
  fold.setAttribute('aria-hidden', 'true');
  fold.style.cssText = `position:fixed;pointer-events:none;left:${box.left}px;top:${box.top}px;
    width:${box.width}px;height:${box.height}px;overflow:hidden;font-family:var(--ui)`;
  if (!miner) fold.style.container = 'wallets-card / inline-size';
  fold.append(copy);
  return () => {
    // Wallets and racing lanes are ordered independently. Match by identity.
    const wallet = revealWallet(grid, name, !miner);
    const row = miner ? [...grid.querySelectorAll('.next-block-lane')].find(el => el.dataset.miner === name) : wallet;
    const icon = row?.querySelector('.card-kit-av');
    if (!shell || !icon) return;
    const target = visibleBox(icon);
    const shade = icon.style.getPropertyValue('--av-color');
    const delta = top - grid.getBoundingClientRect().top;
    const effects = [];
    let badge;
    if (field) {
      shell.append(fold);
      const fade = fold.animate([
        { opacity: .94, clipPath: 'inset(0 0 0% 0)' }, { opacity: 0, clipPath: 'inset(0 0 92% 0)' }
      ], { duration: 176, fill: 'forwards', easing: 'ease-out' });
      fade.onfinish = () => fold.remove();
      if (target) {
        badge = initial(icon, field, target);
        shell.append(badge);
        effects.push(reveal(icon, 49, 287));
      }
      // Closing the form can shorten the page at the bottom of the viewport.
      // Keep the chain attached to the cards during the resulting shift.
      const desk = grid.closest('.wb-main') || grid;
      if (Math.abs(delta) > 1) effects.push(desk.animate([
        { transform: `translateY(${delta}px)` }, { transform: 'none' }
      ], { duration: 296, easing: travel }));
    }
    if (target) {
      effects.push(reveal(row, 110, 130), highlightRow(row, shade, 222, 485));
      if (miner) {
        const track = row.querySelector('.next-block-track');
        effects.push(track.animate([
          { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }
        ], { duration: 251, delay: 155, fill: 'backwards', easing: 'ease-out' }),
          reveal(row.querySelector('.next-block-lane-end'), 124, 269));
        if (visibleBox(wallet)) effects.push(highlightRow(wallet, shade, 350, 506),
          wallet.querySelector('.card-kit-av').animate([{ scale: 1 }, { scale: 1.14, offset: .46 }, { scale: 1 }],
            { duration: 254, delay: 342 }));
      }
    }
    return () => {
      fold.remove();
      badge?.remove();
      for (const effect of effects) effect.cancel();
    };
  };
}
