import { testRule } from './testRule.js';

testRule('publish-after-last-await', {
  good: [
    `let known = new Map(); let tip = null;
    async function refresh() {
      const newest = await page();
      const next = new Map(known);
      for (const block of newest) next.set(block.height, block);
      for (let height = newest[0].height; height >= 0; height -= 1) {
        for (const block of await page(height)) next.set(block.height, block);
      }
      known = next;
      tip = newest[0];
    }`,
    // A flag that says a run is going on is reset in finally.
    'let busy = false; async function poll() { if (busy) return; busy = true; try { await load(); } finally { busy = false; } }',
    // The change and the await are never on the same path.
    'let last = null; async function poll() { if (!open) { last = null; return; } await load(); }',
    'let last = null; async function poll() { if (open) await load(); else last = null; }',
    'let last = null; async function poll() { last = await load(); }',
    'let count = 0; function start() { count += 1; void load(); }',
    'async function read() { const parts = []; for await (const part of body) parts.push(part); return parts; }',
  ],
  bad: [
    // bitcoinTip.js: a slow or failing later page left half a window behind.
    { code: `const known = new Map(); let tip = null;
    async function poll() {
      const newest = await page();
      for (const block of newest) known.set(block.height, block);
      tip = { height: newest[0].height, hash: newest[0].hash };
      for (let height = tip.height; height >= 0; height -= 1) {
        if (known.has(height)) continue;
        for (const block of await page(height)) known.set(block.height, block);
      }
    }`, errors: 3 },
    'let state = {}; const load = async () => { state.items = await first(); await second(); };',
    'const seen = []; async function all(urls) { for (const url of urls) { const text = await get(url); seen.push(text); } }',
    'class Tip { async poll() { this.tip = await newest(); this.window = 1; } async fill() { this.tip = null; await page(); } }',
    'let a, b; async function both() { [a, b] = await first(); b = 1; } async function wrong() { ({ a } = one); await second(); }',
  ],
});
