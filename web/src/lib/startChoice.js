// The learner's answer to the first-visit question "Where do you want to start?"
// (components/StartChoice.jsx). Pure module: no React, no DOM. Storage is only touched
// through the object passed to load() and save().
//
//   'new'  Hashes are new to me: the Basics course in plain words.
//   'hash' I know what a hash is: the fingerprint scenes are skipped.
//   'play' Just let me play: the track starts at the first workbench mission; the course
//          and the labs before it stay one click away.

import { MISSIONS } from './missions.js';

export const START_KEY = 'proofofwork-start';

const CHOICES = Object.freeze(/** @type {const} */ (['new', 'hash', 'play']));
/** @typedef {typeof CHOICES[number]} Choice */
const HASH_SKIPS = Object.freeze(['see-a-fingerprint', 'change-one-letter']);
// Every mission before the first workbench mission, in track order.
const PLAY_SKIPS = Object.freeze(MISSIONS.slice(0, Math.max(0, MISSIONS.findIndex(mission => mission.view === 'workbench')))
  .map(mission => mission.id));

/** @param {string | null | undefined} value @returns {value is Choice} */
const isChoice = value => CHOICES.some(choice => choice === value);

/** The stored choice ('new' | 'hash' | 'play'), or null when missing, unknown or blocked. */
export function load(/** @type {Pick<Storage, 'getItem'> | null | undefined} */ storage) {
  try {
    const stored = storage?.getItem(START_KEY);
    return isChoice(stored) ? stored : null;
  } catch {
    return null;
  }
}

/** Stores a choice; returns false for an unknown choice or when storage is missing or refuses. */
export function save(/** @type {Pick<Storage, 'setItem'> | null | undefined} */ storage, /** @type {string} */ choice) {
  try {
    if (!storage || !isChoice(choice)) return false;
    storage.setItem(START_KEY, choice);
    return true;
  } catch {
    return false;
  }
}

/** The text tone of the mission texts (lib/missions.js, textOf): plain words for newcomers. */
export function toneOf(/** @type {Choice | null} */ choice) {
  return choice === 'new' ? 'plain' : 'technical';
}

/**
 * The tone of the Basics course itself. Its scenes speak in pictures (page, seal, roll), so
 * everyone gets the plain course except a visitor who said they know hashes.
 */
export function courseToneOf(/** @type {Choice | null} */ choice) {
  return choice === 'hash' ? 'technical' : 'plain';
}

/** The mission ids a choice skips (lib/missions.js, setSkipped): they replace earlier skips. */
export function skipsOf(/** @type {Choice | null} */ choice) {
  if (choice === 'hash') return [...HASH_SKIPS];
  return choice === 'play' ? [...PLAY_SKIPS] : [];
}
