// Not a test: a learner without a plan for the invariants in this folder. It uses whatever the
// open view offers, by the kind of the control and never by its name, so it also knows how to
// use the views that come later.
import { before, click, main, nameOf, open, progress, returning, type, visible, visit, wait } from './visit';
import { CHAIN_EXPERIMENTS, MISSIONS, activeStep, load, screenOf, textOf as toneText } from '../../lib/missions';
import { lessonHash } from '../../lib/learningLinks';

/** Every address the app links to. */
export const PAGES = ['#/', '#/start', '#/hash-lab', '#/pool', '#/pool/Miner-H', '#/page-challenge', '#/basics/bridge',
  ...MISSIONS.filter(mission => mission.view === 'basics').map(({ id }) => `#/basics/${id}`), ...CHAIN_EXPERIMENTS.map(id => `#/chain-lab/${id}`)];
/** Where a mission is worked on. */
export const addressOf = ({ id, view }) => view === 'workbench' ? '#/'
  : lessonHash(view, view === 'basics' ? id : view === 'chain-lab' ? screenOf(id).experiment : null);
/** The app with `mission` as the first open one, at its place. */
export async function begin(mission) {
  returning({ guided: true, completed: before(mission) });
  await open(addressOf(mission));
}
/** Whether every step of a mission is done; the question about it may still be open. */
export const finished = id => { const { review, completed } = progress(); return review === id || completed.includes(id); };

const ASIDE = 'fieldset[disabled], [inert], nav, summary, .stage-tools, .chain-lab-picker, .basics-next, [aria-haspopup="dialog"], dialog, .stage-jump';
/** The open lab, without the page and the mission guide around it. */
export const lab = () => main().querySelector('.stage-view') ?? main();
/** What the open view offers for the experiment itself: no links, tabs, resets or details. */
export const offered = (root = lab()) => [...root.querySelectorAll('button, input, select, textarea')]
  .filter(element => !element.disabled && !element.readOnly && !element.closest(ASIDE) && visible(element));
/** What the active step of the mission points at. */
export const marked = () => [...document.querySelectorAll('main [data-coach-target].is-active')];

const words = text => text.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];
/** What the text of the active step names: a control whose every word stands in it. */
export function named(list) {
  const guide = activeStep(load(localStorage));
  const text = new Set(words(guide?.instruction ?? toneText(guide?.step.text) ?? ''));
  return list.filter(element => { const name = words(nameOf(element)); return name.length > 0 && name.every(word => text.has(word)); });
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const HEX = '0123456789abcdef';
/** `text` with `count` neighboring characters replaced; a hash stays a hash. */
export function changed(text, count, pick = 0) {
  const pool = /^[0-9a-f]{64}$/.test(text) ? HEX : LETTERS;
  const at = pick % Math.max(1, text.length - count);
  return text.slice(0, at) + [...text.slice(at, at + count)].map((character, i) => {
    const other = pool[(pool.indexOf(character) + 1 + (pick + i) % (pool.length - 1) + pool.length) % pool.length];
    return other === character ? pool[(pool.indexOf(other) + 1) % pool.length] : other;
  }).join('') + text.slice(at + count);
}

/**
 * A learner in the open view. `random` decides; `steps` is what was done so far, in words. The
 * learner sometimes waits for the end of what runs, or until `until` holds.
 */
export function learner(random, until = null) {
  const steps = [];
  const first = new Map(); // The value a field had when the learner first saw it.
  const tried = new Set();
  const pick = list => list[Math.floor(random() * list.length)];
  const key = field => `${field.tagName} ${field.name} ${nameOf(field)}`;
  const look = () => { for (const field of lab().querySelectorAll('textarea, input')) if (!first.has(key(field))) first.set(key(field), field.value); };
  look();

  async function handle(element) {
    const name = nameOf(element);
    tried.add(name);
    if (element.matches('select')) {
      const value = pick([...element.options]).value;
      steps.push(`choose ${value} in "${name}"`);
      await type(element, value);
    } else if (element.matches('input[type="range"]')) {
      const value = pick([element.min, element.max, String((Number(element.min) + Number(element.max)) / 2)]);
      steps.push(`move "${name}" to ${value}`);
      await type(element, value);
    } else if (element.matches('textarea, input:not([type="radio"], [type="checkbox"])')) {
      const start = first.get(key(element)) ?? element.value;
      const value = !start ? Array.from({ length: 4 }, () => pick([...LETTERS])).join('') : /^\d+$/.test(start) ? String(Math.floor(random() * 8)) : random() < 0.35 ? start : changed(start, 1, Math.floor(random() * 40));
      steps.push(`type "${value.slice(0, 30)}" into "${name}"`);
      await type(element, value);
    } else {
      steps.push(`press "${name}"`);
      await click(element);
    }
    if (until) for (let waited = 0; waited < 4000 && !until(); waited += 200) await wait(200);
    else await wait(random() < 0.7 ? 4000 : 20);
    look();
  }

  return {
    steps, handle,
    /** The value a field had when the learner first saw it. */
    original: field => first.get(key(field)),
    /** Any one thing the view offers, first the things not tried yet. */
    wander: async () => {
      const all = offered();
      const fresh = all.filter(element => !tried.has(nameOf(element)));
      if (all.length) await handle(pick(fresh.length ? fresh : all));
    },
    /** Mostly what the mission points at, names or highlights, sometimes anything. */
    follow: async () => {
      const all = offered();
      const ways = [all.filter(element => element.closest('[data-coach-target].is-active')), named(all),
        all.filter(element => element.matches('.btn-emphasized')), all].filter(list => list.length);
      await handle(pick(random() < 0.1 ? all : pick(ways)));
    }
  };
}

/** At the step the learner has reached, in words. */
export const place = () => { const { review, step, completed } = progress(); return review ? `question of ${review}` : `step ${step + 1} after ${completed.length} missions`; };

/** Runs an action of the workbench session and lets its race end. */
export async function desk(action, ...values) {
  let outcome = null;
  void Promise.resolve(visit.session.actions[action](...values)).then(result => { outcome = result; });
  for (let i = 0; i < 1000 && !outcome; i++) await wait(50);
  if (!outcome) throw new Error(`"${action}" did not end`);
  return outcome;
}

/** Fills in the payment form on the workbench and sends it. */
export async function pay(from, to, amount, rate) {
  if (!document.getElementById('mempool-card-form')) await click(document.querySelector('[data-coach-target="workbench.new-transaction"] button'));
  const { elements } = document.getElementById('mempool-card-form');
  await type(elements.namedItem('from'), from);
  await type(elements.namedItem('to'), to);
  await type(elements.namedItem('amount'), String(amount));
  if (rate !== undefined) await type([...elements].find(field => field.matches('select:not([name])')), String(rate));
  await click(document.querySelector('#mempool-card-form [type="submit"]'));
  await wait(1000);
}
/** Names of the wallets, the richest first. */
export function richest() {
  const { balances, participants } = visit.session.getSnapshot();
  const coins = new Map(balances.map(({ name, balance }) => [name, balance]));
  return participants.map(({ name }) => name).sort((a, b) => (coins.get(b) ?? 0) - (coins.get(a) ?? 0));
}
