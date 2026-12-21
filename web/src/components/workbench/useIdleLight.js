import { useEffect, useState } from 'react';

// A phase, not a clock: the browser animates every lamp on this block together.
export function useIdleLight(model, enabled) {
  const [phase, setPhase] = useState(null);
  useEffect(() => {
    if (!enabled || !globalThis.IntersectionObserver) return;
    const motion = matchMedia('(prefers-reduced-motion: no-preference)');
    let visible = false;
    function sync() {
      setPhase(visible && motion.matches && !document.hidden ? Math.random() : null);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(model.current);
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [model, enabled]);
  return enabled ? phase : null;
}
