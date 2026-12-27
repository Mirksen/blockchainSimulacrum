import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createTipTracker, TIP_SOURCES } from '../src/bitcoinTip.js';
import { fakeExplorer, TOP } from './explorer.js';
import { seeded } from './random.js';

// What must hold for every source of Bitcoin blocks and any course of events, not only for
// the cases that once broke. It stands for these breakages: proofs for blocks replaced by a
// deep reorganisation stayed valid; half a window was published while the explorer was slow;
// a page of the wrong height or of another fork was taken and the second explorer never
// asked; polls overlapped, a second start() left an interval running, and a request that was
// still open at stop() published its answer.
//
// A new source in TIP_SOURCES is covered without a change here. A new module that asks
// another host needs its own checks of this kind: add it to ASKS_OTHERS with its test.

const ASKS_OTHERS = { 'bitcoinTip.js': 'tip-invariants.test.js' };
const WINDOW = 40;
const turn = () => new Promise((resolve) => setImmediate(resolve));

/** Everything the server reads from a tracker. */
const published = (t) => ({ round: t.round(), from: t.windowStart(), hashes: t.windowHashes() });
/** What it must read when the explorers' chain is `chain`: its newest blocks, all of them linked. */
function windowOf(chain, size = WINDOW) {
  const heights = Array.from({ length: size }, (_, i) => chain.top - size + 1 + i);
  return {
    round: { height: chain.top, hash: chain.hashAt(chain.top) }, from: heights[0],
    hashes: Object.fromEntries(heights.map((height) => [height, chain.hashAt(height)])),
  };
}
const startOf = (url) => (/\/(\d+)$/.test(url) ? Number(url.match(/\/(\d+)$/)[1]) : null);
const answer = (blocks) => ({ ok: true, status: 200, json: async () => blocks });

/** Well-formed answers to another question, and answers that break off. `later`: only a page with a given height can show it. */
const LIES = {
  'a page that starts one block higher': { later: true, tell: ({ page, start }) => page(start + 1) },
  'a page that starts one block lower': { later: true, tell: ({ page, start }) => page(start - 1) },
  'the newest page again': { later: true, tell: ({ page }) => page(null) },
  'the same heights of another fork': { later: true, tell: ({ fork, start }) => fork(start) },
  'a page with a gap': { tell: async ({ page, start }) => (await page(start)).toSpliced(1, 1) },
  'a page with a block twice': { tell: async ({ page, start }) => (await page(start)).toSpliced(1, 0, (await page(start))[0]) },
  'a page upside down': { tell: async ({ page, start }) => (await page(start)).reverse() },
  'a changed block': { tell: async ({ page, start }) => (await page(start)).map((block, i) => (i ? block : { ...block, nonce: block.nonce + 1 })) },
  'an empty page': { tell: () => [] },
  'an object instead of a list': { tell: () => ({ blocks: [] }) },
  'half an answer': { tell: () => ({ broken: true }) },
  'an error': { tell: () => ({ status: 503 }) },
  'no answer in time': { tell: ({ signal }) => {
    assert.ok(signal, 'a request without a signal can wait for ever');
    throw new DOMException('synthetic timeout', 'TimeoutError');
  } },
};

test('every module that asks another host has invariants of its own', () => {
  const dir = new URL('../src/', import.meta.url);
  const codeOf = (file) => readFileSync(new URL(file, dir), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  const asks = readdirSync(dir).filter((file) =>
    /\bfetch\w*\b|\bWebSocket\b|node:(?:https|http2|net|tls|dgram|dns)|\bhttp\.(?:get|request)\b/.test(codeOf(file)));
  assert.deepEqual(asks, Object.keys(ASKS_OTHERS), 'write invariants for the new module and add it to ASKS_OTHERS');
});

test('a wrong answer from any source is refused, the next source is asked, and nobody sees a half window', async () => {
  let told = 0;
  let asked = 0;
  for (const [index, liar] of TIP_SOURCES.entries()) {
    for (const [name, { later, tell }] of Object.entries(LIES)) {
      for (const where of later ? ['later'] : ['first', 'later']) {
        const label = `${liar.api} answers a ${where} request with ${name}`;
        const { chain, fetchImpl } = fakeExplorer({ sources: TIP_SOURCES, depth: 120 });
        const other = fakeExplorer({ sources: TIP_SOURCES, depth: 120 });
        const lines = [];
        const lies = [];
        let before = null;
        const t = createTipTracker({ windowBlocks: WINDOW, minWorkBits: 0, log: (line) => lines.push(line), fetchImpl: async (url, options) => {
          assert.deepEqual(published(t), before, `${label}: an unfinished window was published`);
          const start = startOf(url);
          if (!lying || !url.startsWith(liar.api) || (start === null) !== (where === 'first')) return fetchImpl(url, options);
          const page = async (height, from = fetchImpl) => (await from(`${liar.api}${liar.blocks}${height === null ? '' : `/${height}`}`, options)).json();
          lies.push(start);
          const lie = await tell({ page, fork: (height) => page(height, other.fetchImpl), start, signal: options?.signal });
          if (lie?.status) return { ok: false, status: lie.status, json: async () => ({}) };
          if (lie?.broken) return { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected end of JSON input'); } };
          return answer(lie);
        } });
        let lying = false;
        before = published(t);
        await t.poll();
        before = published(t);
        assert.deepEqual(before, windowOf(chain), `${label}: the honest window before it`);

        // Further than the whole window, so that every page is asked for again.
        chain.top += WINDOW + 7;
        other.chain.top = chain.top;
        other.chain.salt[TOP - 60] = 'another fork';
        TIP_SOURCES.slice(0, index).forEach(({ api }) => chain.down.add(api));
        lying = true;
        chain.calls.length = 0;
        await t.poll();
        assert.ok(lies.length > 0, `${label}: the lie was never told`);
        told += 1;
        const next = TIP_SOURCES[index + 1];
        if (next) {
          assert.deepEqual(published(t), windowOf(chain), `${label}: the window must come from ${next.api}`);
          for (const start of lies) {
            const url = `${next.api}${next.blocks}${start === null ? '' : `/${start}`}`;
            assert.ok(chain.calls.some((call) => call.url === url), `${label}: ${url} was not asked`);
            asked += 1;
          }
        } else {
          assert.deepEqual(published(t), before, `${label}: without another source the last window must stay`);
          assert.match(lines.at(-1), /^bitcoin tip unavailable: /, label);
        }
      }
    }
  }
  assert.ok(TIP_SOURCES.length >= 2 && told >= TIP_SOURCES.length * 20 && asked >= 20, `only ${told} wrong answers told, ${asked} asked elsewhere`);
});

test('after any series of reorganisations and failures the window is one linked chain', async () => {
  const seeds = [1, 2, 3, 4];
  const seen = { deep: 0, failed: 0, lower: 0 };
  for (const seed of seeds) {
    const { between, chance, pick } = seeded(seed);
    const { chain, fetchImpl } = fakeExplorer({ sources: TIP_SOURCES, depth: 90 });
    let failAfter = Infinity;
    const t = createTipTracker({ windowBlocks: WINDOW, minWorkBits: 0, fetchImpl: (url, options) => {
      failAfter -= 1;
      if (failAfter < 0) throw new Error('synthetic network failure');
      return fetchImpl(url, options);
    } });
    await t.poll();
    for (let step = 1; step <= 40; step += 1) {
      const label = `seed ${seed}, step ${step}`;
      const before = published(t);
      const change = pick(['grow', 'jump', 'fork', 'fork', 'fork', 'lower']);
      if (change === 'grow') chain.top += between(1, 3);
      if (change === 'jump') chain.top += between(10, WINDOW + 5);
      if (change === 'fork') {
        const depth = between(1, WINDOW + 5);
        chain.salt[chain.top - depth] = label;
        chain.top += between(0, 2);
        if (depth > 15) seen.deep += 1;
      }
      if (change === 'lower') { chain.top -= 1; chain.salt[chain.top] = label; seen.lower += 1; }
      failAfter = chance(0.25) ? between(0, 3) : Infinity;
      await t.poll();
      const after = published(t);
      if (failAfter >= 0) assert.deepEqual(after, windowOf(chain), `${label} (${change})`);
      else { assert.deepEqual(after, before, `${label} (${change}): a failed poll must change nothing`); seen.failed += 1; }
      for (const [height, hash] of Object.entries(after.hashes)) assert.ok(t.accepts({ height: Number(height), hash }), label);
    }
  }
  assert.ok(seen.deep >= 20 && seen.failed >= 10 && seen.lower >= 5, `too little happened: ${JSON.stringify(seen)}`);
});

test('in any order of start, stop, ticks and late answers one run is open at most, and nothing happens after stop', async (ctx) => {
  ctx.mock.timers.enable({ apis: ['setInterval'] });
  const seen = { stoppedWhileOpen: 0, tickedWhileOpen: 0, startedTwice: 0, published: 0 };
  for (const seed of [11, 12, 13]) {
    const { chance, pick } = seeded(seed);
    const { chain, fetchImpl } = fakeExplorer({ sources: TIP_SOURCES, depth: 60 });
    const open = [];
    const t = createTipTracker({ windowBlocks: 25, pollMs: 1000, minWorkBits: 0, fetchImpl: async (url, options) => {
      // The worst case: this request does not notice that it was given up.
      const request = { signal: options.signal };
      await new Promise((resolve, reject) => { open.push(Object.assign(request, { resolve, reject })); });
      return fetchImpl(url, options);
    } });
    let running = false;
    for (let step = 1; step <= 150; step += 1) {
      const action = pick(['start', 'stop', 'tick', 'tick', 'answer', 'answer', 'answer', 'answer', 'fail', 'poll']);
      const label = `seed ${seed}, step ${step} (${action})`;
      const before = published(t);
      const requests = open.length;
      if (chance(0.3)) chain.top += 1;
      if (action === 'start') { if (running) seen.startedTwice += 1; t.start(); running = true; }
      if (action === 'stop') { if (open.some(({ signal }) => !signal.aborted)) seen.stoppedWhileOpen += 1; t.stop(); running = false; }
      if (action === 'tick') { if (open.length) seen.tickedWhileOpen += 1; ctx.mock.timers.tick(1000); }
      if (action === 'poll' && running) void t.poll();
      if (action === 'answer') open.shift()?.resolve();
      if (action === 'fail') open.shift()?.reject(new Error('synthetic network failure'));
      for (let i = 0; i < 4; i += 1) await turn();
      assert.ok(open.filter(({ signal }) => !signal.aborted).length <= 1, `${label}: two runs are open at once`);
      if (!running) {
        assert.ok(open.length <= requests, `${label}: a request started after stop()`);
        assert.deepEqual(published(t), before, `${label}: an answer was published after stop()`);
      } else if (t.round()?.height !== before.round?.height) seen.published += 1;
    }
    t.stop();
    open.forEach(({ reject }) => reject(new Error('end of test')));
    await turn();
  }
  assert.ok(Object.values(seen).every((count) => count >= 5), `too little happened: ${JSON.stringify(seen)}`);
});
