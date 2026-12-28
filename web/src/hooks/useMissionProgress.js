import { useCallback, useEffect, useRef, useState } from 'react';
import { activeMission, activeStep, load, reduce, save, setSkipped } from '../lib/missions';
import { skipsOf } from '../lib/startChoice';
import { telemetry } from '../lib/telemetry';

/** @import { LessonEvent, Mission, Step } from '../lib/missions' */

export function useMissionProgress(/** @type {Storage | null} */ storage) {
  const [progress, setProgress] = useState(() => load(storage));
  // One ref for the current model so multiple observations in one browser action
  // are reduced in order, even when React batches the resulting render.
  const current = useRef(progress);
  const started = useRef(new Map());
  const [saved, setSaved] = useState(false);
  useEffect(() => { setSaved(save(storage, current.current)); }, [storage, progress]);

  const seen = useCallback((/** @type {Mission | null | undefined} */ mission, /** @type {Step} */ step) => {
    const { enabled, visit } = telemetry.getSnapshot();
    if (!mission || !enabled || started.current.get(mission.id) === visit) return;
    started.current.set(mission.id, visit);
    void telemetry.track('mission_started', { mission: mission.id, step: step.id });
  }, []);

  const report = useCallback((/** @type {LessonEvent} */ event) => {
    const before = current.current;
    const after = reduce(before, event, 'guided');
    if (after === before) return;
    current.current = after;
    setProgress(after);
    const active = activeStep(before);
    if (!active) return;
    const { mission, step } = active;
    const completed = after.completed.includes(mission.id);
    if (completed) void telemetry.track('mission_completed', { mission: mission.id });
    if (!before.review && (after.review || after.step > before.step)) {
      seen(mission, step);
      const end = after.review ? mission.steps.length : after.step;
      for (const finished of mission.steps.slice(before.step, end)) {
        void telemetry.track('mission_step_completed', { mission: mission.id, step: finished.id });
      }
    }
  }, [seen]);

  const choose = useCallback((/** @type {import('../lib/startChoice').Choice} */ choice) => {
    const before = current.current;
    const after = setSkipped(before, skipsOf(choice));
    if (after === before) return;
    current.current = after;
    setProgress(after);
    if (choice !== 'new') for (const mission of after.skipped) { // A newcomer skips nothing.
      if (!before.skipped.includes(mission)) void telemetry.track('mission_skipped', { mission, choice, reason: 'route' });
    }
    const previous = activeMission(before);
    if (previous && after.skipped.includes(previous.id)) started.current.delete(previous.id);
  }, []);

  return { progress, saved, report, choose, seen };
}
