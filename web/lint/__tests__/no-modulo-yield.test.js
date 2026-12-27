import { testRule } from './testRule.js';

testRule('no-modulo-yield', {
  good: [
    'while (!winner) { for (const miner of miners) { tries++; since++; } if (since >= 50) { since = 0; await nextTurn(); } }',
    // One step per turn never jumps over a multiple.
    'for (let i = 0; i < 100; i++) { if (i % 5 === 0) draw(i); }',
    'while (attempts < limit) { attempts++; if (attempts % batch === 0) report(); }',
    'const even = index % 2 === 0;',
  ],
  bad: [
    // Some weights almost never hit a multiple of 50: Stop and the page froze.
    'while (!winner) { for (const miner of miners) { for (let i = 0; i < miner.turns; i++) { tries++; } } if (tries % 50 === 0) { await nextTurn(); } }',
    'while (!winner) { tries += miner.weight; if (tries % 50 === 0) report(); }',
  ],
});
