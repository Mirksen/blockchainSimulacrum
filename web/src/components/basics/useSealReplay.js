import { useEffect, useState } from 'react';

// Only the scene commits repairs. This cursor projects intermediate pages
// without writing to the notebook, running a search or advancing a mission.
export function useSealReplay(pages) {
  const [repair, setRepair] = useState(null);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [slow, setSlow] = useState(false);
  const motion = globalThis.matchMedia?.('(prefers-reduced-motion: no-preference)').matches ?? false;
  const changed = repair?.changed ?? [];
  const count = changed.length;
  const running = playing && motion && step < count;
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setStep(n => n + 1), slow ? 1750 : 800);
    return () => clearTimeout(timer);
  }, [running, step, slow]);

  function start(result, original, zeros) {
    const changed = result.hashes.flatMap((tries, i) => tries ? [i] : []);
    setRepair({ hashes: result.hashes, total: result.total, original, before: pages, zeros, changed });
    setStep(motion ? 0 : changed.length);
    setPlaying(motion);
  }
  function seek(n) {
    setPlaying(false);
    setStep(n);
  }
  function toggle() {
    if (!motion) return seek(step === count ? 0 : step + 1);
    if (step === count) setStep(0);
    setPlaying(!running);
  }

  const pending = changed.slice(step);
  const shown = pages.map((page, i) => pending.includes(i) ? repair.before[i] : page);
  return { repair, start, clear: () => setRepair(null), shown, pending, step, count,
    last: changed[step - 1], motion, running, slow, setSlow, seek, toggle };
}
