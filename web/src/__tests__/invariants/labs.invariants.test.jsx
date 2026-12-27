// @vitest-environment jsdom
//
// Every mission in the Basics course and the labs, worked on by a learner without a plan. What
// broke before: a scene that could not be finished in another order, a mission that only luck
// could finish, an edit or a scene that counted for a mission it did not belong to, a reset that
// left the mission at a step without its evidence, and a finished step that threw results away.
// The missions, their places and their controls come from the app, so a new one is included.
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FIELDS, answerQuestion, click, closeBrowser, controls, goTo, loadParts, nameOf, openBrowser, progress, seeded, textOf, type,
  visit } from './visit';
import { addressOf, begin, changed, finished, lab, learner, marked, offered, place } from './learner';
import { MISSIONS, textOf as wordsOf } from '../../lib/missions';
import { textHash } from '../../lib/textHash';

beforeAll(loadParts);
beforeEach(() => openBrowser());
afterEach(closeBrowser);

const LABS = MISSIONS.filter(mission => mission.view !== 'workbench');
const named = list => list.map(mission => [mission.id, mission]);

describe('mission in a lab', () => {
  let kept = 0;
  let begun = 0;
  let typed = 0;
  // What a learner has produced: values typed, hashes made, rows of a table of results.
  const produced = () => [...controls(lab(), FIELDS).map(field => field.value), ...textOf(lab()).match(/[0-9a-f]{12,}/g) ?? [],
    ...[...lab().querySelectorAll('tbody tr')].map(textOf)].filter(Boolean);

  it.each(named(LABS))('%s can be finished after anything the view offers, whatever the luck', async (id, mission) => {
    let chance = true;
    for (const [seed, luck, name] of [[1, null, 'mixed luck'], [2, 0, 'low draws'], [3, 1, 'high draws']]) {
      if (!chance) break; // Nothing was drawn in the first walk: luck has no part in this mission.
      closeBrowser();
      openBrowser({ seed });
      visit.luck = luck;
      await begin(mission);
      const { draws } = visit;
      const hand = learner(seeded(seed * 7919));
      for (let i = 0; i < 6 && !finished(id); i++) await hand.wander();
      for (let i = 0; i < 250 && !finished(id); i++) await hand.follow();
      chance = visit.draws > draws;
      expect(finished(id), `${id} with ${name} is still at ${place()} after: ${hand.steps.join(', ')}`).toBe(true);
      if (!progress().review) continue;
      const made = produced();
      await answerQuestion();
      const left = `${textOf(lab())}\n${produced().join('\n')}`;
      expect(made.filter(entry => !left.includes(entry)), `${id}: gone from the lab once the last question is answered`).toEqual([]);
      kept += made.length;
    }
  });
  it('has results to keep', () => { expect(kept, 'values, hashes and table rows checked in the walks above').toBeGreaterThan(40); });

  // A mission past its first step: what a scene that has nothing to do with it must leave alone.
  const LONG = LABS.filter(mission => mission.steps.length > 1);
  const RESET = /\b(reset|clear|start over|replay example)\b/i;
  const resets = () => controls(lab(), 'button').filter(control => RESET.test(nameOf(control)));
  async function halfway(mission) {
    await begin(mission);
    const hand = learner(seeded(5));
    for (let i = 0; i < 200 && progress().step === 0; i++) await hand.follow();
    expect(progress().step, `${mission.id} got past its first step`).toBeGreaterThan(0);
    return hand;
  }
  const state = () => { const { step, data, completed, skipped, review } = progress(); return { step, data, completed, skipped, review }; };

  it.each(named(LONG))('%s begins its second step with something to do there, whatever came first', async (id, mission) => {
    // First everything the step does not point at, once, from the first to the last and back, then by chance.
    for (const [at, order] of [list => list[0], list => list.at(-1), null, null].entries()) {
      closeBrowser();
      openBrowser({ seed: at + 1 });
      await begin(mission);
      const begun = () => progress().step > 0 || finished(id);
      const hand = learner(seeded((at + 1) * 104729), begun);
      const tried = new Set();
      for (let i = 0; order && i < 30 && !begun(); i++) {
        const next = order(offered().filter(control => !tried.has(nameOf(control)) && !control.closest('[data-coach-target].is-active')));
        if (!next) break;
        tried.add(nameOf(next));
        await hand.handle(next);
      }
      for (let i = 0; i < 100 && !begun(); i++) await (!order && i < 6 ? hand.wander() : hand.follow());
      expect(progress().step, `${id} got to its second step`).toBe(1);
      expect(marked().flatMap(mark => controls(mark)).length, `${id}: nothing in "${marked().map(mark => mark.dataset.coachTarget)}", where step 2 points, can be used after: ${hand.steps.join(', ')}`)
        .toBeGreaterThan(0);
    }
  });

  it.each(named(LONG))('%s hears nothing from another scene', async (id, mission) => {
    const places = [...new Set(LABS.map(addressOf))].filter(address => address !== addressOf(mission));
    await halfway(mission);
    let resetting = 0;
    for (const [at, address] of places.entries()) {
      await goTo(address);
      // Leaving an experiment of the Chain lab may start its mission over. That is over now.
      const arrived = state();
      if (arrived.step > 0) begun++;
      const hand = learner(seeded(at));
      for (let i = 0; i < 2; i++) await hand.wander();
      for (const reset of resets()) {
        hand.steps.push(`press "${nameOf(reset)}"`);
        await click(reset);
        resetting++;
      }
      expect(state(), `the mission ${id} changed in ${address} after: ${hand.steps.join(', ')}`).toEqual(arrived);
    }
    expect(places.length, 'other scenes and experiments').toBeGreaterThanOrEqual(10);
    expect(resetting, 'reset controls used there').toBeGreaterThanOrEqual(8);
  });

  it('visits other scenes in the middle of a mission', () => { expect(begun, 'visits with a mission past its first step').toBeGreaterThan(60); });

  it.each(named(LONG))('%s starts over with every reset of its lab', async (id, mission) => {
    await halfway(mission);
    const names = resets().map(nameOf);
    for (const [at, name] of names.entries()) {
      if (at) await halfway(mission);
      const { step } = progress();
      await click(resets().find(control => nameOf(control) === name));
      expect(progress().step, `${id} stays at step ${step + 1} although "${name}" removed what the step refers to`).toBe(0);
    }
    if (mission.view === 'basics') expect(names.length, `${id} has a reset control`).toBeGreaterThan(0);
  });

  // Nobody types a word at once. What a lab keeps from the visitor, a first text or its hash, is what
  // was there when the visitor said so, and never the first letters on the way to it. The hash of
  // "gui" starts with a zero: whoever counts each letter as a try has won by typing "guitar".
  it.each(named(LABS))('%s keeps no half-typed word', async (id, mission) => {
    const WORD = 'guitar';
    const halves = Array.from({ length: WORD.length - 1 }, (_, index) => WORD.slice(0, index + 1));
    const hashes = halves.map(half => textHash(half).slice(0, 12));
    const fields = () => offered().filter(field => field.matches('textarea, input[type="text"], input:not([type])') && !field.inputMode);
    await begin(mission);
    for (let at = 0; at < fields().length; at++) {
      const name = nameOf(fields()[at]);
      for (let end = 1; end <= WORD.length; end++) await type(fields()[at], WORD.slice(0, end));
      const shown = [...lab().querySelectorAll('*')].map(element => ({ element, text: element.textContent.trim() }));
      expect(shown.filter(({ text }) => halves.includes(text)).map(({ element }) => element.outerHTML.slice(0, 120)), `${id}: a piece of "${WORD}" typed into "${name}"`).toEqual([]);
      expect(shown.filter(({ element, text }) => !element.children.length && hashes.some(hash => text.replace(/\s/g, '').startsWith(hash))).map(({ text }) => text.slice(0, 80)), `${id}: the hash of a piece of "${WORD}" typed into "${name}"`).toEqual([]);
      typed++;
    }
  });
  it('has words to type', () => { expect(typed).toBeGreaterThan(5); });

  // A step whose words ask for one character: two of them are another experiment.
  const ONE = MISSIONS.flatMap(mission => mission.steps.map((step, index) => [step.id, index, mission])
    .filter(([, index]) => /\bone character\b/i.test(wordsOf(mission.steps[index].text))));
  it.each(ONE)('step %s counts one changed character and not two', async (step, index, mission) => {
    await begin(mission);
    const hand = learner(seeded(3));
    for (let i = 0; i < 200 && progress().step < index; i++) await hand.follow();
    expect(progress().step, `${mission.id} reached ${step}`).toBe(index);
    const field = controls(marked()[0], 'textarea, input')[0];
    const original = hand.original(field);
    const reached = state();
    for (const pick of [0, 5]) {
      await type(field, changed(original, 2, pick));
      expect(state(), `${step} counted "${field.value}", two characters away from "${original}"`).toEqual(reached);
    }
    await type(field, changed(original, 1, 7));
    expect(state(), `${step} did not count "${field.value}", one character away from "${original}"`).not.toEqual(reached);
  });
  it('has steps that ask for one character', () => { expect(ONE.length).toBeGreaterThanOrEqual(3); });
});
