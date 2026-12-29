// The time of what a found block sets in motion: the reward and the payments on their way, the receipt in the
// mempool and the flashes of the wallets. It runs with the page, unless the introduction holds it to explain
// what is under way (components/introduction/holdMoment.js). The landing of the block itself does not follow it.

/**
 * `still`: the time it stands at, or null while it runs. `lost`: how far it is behind the page by now.
 * `sky`: where the sparks fly while the page is dark, instead of over the whole page.
 * @type {{ still: number | null, lost: number, sky: Element | null }}
 */
export const clock = { still: null, lost: 0, sky: null };

export const momentNow = () => clock.still ?? performance.now() - clock.lost;

const LOOK_MS = 60;

/** Calls `done` once the moment is `ms` older, and returns how to cancel that. @type {(ms: number, done: () => void) => () => void} */
export function afterMoment(ms, done) {
  const behind = () => performance.now() - momentNow();
  let waited = behind();
  const look = () => {
    const more = behind() - waited;
    if (more < 1) return done();
    const next = clock.still === null ? more : Math.min(more, LOOK_MS);
    waited += next;
    timer = setTimeout(look, next);
  };
  let timer = setTimeout(look, ms);
  return () => clearTimeout(timer);
}
