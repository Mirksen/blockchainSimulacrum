import { describe, expect, it } from 'vitest';
import { activeMission, initialProgress, load, MISSIONS, reduce, save, setSkipped, SOLUTIONS } from '../lib/missions';
import { questions } from '../lib/missionQuestions';
import { COMPLETE } from './fixtures/missionEvents';

const guided = (state, event) => reduce(state, event, 'guided');
function reload(state) {
  const storage = new Map();
  const browser = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  expect(save(browser, state)).toBe(true);
  return load(browser);
}

// Synthetic paths, not people. Each one follows every physical step, without
// replacing a learner observation with a click, a navigation or an answer.
for (const path of ['novice', 'curious', 'student', 'expert']) {
  describe(path, () => {
    it('walks the whole track, separating predictions, observations and explanations', () => {
      let state = initialProgress();
      for (const { id, steps } of MISSIONS) {
        expect(activeMission(state)?.id).toBe(id);
        const q = questions[id];
        expect(new Set(q.options).size).toBe(2);
        expect(new Set(q.choices.map(([label]) => label)).size).toBe(3);
        expect(new Set(q.choices.map(([, why]) => why)).size).toBe(3);
        expect(q.ask).not.toBe(q.predict);
        const answer = { type: 'explain', id, choice: SOLUTIONS[id] };
        expect(guided(state, answer)).toBe(state);
        if (path !== 'expert') state = guided(state, { type: 'predict', id, choice: path === 'novice' ? 1 - q.expected : q.expected });
        const observed = new Set();
        for (const event of COMPLETE[id]) {
          observed.add(state.step);
          expect(guided(state, { type: 'navigate' })).toBe(state);
          expect(guided(state, { type: 'explain', id, choice: -1 })).toBe(state);
          if (path === 'curious') {
            const restored = reload(state);
            expect(restored.step).toBe(0);
            expect(restored.data).toEqual({});
            expect(activeMission(restored)?.id).toBe(id);
          }
          state = guided(state, event);
          expect(state.completed).not.toContain(id);
        }
        expect([...observed]).toEqual(steps.map((_, i) => i));
        expect(state.review).toBe(id);
        if (q.observed) {
          expect(state.observation).toBeDefined();
          expect(q.observed(state.observation)).not.toMatch(/undefined|NaN/);
        }
        expect(guided(state, { type: 'lesson_reset' })).toBe(state);
        expect(guided(state, { ...answer, id: 'foreign' })).toBe(state);
        if (path === 'student') {
          state = reload(state);
          expect(state.prediction).toBe(q.expected);
          expect(state.review).toBe(id);
          expect(state.observation).toBeUndefined();
        }
        for (const choice of [0, 1, 2].filter(i => i !== answer.choice)) {
          state = guided(state, { ...answer, choice });
          expect(state.retry).toBe(choice);
          expect(state.completed).not.toContain(id);
          expect(guided(state, COMPLETE[id].at(-1))).toBe(state);
        }
        state = guided(state, answer);
        expect(state.completed.at(-1)).toBe(id);
        expect(guided(state, answer)).toBe(state);
        expect(state.prediction).toBeUndefined();
        if (path === 'novice') state = reload(state);
      }
      expect(activeMission(state)).toBeNull();
    });
  });
}

it('never carries an old question into a different starting point or trusts an unrelated saved question', () => {
  const state = COMPLETE['copy-problem'].reduce(guided, initialProgress());
  expect(setSkipped(state, ['copy-problem']).review).toBeUndefined();
  expect(reload({ ...state, review: 'test-a-signature' })).toEqual(initialProgress());
  expect(reload({ ...state, prediction: 'bad' }).prediction).toBeUndefined();
});
