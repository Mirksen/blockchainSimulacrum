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
