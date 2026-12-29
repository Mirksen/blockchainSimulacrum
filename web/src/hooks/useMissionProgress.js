import { useCallback, useEffect, useRef, useState } from 'react';
import { activeMission, activeStep, joinProgress, load, reduce, save, setSkipped, STORAGE_KEY } from '../lib/missions';
import { skipsOf } from '../lib/startChoice';
import { telemetry } from '../lib/telemetry';

/** @import { LessonEvent, Mission, Step } from '../lib/missions' */

const savedText = (/** @type {Storage | null} */ storage) => { try { return storage?.getItem(STORAGE_KEY) ?? null; } catch { return null; } };

export function useMissionProgress(/** @type {Storage | null} */ storage) {
  const [progress, setProgress] = useState(() => load(storage));
  // One ref for the current model so multiple observations in one browser action
  // are reduced in order, even when React batches the resulting render.
  const current = useRef(progress);
  const started = useRef(new Map());
  const [saved, setSaved] = useState(false);
  // What this tab last saw stored; anything else was saved by another tab.
  const known = useRef(/** @type {string | null | undefined} */ (undefined));
  // Progress that only repeats what is stored. Saving it would close a case open in the other tab.
  const repeated = useRef(/** @type {typeof progress | null} */ (null));
  // This tab saves its whole progress, so it first takes over what others completed meanwhile.
  const latest = useCallback(() => {
    const text = savedText(storage);
    if (known.current !== undefined && text !== null && text !== known.current) {
      known.current = text;
      const stored = load(storage);
      const joined = joinProgress(current.current, stored);
      if (joined !== current.current && joined.completed.length === stored.completed.length) repeated.current = joined;
      current.current = joined;
      setProgress(joined);
    }
    return current.current;
  }, [storage]);
  useEffect(() => {
    if (latest() === repeated.current) return;
    setSaved(save(storage, current.current));
    known.current = savedText(storage);
  }, [latest, storage, progress]);
  useEffect(() => {
    const hear = () => {
      const own = latest();
      // The other tab saved before it heard of what was completed here: save it again.
      if (savedText(storage) === null || load(storage).completed.length >= own.completed.length) return;
      setSaved(save(storage, own));
      known.current = savedText(storage);
    };
    globalThis.addEventListener('storage', hear);
    return () => globalThis.removeEventListener('storage', hear);
  }, [latest, storage]);

  const seen = useCallback((/** @type {Mission | null | undefined} */ mission, /** @type {Step} */ step) => {
    const { enabled, visit } = telemetry.getSnapshot();
    if (!mission || !enabled || started.current.get(mission.id) === visit) return;
    started.current.set(mission.id, visit);
    void telemetry.track('mission_started', { mission: mission.id, step: step.id });
  }, []);

  const report = useCallback((/** @type {LessonEvent} */ event) => {
    const before = latest();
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
  }, [latest, seen]);

  const choose = useCallback((/** @type {import('../lib/startChoice').Choice} */ choice) => {
    const before = latest();
    const after = setSkipped(before, skipsOf(choice));
    if (after === before) return;
    current.current = after;
    setProgress(after);
    if (choice !== 'new') for (const mission of after.skipped) { // A newcomer skips nothing.
      if (!before.skipped.includes(mission)) void telemetry.track('mission_skipped', { mission, choice, reason: 'route' });
    }
    const previous = activeMission(before);
    if (previous && after.skipped.includes(previous.id)) started.current.delete(previous.id);
  }, [latest]);

  return { progress, saved, report, choose, seen };
}
