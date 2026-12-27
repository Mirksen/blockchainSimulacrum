import { CHAIN_EXPERIMENTS, MISSIONS } from './missions.js';

/**
 * @import { ChainExperiment, MissionId } from './missions.js'
 * @typedef {MissionId | 'bridge'} SceneId  A scene of the Basics course; the Bridge is no mission.
 * Where a link leads. `id` is null when the path names no lesson of its view.
 * @typedef {{ view: 'basics', id: SceneId | null } | { view: 'chain-lab', id: ChainExperiment | null }} Lesson
 * A page of the app. A view with lessons is always named together with one, so that a link cannot forget it and
 * show the last lesson. `null` asks for just that: the experiment that is open, or the active scene.
 * @typedef {['basics', SceneId | null] | ['chain-lab', ChainExperiment | null]
 *   | ['start' | 'page-challenge' | 'workbench' | 'hash-lab' | 'pool']} Route
 * @typedef {(...route: Route) => void} Navigate
 */

/** @type {Record<Lesson['view'], readonly string[]>} */
const lessons = {
  basics: [...MISSIONS.filter(mission => mission.view === 'basics').map(mission => mission.id), 'bridge'],
  'chain-lab': CHAIN_EXPERIMENTS
};

/** @param {string} view @returns {view is Lesson['view']} */
const hasLessons = view => Object.hasOwn(lessons, view);

// Only curriculum IDs can cross a link. No answers, proofs or saved simulator state.
export function learningLink(/** @type {string} */ path) {
  const [view, id, ...extra] = path.split('/');
  if (!hasLessons(view)) return null;
  return /** @type {Lesson} the id is on the list of its view */ ({ view, id: !extra.length && lessons[view].includes(id) ? id : null });
}

export function lessonHash(/** @type {string} */ view, /** @type {string | null | undefined} */ id) {
  return '#/' + view + (id && hasLessons(view) && lessons[view].includes(id) ? '/' + id : '');
}
