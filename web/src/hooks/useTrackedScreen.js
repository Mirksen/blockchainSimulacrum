import { useEffect, useRef } from 'react';
import { telemetry } from '../lib/telemetry';

// A screen can stay mounted while its experiment changes. React's Strict Mode
// replays effects, so remember the last committed screen on this mount.
export function useTrackedScreen(view, experiment) {
  const previous = useRef(null);
  useEffect(() => {
    const screen = experiment ?? view;
    if (previous.current === screen) return;
    previous.current = screen;
    if (experiment) void telemetry.track('experiment_opened', { view, experiment });
    else void telemetry.track('view_opened', { view });
  }, [view, experiment]);
}
