import { useEffect, useRef, useSyncExternalStore } from 'react';
import { telemetry } from '../lib/telemetry';

// A screen can stay mounted while its experiment changes. React's Strict Mode
// replays effects, so remember the last committed screen on this mount.
/**
 * @import { Properties } from '../lib/telemetry'
 * @type {(view: Properties<'view_opened'>['view'], experiment?: Properties<'experiment_opened'>['experiment']) => void}
 */
export function useTrackedScreen(view, experiment) {
  const { enabled, visit } = useSyncExternalStore(telemetry.subscribe, telemetry.getSnapshot);
  const previous = useRef(/** @type {string | null} */ (null));
  useEffect(() => {
    if (!enabled) return;
    const screen = `${visit}:${view}:${experiment ?? ''}`;
    if (previous.current === screen) return;
    previous.current = screen;
    if (experiment) void telemetry.track('experiment_opened', { view, experiment });
    else void telemetry.track('view_opened', { view });
  }, [view, experiment, enabled, visit]);
}
