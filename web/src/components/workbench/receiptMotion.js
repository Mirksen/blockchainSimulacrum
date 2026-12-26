import { canMove, reveal, travel, visibleBox } from './motion';

// A receipt can also be opened from a block, a wallet or the follow banner.
// Only a click on an actual payment row has a short amount to carry across.
export function enterReceipt(value, origin) {
  if (!canMove(value)) return;
  const dialog = value.closest('dialog');
  const end = visibleBox(value);
  const start = origin?.box;
  const short = origin?.node.textContent.trim();
  const amount = value.textContent;
  if (!start || !end || !visibleBox(origin.node) || !short || !amount.startsWith(short)) {
    reveal(dialog, 150);
    return;
  }

  // The dialog is in the top layer. Its scrolling panel would clip the flight.
  const flyer = document.createElement('span');
  flyer.className = 'receipt-amount';
  flyer.inert = true;
  flyer.setAttribute('aria-hidden', 'true');
  const style = getComputedStyle(value);
  Object.assign(flyer.style, {
    position: 'fixed', pointerEvents: 'none', whiteSpace: 'nowrap', transformOrigin: 'left center',
    left: end.left + 'px', top: end.top + 'px', fontFamily: style.fontFamily, fontSize: style.fontSize,
    lineHeight: style.lineHeight, letterSpacing: style.letterSpacing, fontWeight: style.fontWeight,
    fontVariantNumeric: 'tabular-nums', borderRadius: '16px'
  });
  const digits = document.createElement('span');
  const zeros = document.createElement('span');
  digits.textContent = short;
  zeros.textContent = amount.slice(short.length);
  flyer.append(digits, zeros);
  dialog.append(flyer);
  const scale = start.width / digits.getBoundingClientRect().width;
  const x = start.left - end.left;
  const y = start.top - end.top + (start.height - end.height) / 2;
  flyer.animate([
    { transform: `translate(${x}px,${y}px) scale(${scale})`, backgroundColor: 'transparent' },
    { backgroundColor: 'var(--panel)', offset: .34 },
    { transform: 'none', backgroundColor: 'transparent' }
  ], { duration: 317, easing: travel });
  reveal(zeros, 104, 194);
  const fade = flyer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 70, delay: 255, fill: 'forwards' });
  fade.onfinish = () => flyer.remove();
  dialog.animate([{ backgroundColor: 'transparent' }, {}], { duration: 143 });
  value.closest('.transaction-details-modal').animate([
    { transform: 'translateY(8px)', opacity: 0 }, { transform: 'none', opacity: 1 }
  ], { duration: 186, easing: 'ease-out' });
  reveal(value, 91, 251);
  reveal(dialog.querySelector('.details-modal-amount-label'), 117, 166);
  for (const child of dialog.querySelectorAll('.details-modal-body > :not(.details-modal-amount)')) reveal(child, 186, 126);
  const restore = reveal(origin.node, 108, 209);
  return () => {
    restore.cancel();
    flyer.remove();
  };
}
