import { useLayoutEffect, useRef, useState } from 'react';

// A free-play card needs its start in view, a single button its full height.
// Measure without the shortcut's own height so resizing cannot make it stick.
export function StageJump({ target, children }) {
  const button = useRef(null);
  const [needed, setNeeded] = useState(false);
  useLayoutEffect(() => {
    const link = button.current;
    function measure() {
      const task = target.current;
      if (!task) return;
      const offset = link.offsetHeight + (parseFloat(getComputedStyle(link).marginTop) || 0);
      const { top, bottom } = task.getBoundingClientRect();
      const fold = window.innerHeight - window.scrollY + offset;
      setNeeded(task.matches('button') ? bottom > fold : top >= fold);
    }
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(link.closest('.stage-view'));
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, [target]);
  return <button ref={button} className="btn btn-default stage-jump" type="button" hidden={!needed} onClick={() => {
    const task = target.current;
    const choice = task.matches('button') ? task
      : task.querySelector('input:checked, button[aria-pressed="true"]') ?? task.querySelector('input, button');
    choice?.focus({ preventScroll: true });
    task.scrollIntoView({ block: 'center' });
  }}>{children} <span aria-hidden="true">↓</span></button>;
}
