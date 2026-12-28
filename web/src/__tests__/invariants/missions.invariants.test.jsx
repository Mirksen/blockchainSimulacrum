// @vitest-environment jsdom
//
// The mission track, checked by rules instead of by example. What broke before: a start choice
// that landed beside its first mission or kept old skips, a step restored after a reload without
// the simulation it needs, and a mission that only luck could finish.
// The missions, start choices and coach targets come from the app itself. A new mission needs its
// evidence in fixtures/missionEvents.js, and a new workbench target one line in AT_TARGET below.
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { before, click, closeBrowser, controls, goTo, loadParts, main, nameOf, openBrowser, open, progress, reload, returning, type, visit,
  wait } from './visit';
import { begin, desk, finished, marked, pay, place, richest } from './learner';
import { FEE_RATES } from '../../lib/blockchain';
import { MISSIONS, activeMission, initialProgress, load, reduce, save, textOf } from '../../lib/missions';
import { START_KEY } from '../../lib/startChoice';
import { COMPLETE } from '../fixtures/missionEvents';

beforeAll(loadParts);
beforeEach(() => openBrowser());
afterEach(closeBrowser);

const named = list => list.map(mission => [mission.id, mission]);

// ---------- the start ----------

describe('start choice', () => {
  // The buttons of the start page that store an answer, counted from the end: a returning learner
  // also gets a button to resume before them.
  const buttons = () => controls(main(), 'button');
  async function choices() {
    const found = [];
    for (let at = 0; ; at++) {
      localStorage.clear();
      returning();
      await reload('#/start');
      const button = buttons()[at];
      if (!button) return found;
      const choice = { at: at - buttons().length, name: nameOf(button) };
      await click(button);
      if (localStorage.getItem(START_KEY)) found.push(choice);
    }
  }
  const choose = async ({ at }) => { await goTo('#/start'); await click(buttons().at(at)); };

  it('lands where its first open mission is', async () => {
    await open('#/start');
    const all = await choices();
    expect(all.length, 'start choices found on the start page').toBeGreaterThanOrEqual(3);
    for (const choice of all) {
      localStorage.clear();
      returning();
      await reload('#/start');
      await choose(choice);
      const mission = activeMission(load(localStorage));
      expect(location.hash.split('/')[1] || 'workbench', `"${choice.name}" lands here, but its first open mission is ${mission.id} in ${mission.view}`).toBe(mission.view);
    }
  });

  it('is led on to nothing it has left out', async () => {
    await open('#/start');
    let left = 0;
    for (const choice of await choices()) {
      localStorage.clear();
      returning();
      await reload('#/start');
      await choose(choice);
      const { skipped } = load(localStorage);
      left += skipped.length;
      const scenes = MISSIONS.filter(({ view, id }) => view === 'basics' && !skipped.includes(id)).map(({ id }) => id);
      if (!scenes.length) continue;
      localStorage.clear();
      returning({ guided: true, completed: scenes, skipped });
      await reload(`#/basics/${scenes[0]}`);
      const seen = [];
      while (location.hash.startsWith('#/basics/') && seen.length < 20) {
        seen.push(location.hash.split('/')[2]);
        await click(controls(main(), '.basics-next button').at(-1) ?? expect.fail(`${seen.at(-1)} has no way on`));
      }
      expect(seen.filter(id => skipped.includes(id)), `"${choice.name}" leaves these out`).toEqual([]);
      expect(seen.slice(0, scenes.length), `"${choice.name}" shows its scenes in order`).toEqual(scenes);
    }
    expect(left, 'missions that a choice leaves out').toBeGreaterThan(0);
  });

  it('counts alone, whatever was chosen before', async () => {
    await open('#/start');
    const all = await choices();
    expect(all.length).toBeGreaterThanOrEqual(3);
    const state = () => { const { completed, skipped, step } = load(localStorage); return { completed, skipped, step }; };
    for (const completed of [[], ['copy-problem'], ['copy-problem', 'send-first-coin']]) {
      const after = async picks => {
        localStorage.clear();
        returning({ completed });
        await reload('#/start');
        for (const pick of picks) await choose(pick);
        return state();
      };
      for (const second of all) {
        const alone = await after([second]);
        for (const first of all) {
          expect(await after([first, second]), `"${first.name}", then "${second.name}" with ${completed.length} missions done`).toEqual(alone);
        }
      }
    }
  });
});

// ---------- the rules ----------

describe('mission rules', () => {
  const evidence = mission => COMPLETE[mission.id] ?? expect.fail(`Add the events that complete "${mission.id}" to fixtures/missionEvents.js`);
  const from = mission => ({ ...initialProgress(), completed: before(mission) });
  const run = (start, events) => { const trace = []; let at = start; for (const event of events) { at = reduce(at, event); trace.push([at.step, at.completed.length]); } return trace; };
  const memory = () => { const kept = new Map(); return { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) }; };

  it.each(named(MISSIONS))('%s starts over after a reload at any step', (id, mission) => {
    // A reload starts a new simulation: no miner is backed, no block edited, no example run.
    const events = evidence(mission);
    const fresh = run(from(mission), events);
    expect(fresh.at(-1)[1], `the fixture completes ${id}`).toBe(before(mission).length + 1);
    for (let done = 1; done < events.length; done++) {
      const storage = memory();
      save(storage, events.slice(0, done).reduce((at, event) => reduce(at, event), from(mission)));
      expect(run(load(storage), events), `${id}, reloaded after ${done} of its events`).toEqual(fresh);
    }
  });

  // What a view says about an action is there because a step depends on it. A fact that nobody
  // looks at means that a step counts too much, or that the view says too much.
  it('look at every fact they are told', () => {
    const told = new Set(), read = new Set();
    for (const mission of MISSIONS) {
      let at = from(mission);
      for (const event of evidence(mission)) {
        const facts = Object.keys(event).filter(fact => fact !== 'type');
        for (const fact of facts) told.add(`${event.type}: ${fact}`);
        at = reduce(at, new Proxy(event, { get: (target, key) => { if (facts.includes(key)) read.add(`${target.type}: ${String(key)}`); return target[key]; } }));
      }
    }
    expect([...told].filter(fact => !read.has(fact))).toEqual([]);
    expect(told.size).toBeGreaterThan(40);
  });

  // "Next, meet the tool …" names the mission that follows: moving a mission changes that.
  it('announce the mission that follows, if they announce one', () => {
    const words = text => new Set((text.toLowerCase().match(/\p{L}{5,}/gu) ?? []).map(word => word.replace(/s$/, '')));
    const wrong = [];
    let announced = 0;
    MISSIONS.forEach((mission, at) => {
      for (const tone of ['plain', 'technical']) {
        const [, promise] = /\bNext,(.*)$/s.exec(textOf(mission.result, tone)) ?? [];
        if (!promise) continue;
        announced++;
        const next = MISSIONS[at + 1];
        const about = next ? words(`${textOf(next.title, tone)} ${next.steps.map(step => textOf(step.text, tone)).join(' ')}`) : new Set();
        if (![...words(promise)].some(word => about.has(word))) wrong.push(`${mission.id} (${tone}) announces "${promise.trim()}", then comes ${next?.id ?? 'nothing'}`);
      }
    });
    expect(wrong).toEqual([]);
    expect(announced, 'announcements').toBeGreaterThan(0);
  });

  // What a run of chance decides. A mission may show it, but must never wait for it.
  const LUCK = { block_mined: ['backedWon'], draw_finished: ['winner', 'rolls'], work_found: ['attempts'], manual_hash_found: [],
    seals_repaired: ['hashes'], double_spend_run: ['reversed'], nodes_revealed: ['correct'], fingerprints_compared: ['changed'] };

  // A view answers yes or no because the words of the step ask for it. Whoever did the opposite has
  // done something else: the step must not go on as if nothing were missing.
  it('take no for no', () => {
    const FREE = [...Object.entries(LUCK).flatMap(([type, facts]) => facts.map(fact => `${type}: ${fact}`)),
      'fork_round: reorganized']; // Follows from the work of both chains, which the same event tells.
    const wrong = [];
    let asked = 0;
    for (const mission of MISSIONS) {
      let at = from(mission);
      for (const event of evidence(mission)) {
        const after = reduce(at, event);
        for (const [fact, value] of Object.entries(event)) {
          if (typeof value !== 'boolean' || FREE.includes(`${event.type}: ${fact}`)) continue;
          asked++;
          if (JSON.stringify(reduce(at, { ...event, [fact]: !value })) === JSON.stringify(after)) wrong.push(`${mission.id}, step ${at.step + 1}: ${event.type} counts the same with ${fact} = ${!value}`);
        }
        at = after;
      }
    }
    expect(wrong).toEqual([]);
    expect(asked).toBeGreaterThan(30);
  });

  it.each(named(MISSIONS))('%s never waits for luck', (id, mission) => {
    const events = evidence(mission);
    let checked = 0;
    let at = from(mission);
    for (const event of events) {
      const after = reduce(at, event);
      for (const property of LUCK[event.type] ?? []) {
        if (!(property in event)) continue;
        const values = typeof event[property] === 'boolean' ? [true, false] : typeof event[property] === 'number' ? (property === 'reversed' ? [0, 1, 100] : [1, 2, 50]) : ['Writer A', 'Writer B', 'Writer C'];
        for (const value of values) {
          const { step, completed } = reduce(at, { ...event, [property]: value });
          expect([step, completed.length], `${id}, step ${at.step + 1}: ${event.type} with ${property} = ${value} must count like ${event[property]}`).toEqual([after.step, after.completed.length]);
          checked++;
        }
      }
      at = after;
    }
    expect(at.completed, `the fixture completes ${id}`).toContain(id);
    if (events.some(event => LUCK[event.type]?.length)) expect(checked).toBeGreaterThan(0);
  });
});

// ---------- the workbench ----------

describe('mission on the workbench', () => {
  // How a learner does what each step on the workbench points at.
  const button = (target, at = 0) => controls(document.querySelector(`[data-coach-target="${target}"].is-active`), 'button').at(at);
  const AT_TARGET = {
    'workbench.start-demo': () => click(button('workbench.start-demo')),
    'workbench.mine': () => click(button('workbench.mine')),
    'workbench.back-miner': () => click(button('workbench.back-miner', -1)),
    'workbench.new-transaction': async step => {
      const { blocks, memPool } = visit.session.getSnapshot();
      expect(blocks.length, 'blocks that paid somebody, when the coach asks for a payment').toBeGreaterThan(1);
      const [low, normal, high] = FEE_RATES;
      const [first, second, third, ...others] = richest();
      if (step.id === 'pay-for-parent') return pay(second, first, 0.65, high); // More than the coin it had before.
      if (step.id !== 'wait-for-space') return pay(first, second, 0.01);
      // The demo's payments confirm, one cheap payment waits, better paid ones take its room.
      if (blocks.length < 3) return void await desk('mine');
      return memPool.length ? pay([first, ...others][memPool.length % (others.length + 1)], second, 0.001, normal) : pay(third, second, 0.1, low);
    },
    'workbench.selected-block.tamper': async (step, mission) => {
      const signed = mission.id === 'test-a-signature';
      if (signed) { const [rich, next] = richest(); await pay(rich, next, 0.01); await desk('mine'); }
      await click(button('workbench.selected-block.tamper'));
      const [transaction, amount] = controls(document.querySelector('.selected-block-editor'), 'select, input');
      await type(transaction, [...transaction.options].at(signed ? -1 : 0).value);
      await type(amount, String(Number(amount.value) / 2));
      await click(document.querySelector('.selected-block-editor [type="submit"]'));
    },
    'workbench.remine': () => click(button('workbench.remine')),
    'workbench.signature-test': () => click(button('workbench.signature-test'))
  };
  it.each(named(MISSIONS.filter(mission => mission.view === 'workbench')))('%s can be finished by following the coach, whatever the luck', async (id, mission) => {
    for (const wins of [true, false]) {
      closeBrowser();
      openBrowser();
      visit.luck = wins ? 0 : 1;
      visit.racing = name => { const backed = visit.session.getSnapshot().backedMiner; return !backed || (name === backed) === wins; };
      await begin(mission);
      const did = [];
      for (let i = 0; i < 24 && !finished(id); i++) {
        const step = mission.steps[progress().step];
        const target = marked()[0]?.dataset.coachTarget;
        did.push(`${place()}: ${target}`);
        if (target && controls(marked()[0], 'button').length) await (AT_TARGET[target] ?? (() => expect.fail(`Add how a learner uses "${target}" to AT_TARGET`)))(step, mission);
        else await desk('mine');
        await wait(2000);
      }
      expect(finished(id), `${id} with the backed miner always ${wins ? 'winning' : 'losing'} stopped after: ${did.join(', ')}`).toBe(true);
    }
  });
});
