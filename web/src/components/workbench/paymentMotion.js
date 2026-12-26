import { canMove, inertCopy, reveal, travel, visibleBox } from './motion';

// The mempool is fee-ordered. A new payment need not be the first row,
// or even the one the user is following.
export function paymentMotion(card, row, finish) {
  const form = card.querySelector('.mempool-card-form');
  const height = form.getBoundingClientRect().height;
  const fold = form.animate([
    { marginBottom: '0px', clipPath: 'inset(0 0 0% 0)', opacity: 1 },
    { marginBottom: `-${height}px`, clipPath: 'inset(0 0 100% 0)', opacity: 0 }
  ], { duration: 346, easing: 'cubic-bezier(.35,.03,.24,1)', fill: 'forwards' });
  fold.onfinish = finish;
  if (row) {
    const avatar = row.querySelector('.tx-to .card-kit-av');
    const color = avatar?.style.getPropertyValue('--av-color') || 'var(--blue)';
    const list = row.parentElement;
    // Scroll only the queue, never the surrounding page or a pinned payment.
    const top = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (top < 0) list.scrollTop += top;
    else if (top + row.offsetHeight > list.clientHeight) list.scrollTop += top + row.offsetHeight - list.clientHeight;
    // Make room even when this particular row takes the list past its cap.
    if (list.scrollHeight - row.offsetHeight < list.clientHeight) {
      row.animate([{ marginBottom: `-${row.offsetHeight}px` }, { marginBottom: '0px' }],
        { delay: 200, duration: 146, fill: 'backwards', easing: 'cubic-bezier(.35,.03,.24,1)' });
    }
    row.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
      { delay: 222, duration: 154, fill: 'backwards', easing: 'ease-out' });
    row.animate([{}, { offset: .2, backgroundColor: `color-mix(in srgb, ${color} 22%, transparent)`,
      boxShadow: `inset 4px 0 ${color}` }, {}], { duration: 740, delay: 243, easing: 'ease-out' });
    avatar?.animate([{ scale: '.86' }, { scale: '1.12', offset: .4 }, { scale: '1' }], { duration: 288, delay: 252 });
    card.querySelector('.card-kit-pill')?.animate([{ scale: '.98' }, { scale: '1.09', offset: .4 }, { scale: '1' }],
      { duration: 278, delay: 159 });
  }
  return () => {
    fold.onfinish = null;
    fold.cancel();
  };
}

export function previewRate(previous, plan, fee, change) {
  if (!plan || !previous || previous.feeRate === plan.feeRate || !canMove(fee)) return;
  const light = (node, delay) => node.animate([{},
    { backgroundColor: 'var(--blue-bg)', color: 'var(--proof-color)', boxShadow: '0 0 0 3px var(--blue-bg)', offset: .18 },
    { backgroundColor: 'var(--blue-bg)', color: 'var(--blue)', offset: .62 }, {}
  ], { duration: 638, delay, easing: 'ease-out' });
  if (previous.fee !== plan.fee) light(fee, 0);
  if (previous.change !== plan.change) light(change, 114);
}

// Capture only the stop button action. Losing the payment on reset or
// following a different one must not play an unfollow animation.
export function prepareStop(card) {
  const shell = card?.closest('.app-shell');
  if (!shell || !canMove(card)) return;
  const banner = card.querySelector('.follow-payment');
  const box = visibleBox(banner);
  if (!box) return;
  const list = card.querySelector('.mempool-card-list');
  const current = list.querySelector('[aria-current=true]');
  const row = current?.closest('li');
  const top = list.getBoundingClientRect().top;
  const cover = document.createElement('div');
  cover.className = 'follow-exit';
  cover.inert = true;
  cover.setAttribute('aria-hidden', 'true');
  cover.style.cssText = `position:fixed;pointer-events:none;overflow:hidden;container:mempool-card / inline-size;
    left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px`;
  cover.append(inertCopy(banner));
  return () => {
    const delta = top - list.getBoundingClientRect().top;
    shell.append(cover);
    const fade = cover.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-5px)' }],
      { duration: 171, delay: 58, fill: 'forwards', easing: 'ease-out' });
    fade.onfinish = () => cover.remove();
    const effects = [
      reveal(card.querySelector('.mempool-card-follow-hint'), 145, 145),
      list.animate([{ marginTop: delta + 'px' }, { marginTop: '0px' }],
        { duration: 260, delay: 55, fill: 'backwards', easing: 'ease-out' }),
      current?.querySelector('b').animate([
        { textDecoration: 'underline var(--text)' }, { textDecoration: 'underline transparent' }
      ], { duration: 186 }),
      row?.animate([{ boxShadow: 'inset 3px 0 var(--blue)' }, { boxShadow: 'inset 0 0 transparent' }],
        { duration: 170, easing: travel })
    ];
    return () => {
      cover.remove();
      for (const effect of effects) effect?.cancel();
    };
  };
}
