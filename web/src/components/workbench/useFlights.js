import { useEffect, useLayoutEffect, useRef, useCallback } from 'react';

// Load visual effects only in the simulator. A late chunk must never resurrect
// an old session or delay the ledger and its text feedback.
export function useFlights(session, moment) {
  const clock = useRef(null);
  useEffect(() => {
    if (!window.matchMedia) return;
    let mounted = true;
    import('./flightClock')
      .then(({ flightClock }) => {
        if (mounted) clock.current = flightClock();
      })
      .catch(() => {
        /* The static wallet indicators remain usable offline. */
      });
    const unsubscribe = session.subscribe((events, snapshot) => {
      const active = clock.current;
      if (!active || !events.length) return;
      if (!snapshot.chainValid || events.some((e) => e.type === 'reset' || e.type === 'block-remined')) {
        active.clear();
        return;
      }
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
      unsubscribe();
      clock.current?.dispose();
      clock.current = null;
    };
  }, [session]);
  useLayoutEffect(() => {
    if (moment?.winnerKey) clock.current?.reward();
  }, [moment]);
  return useCallback((tx, row) => clock.current?.payments([tx], 55, row), []);
}
