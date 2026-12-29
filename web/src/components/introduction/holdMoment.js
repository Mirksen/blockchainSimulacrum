import { clock, momentNow } from '../workbench/momentClock';

// The introduction holds the moment of a found block (workbench/momentClock.js), lets it go on a little and
// holds it again. The flashes of the wallets are CSS animations. They start with the block and follow.
let begun = 0;
let run = 0;
const flashes = () => (document.querySelector('.wb-wallets')?.getAnimations?.({ subtree: true }) ?? [])
  .filter(animation => /** @type {CSSAnimation} */ (animation).animationName?.startsWith('nova'));

function follow() {
  const mine = ++run;
  const keep = () => {
    if (mine !== run || clock.still === null) return;
    for (const flash of flashes()) {
      flash.pause();
      flash.currentTime = clock.still - begun;
    }
    requestAnimationFrame(keep);
  };
  keep();
}

/** Stops the moment where it begins. */
export function holdMoment() {
  begun = clock.still = momentNow();
  follow();
}

/** Lets it run again from where it stands. */
export function releaseMoment() {
  if (clock.still === null) return;
  run++;
  clock.lost = performance.now() - clock.still;
  clock.still = null;
  for (const flash of flashes()) flash.play();
}

/** On to `ms` after the hold, slowing down like a hand on a wheel, and still again. @type {(ms: number, took: number) => Promise<void>} */
export function glideTo(ms, took) {
  if (clock.still === null) return Promise.resolve();
  const from = clock.still, to = begun + ms, start = performance.now();
  return new Promise(done => {
    const step = () => {
      if (clock.still === null) return done(); // Somebody let it run meanwhile.
      const part = Math.min(1, (performance.now() - start) / took);
      clock.still = from + (to - from) * (1 - (1 - part) ** 2.2);
      if (part < 1) requestAnimationFrame(step);
      else done();
    };
    step();
  });
}
