import { CHAIN_EXPERIMENTS, MISSIONS } from './missions.js';

const lessons = {
  basics: [...MISSIONS.filter(mission => mission.view === 'basics').map(mission => mission.id), 'bridge'],
  'chain-lab': CHAIN_EXPERIMENTS
};

// Only curriculum IDs can cross a link. No answers, proofs or saved simulator state.
export function learningLink(path) {
  const [view, id, ...extra] = path.split('/');
  if (!Object.hasOwn(lessons, view)) return null;
  return { view, id: !extra.length && lessons[view].includes(id) ? id : null };
}

export function lessonHash(view, id) {
  return '#/' + view + (id && Object.hasOwn(lessons, view) && lessons[view].includes(id) ? '/' + id : '');
}
