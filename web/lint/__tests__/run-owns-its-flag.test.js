import { testRule } from './testRule.js';

testRule('run-owns-its-flag', {
  good: [
    `async function mine() {
      const run = new AbortController();
      current.current = run;
      while (!run.signal.aborted) await step();
    }`,
    // A lock is set and freed by the same run, and nothing asks for it in between.
    'async function save() { if (busy.current) return; busy.current = true; try { await write(); } finally { busy.current = false; } }',
    // Its own variable cannot be set by another run.
    'async function search() { let stopped = false; signal.onabort = () => { stopped = true; }; await step(); if (stopped) return; done(); }',
  ],
  bad: [
    // A stop during the setup was forgotten, and the old run committed its block.
    `async function doMining() {
      isAbortedRef.current = false;
      while (!winner) {
        if (isAbortedRef.current) return { aborted: true };
        await nextTurn();
      }
    }`,
    'let stopped = false; async function search() { stopped = false; await step(); if (stopped) return; commit(); }',
  ],
});
