import { useCallback, useEffect, useRef, useState } from 'react';
import { INTRO_KEY } from '../../lib/introduction';
import { readFlag, writeFlag } from '../../lib/storedFlags';
import { telemetry } from '../../lib/telemetry';

/** @import { Session } from '../../lib/workbenchSession' */

const load = () => import('./Introduction');

/**
 * When the introduction runs (Introduction.jsx). It begins by itself once, when somebody
 * closes the welcome on a new chain, and from the menu at any time. It is no part of the first picture: it loads
 * while the welcome is read, and without it the visit goes on as it always did.
 * @param {Session} session
 * @param {{ free: boolean, welcome: boolean, newChain: boolean }} page  free: Panorama is open in free play. welcome: so is its welcome.
 */
export function useIntroduction(session, { free, welcome, newChain }) {
  const { actions } = session;
  const [run, setRun] = useState(/** @type {{ start: 'mine' | 'look' | 'menu', height: number } | null} */ (null));
  const [part, setPart] = useState(/** @type {Awaited<ReturnType<typeof load>> | null} */ (null));
  const told = useRef(false);
  const [begun, setBegun] = useState(false); // Where the browser keeps nothing, once in a visit.
  if (run && !free) setRun(null);
  const due = welcome && newChain && !begun && !readFlag(INTRO_KEY);
  useEffect(() => { if (due) load().catch(() => {}); }, [due]);
  function skip() {
    setBegun(true);
    writeFlag(INTRO_KEY, true);
  }
  const begin = useCallback((/** @type {'mine' | 'look' | 'menu'} */ start) => {
    // In the same step as the press: the first race begins with its first attempts.
    actions.setSlowMotion(true, { source: 'auto' });
    setRun({ start, height: session.getSnapshot().blocks.length });
  }, [actions, session]);
  useEffect(() => {
    if (!run) return undefined;
    let left = false, started = false;
    told.current = false;
    actions.setSlowMotion(true, { source: 'auto' });
    load().then(loaded => {
      if (left) return;
      // Somebody who was faster than the network does something else by now.
      if (document.querySelector(run.start === 'menu' ? 'dialog[open]' : 'dialog[open], .top-bar-menu')) { setRun(null); return; }
      started = true;
      setBegun(true);
      setPart(loaded);
      void telemetry.track('introduction_started', { source: run.start === 'menu' ? 'manual' : 'auto' });
    }, () => { if (!left) setRun(null); });
    return () => {
      left = true;
      actions.setSlowMotion(false, { source: 'auto' });
      // Leaving the page ends it for good too, like the tour.
      if (!started) return;
      writeFlag(INTRO_KEY, true);
      if (!told.current) void telemetry.track('introduction_ended', { reason: 'left_view' });
    };
  }, [run, actions]);
  const end = useCallback((/** @type {'done' | 'skip' | 'stopped' | 'left_view'} */ reason, /** @type {import('../../lib/introduction').Stop} */ stop) => {
    told.current = true;
    void telemetry.track('introduction_ended', { reason, stop });
    setRun(null);
    requestAnimationFrame(() => document.getElementById('workbench')?.focus({ preventScroll: true }));
  }, []);
  return { introduction: run && part ? { Part: part.default, props: { session, ...run, onEnd: end } } : null, introducing: run !== null, due, begin, skip };
}
