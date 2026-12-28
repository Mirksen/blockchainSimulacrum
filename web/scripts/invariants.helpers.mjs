// Shared by the invariant checks (invariants.acceptance.mjs): which pages exist, in which states,
// languages and window sizes they are looked at, and how findings are collected.
import { once } from 'node:events';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { CHAIN_EXPERIMENTS, MISSIONS, STORAGE_KEY } from '../src/lib/missions.js';
import { lessonHash } from '../src/lib/learningLinks.js';
import { bitsOfZeros } from '../../shared/bitcoin-block.mjs';
import { START_KEY } from '../src/lib/startChoice.js';
import { isolateNetwork, progressBefore, repeatChance } from './workbench.helpers.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const GENESIS = JSON.parse(readFileSync(new URL('../../shared/genesis.json', import.meta.url), 'utf8'));
// The saves of today are full (busyChains.test.js); a replay of an old state gets the saves of its time.
const BUSY = JSON.parse(readFileSync(new URL('../src/__tests__/fixtures/busy-chains.json', import.meta.url), 'utf8'));
// No finding waits for a date: the visitor always comes back at the same time after the last block. Fifty
// minutes is the widest age a block can have in a row; who comes back after months sees whole dates.
const AWAY = { usual: 50 * 60_000, edited: 300 * 86_400_000 };
const RELEASED = JSON.parse(readFileSync(new URL('../src/__tests__/fixtures/released-chains.json', import.meta.url), 'utf8'));

export const LANGUAGES = ['en-US', 'de-DE'];

// Window sizes of real browser windows (web/DESIGN.md, "Screen sizes"): the smallest phone, a phone,
// the same phone on its side, tablets both ways, a low window, small and large notebooks, a very large display.
/** @type {[number, number][]} */
export const SIZES = [[320, 568], [390, 664], [734, 343], [768, 1024], [1024, 768], [1194, 834], [1180, 560], [1366, 657], [1512, 860], [2560, 1310]];
export const isTouch = (/** @type {[number, number]} */ [width]) => width < 1024 || width === 1194;

// Every page of the site. A link to a page that is missing here is a finding (`unknown-page`),
// so a new view cannot stay outside the checks.
export const HASH_PAGES = ['#/', '#/start', ...MISSIONS.filter(mission => mission.view === 'basics').map(mission => lessonHash('basics', mission.id)),
  lessonHash('basics', 'bridge'), '#/page-challenge', '#/hash-lab', ...CHAIN_EXPERIMENTS.map(id => lessonHash('chain-lab', id)), '#/pool', '#/pool/fixture-miner-12345'];
export const HTML_PAGES = readdirSync(`${root}dist`, { recursive: true }).map(String)
  .filter(file => file.endsWith('.html') && file !== 'index.html').map(file => file.replace(/(^|\/)index\.html$/, '$1'));
export const PAGES = [...HASH_PAGES.map(hash => `/${hash}`), ...HTML_PAGES.map(file => `/${file}`)];

// A full leaderboard with the longest names and large numbers: an empty one hides layout faults.
export async function fullBoard(route) {
  const path = new URL(route.request().url()).pathname;
  const names = ['fixture-miner-12345', 'an-unusually-longone', 'Hal', 'miner-with-20-letters'.slice(0, 20), 'x9z', 'Another-Long-Name-07'];
  const row = (name, index) => {
    const zeros = 14 - index % 9;
    return { name, rank: index + 1, round: { height: 900000 + index, hash: `${'0'.repeat(19)}${'a'.repeat(45)}` }, header: '00'.repeat(80), coinbase: '0100', branch: [],
      bestHash: '0'.repeat(zeros) + 'c'.repeat(64 - zeros), bestZeros: zeros, difficulty: 1048576, proofs: 123456 - index, foundAt: 1800000000000, inWindow: index < 3 };
  };
  const rows = Array.from({ length: 24 }, (_, index) => row(index < names.length ? names[index] : `miner-${index}-abcdefgh`, index));
  const summary = { bestHash: rows[0].bestHash, bestZeros: rows[0].bestZeros, proofs: 1234567, rounds: 98765 };
  const bodies = {
    '/api/leaderboard': { recent: { from: 899900, to: 900023, rows }, allTime: rows },
    '/api/miner': { name: names[0], rank: { window: 3, allTime: 1 }, summary: { allTime: summary, window: { ...summary, proofs: 23456, rounds: 144 } }, blocks: rows.map(entry => ({ ...entry, name: names[0] })) },
    '/api/rounds': { genesisHash: GENESIS.hash, rounds: rows.map(({ round, name, bestHash, bestZeros }) => ({ round, name, bestHash, bestZeros, proofs: 123456, miners: 1234 })) }
  };
  if (route.request().method() !== 'GET' || !bodies[path]) return route.abort('connectionrefused');
  await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(bodies[path]) });
}

/** A name of twenty letters, the most there may be: what has room for it has room for everybody. */
const LONGEST_NAME = 'Grace-Hopper-1234567';

/**
 * What a visitor brings along.
 * - `first`: nothing, the welcome and the usage notice are open.
 * - `asked`: like `play`, but the notice about counted usage is still open.
 * - `play`: a saved chain, missions hidden, the notice answered.
 * - `edited`: a saved chain with a changed block, the block details pinned (Step by step).
 * - `listed`: the same chain as a list (below 1024 px), and its newest block does not fit its seal any more.
 * - `guided`: the missions are open at the first task of the workbench.
 * @typedef {'first' | 'asked' | 'play' | 'edited' | 'listed' | 'guided'} Visitor
 */

/**
 * @param {import('playwright').Browser} browser
 * @param {{ locale?: string, size?: [number, number], visitor?: Visitor, theme?: 'dark' | 'light', board?: 'full' | 'down', motion?: 'reduce' | 'no-preference', zeros?: number, before?: string }} [look]
 *   `zeros`: how hard mining is, 1 (done at once) to 10 (practically never done).
 *   `before`: only saves of releases up to this date, to look at an old state of the app.
 */
export async function openPage(browser, { locale = 'en-US', size = [1512, 860], visitor = 'play', theme = 'dark', board = 'full', motion = 'reduce', zeros = undefined, before = '9999' } = {}) {
  // eslint-disable-next-line no-restricted-properties -- this is the opener of the invariants; it states the visitor and cuts the network off below
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, locale, reducedMotion: motion, hasTouch: isTouch(size), colorScheme: theme });
  await isolateNetwork(context, { pool: board === 'full' ? fullBoard : undefined });
  const edited = ['edited', 'listed'].includes(visitor);
  const chain = before === '9999' ? { ...BUSY[edited ? 'edited' : 'untouched'] } : RELEASED.filter(({ date, saved }) => date <= before && saved.historyEdited === edited).map(({ saved }) => ({ ...saved })).at(-1);
  if (chain && zeros) Object.assign(chain, { miningDifficulty: zeros }, 'autoBits' in chain ? { autoBits: bitsOfZeros(Math.min(zeros, 5)), challenge: zeros > 5 } : {});
  // Changed after it was sealed: both of its hashes stand in the details, the longest rows there are.
  if (chain && visitor === 'listed') chain.blocks = chain.blocks.map((block, index, all) => index < all.length - 1 ? block : { ...block, nonce: block.nonce + 1 });
  // The simulator is dark until somebody chooses; the lessons follow the system.
  /** @type {Record<string, string>} */
  const light = theme === 'light' ? { 'proofofwork-light': '1' } : {};
  const stored = visitor === 'first' ? light : {
    ...light,
    ...(visitor === 'asked' ? {} : { 'pow.analytics.enabled': 'false' }),
    'proofofwork-pool-name': LONGEST_NAME,
    [START_KEY]: 'play',
    'proofofwork-panorama-intro': 'hide',
    ...(visitor === 'edited' ? { 'proofofwork-step-by-step': '1' } : {}),
    ...(visitor === 'listed' ? { 'proofofwork-chain-view': 'list' } : {}),
    ...(visitor === 'guided' ? { [STORAGE_KEY]: JSON.stringify(progressBefore('send-first-coin')), 'proofofwork-rail-collapsed': '0' } : {}),
    ...(chain ? { 'proofofwork-chain': JSON.stringify(chain) } : {})
  };
  await context.addInitScript(stored => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value);
  }, stored);
  if (chain && before === '9999') await context.addInitScript(ahead => {
    const real = Date, now = () => real.now() + ahead;
    globalThis.Date = new Proxy(real, { get: (date, key) => (key === 'now' ? now : Reflect.get(date, key)), construct: (date, given) => Reflect.construct(date, given.length ? given : [now()]) });
  }, chain.blocks.at(-1).time * 1000 + (visitor === 'edited' ? AWAY.edited : AWAY.usual) - Date.now());
  await repeatChance(context);
  await context.addInitScript({ path: fileURLToPath(new URL('./page-rules.page.js', import.meta.url)) });
  // eslint-disable-next-line no-restricted-properties -- the only page of the context above
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const open = new Set();
  loading.set(page, open);
  page.on('request', request => open.add(request));
  for (const end of /** @type {const} */ (['requestfinished', 'requestfailed'])) page.on(/** @type {'requestfinished'} */ (end), request => open.delete(request));
  return page;
}

/** @type {WeakMap<import('playwright').Page, Set<import('playwright').Request>>} */
const loading = new WeakMap();

/** Waits until the page has drawn what the last step changed, including parts that load on demand. */
export async function settled(page, frames = 3) {
  // A part that loads changes nothing until it is there. Something that never ends is no reason to wait.
  for (let turn = 0; turn < 20; turn++) {
    await quiet(page, frames);
    if (!loading.get(page)?.size && await page.evaluate(arrived)) return;
  }
}
// What a control has opened is there, and nothing stands in for a part any more. React shows a part up to
// 300 ms after it has loaded, and one that has no placeholder says nothing until then.
const arrived = () => performance.now() - Math.max(0, ...performance.getEntriesByType('resource').filter(({ name }) => name.endsWith('.js')).map(entry => /** @type {PerformanceResourceTiming} */ (entry).responseEnd)) > 350
  && !document.querySelector('[data-loading]') && [...document.querySelectorAll('[aria-expanded="true"][aria-controls]')].every(opener => document.getElementById(opener.getAttribute('aria-controls')));
const quiet = (page, frames) => page.evaluate(frames => new Promise(resolve => {
  let quiet = 0, last = '';
  const look = () => {
    const now = `${document.querySelectorAll('*').length} ${document.documentElement.scrollHeight} ${performance.getEntriesByType('resource').length}`;
    quiet = now === last ? quiet + 1 : 0;
    last = now;
    if (quiet >= frames) resolve(undefined); else requestAnimationFrame(() => setTimeout(look, 16));
  };
  look();
}), frames);

/** Opens a page and waits for its content, not for the network: parts load one after the other. */
export async function visit(page, url) {
  await page.goto(url);
  await page.waitForFunction(() => [...document.querySelectorAll('h1, h2')].some(heading => heading.textContent) && !document.querySelector('[aria-busy="true"]'));
  await settled(page, 10);
}

/**
 * Collects findings; the same finding in many places and sizes counts once and keeps a few examples.
 * `excuse` answers for each single one whether it is allowed there.
 */
export function collector(excuse) {
  const all = new Map();
  return {
    add(findings, at) {
      for (const { rule, where, detail } of findings) {
        if (excuse({ rule, where, detail, at })) continue;
        const key = `${rule} | ${where}`;
        const entry = all.get(key) ?? { rule, where, detail, times: 0, at: [] };
        entry.times++;
        if (entry.at.length < 6) entry.at.push(at);
        all.set(key, entry);
      }
    },
    list: () => [...all.values()].sort((a, b) => `${a.rule} ${a.where}`.localeCompare(`${b.rule} ${b.where}`))
  };
}

/** Runs the jobs, a few at a time. A job that throws is a finding, never a silent gap. */
export async function runJobs(jobs, { add }, workers) {
  const queue = [...jobs];
  await Promise.all(Array.from({ length: workers }, async () => {
    for (let job; (job = queue.shift());) {
      try { await job.run(); } catch (error) { add([{ rule: 'runner', where: job.name, detail: String(error.message).slice(0, 300) }], job.name); }
    }
  }));
}

/** The built site on a free port. */
export async function serveBuild() {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = /** @type {import('node:net').AddressInfo} */ (probe.address());
  probe.close();
  await once(probe, 'close');
  const { preview } = await import('vite');
  const server = await preview({ root, logLevel: 'error', preview: { host: '127.0.0.1', port, strictPort: true } });
  return { base: `http://127.0.0.1:${port}`, close: () => server.close() };
}
