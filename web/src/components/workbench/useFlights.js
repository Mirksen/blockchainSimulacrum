import { useEffect, useLayoutEffect, useRef, useCallback } from 'react';

// Read the winner while the lane still shows this round. The next search
// can replace it before the effects chunk has even finished loading.
function captureReward() {
  const lane = document.querySelector('[data-win] [data-round=last] .next-block-lane.is-winner');
  const target = document.querySelector('.wallets-card-row[data-won]');
  if (!lane || !target) return;
  const name = lane.dataset.miner;
  if (target.querySelector('.wallets-card-nm')?.textContent !== name) return;
  const source = lane.querySelector('.next-block-who')?.firstElementChild;
  const dest = target.querySelector('.card-kit-av');
  if (!dest || !source) return;
  const panel = lane.closest('.wb-next');
  const box = source.getBoundingClientRect();
  return {
    target, dest, name, panel, block: panel.dataset.win,
    launch: panel.getBoundingClientRect(),
    startPoint: [box.x + box.width / 2, box.y + box.height / 2],
    right: lane.getBoundingClientRect().right,
  };
}

// Load visual effects only in the simulator. A late chunk must never resurrect
// an old session or delay the ledger and its text feedback.
export function useFlights(session, moment, panorama = false) {
  const clock = useRef(null);
  useEffect(() => {
    if (!window.matchMedia) return;
    let mounted = true;
    const pending = [];
    const clear = () => { pending.length = 0; };
    const enqueue = (play) => {
      if (!document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        pending.push(play);
      }
    };
    clock.current = {
      clear,
      reward: (origin) => enqueue((active) => active.reward(origin)),
      payments: (...args) => enqueue((active) => active.payments(...args)),
      dispose: clear,
    };
    document.addEventListener('visibilitychange', clear);
    import('./flightClock')
      .then(({ flightClock }) => {
        if (!mounted) return;
        const active = flightClock();
        clock.current = active;
        for (const play of pending.splice(0)) play(active);
      })
      .catch(() => {
        // An offline visitor still gets the static wallet indicators.
        if (mounted) {
          clock.current?.dispose();
          clock.current = null;
        }
      })
      // Now the clock watches the page itself. After leaving, the cleanup below has removed it already.
      .finally(() => { if (mounted) document.removeEventListener('visibilitychange', clear); });
    const unsubscribe = session.subscribe((events, snapshot) => {
      const active = clock.current;
      if (!active || !events.length) return;
      if (!snapshot.chainValid || events.some((e) => e.type === 'reset' || e.type === 'block-remined')) {
        active.clear();
        return;
      }
      if (panorama) return;
      const demo = events.some((e) => e.type === 'block-accepted' && e.demo);
      const created = events.find((e) => e.type === 'transaction-created');
      if (!demo && !created) return;
      const batch = demo
        ? snapshot.memPool
        : created.tx
          ? [created.tx]
          : created.count
            ? snapshot.memPool.slice(-created.count)
            : [];
      active.payments(
        batch.map((tx) => snapshot.describeTx(tx)),
        demo ? (snapshot.repeating ? 120 : 1170) : 75,
      );
    });
    return () => {
      mounted = false;
      document.removeEventListener('visibilitychange', clear);
      unsubscribe();
      clock.current?.dispose();
      clock.current = null;
    };
  }, [session, panorama]);
  useLayoutEffect(() => {
    if (panorama && moment?.payments?.length) clock.current?.payments(moment.payments, 60, null, true);
    if (!moment || moment.replay || !clock.current) return;
    if (moment.winnerKey) {
      const origin = captureReward();
      if (origin) clock.current.reward(origin);
    }
    // Never queue a second landing if the lazy renderer misses the start of the CSS drop.
    if (panorama) {
      const block = document.querySelector(`.chain-band-item.is-found[data-index="${moment.index}"] .block-assembly`);
      return clock.current.forge?.(block, moment.index);
    }
  }, [moment, panorama]);
  return useCallback((tx, row) => clock.current?.payments([tx], 55, row), []);
}
