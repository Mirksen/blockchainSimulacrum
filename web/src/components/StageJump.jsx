import { useLayoutEffect, useRef, useState } from 'react';
import { onResize } from '../lib/onResize';

// A free-play card needs its start in view, a single button its full height.
// Measure without the shortcut's own height so resizing cannot make it stick.
export function StageJump({ target, children }) {
  const button = useRef(null);
  const [needed, setNeeded] = useState(false);
  // The task stands below this link, so React fills its ref only after this effect has run. The second
  // pass has it, and still comes before the page is drawn.
  const [again, setAgain] = useState(false);
  useLayoutEffect(() => {
    const link = button.current;
    function measure() {
      const task = target.current;
      if (!task) { setAgain(true); return; }
      const offset = link.offsetHeight + (parseFloat(getComputedStyle(link).marginTop) || 0);
      const { top, bottom } = task.getBoundingClientRect();
      const fold = window.innerHeight - window.scrollY + offset;
      setNeeded(task.matches('button') ? bottom > fold : top >= fold);
    }
    measure();
    const stop = onResize([link.closest('.stage-view')], measure);
    window.addEventListener('resize', measure);
    return () => { stop(); window.removeEventListener('resize', measure); };
  }, [target, again]);
  return <button ref={button} className="btn btn-default stage-jump" type="button" hidden={!needed} onClick={() => {
    const task = target.current;
    const choice = task.matches('button') ? task
      : task.querySelector('input:checked, button[aria-pressed="true"]') ?? task.querySelector('input, button');
    choice?.focus({ preventScroll: true });
    task.scrollIntoView({ block: 'center' });
  }}>{children} <span aria-hidden="true">↓</span></button>;
}
