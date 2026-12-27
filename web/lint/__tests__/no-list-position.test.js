import { testRule } from './testRule.js';

const list = code => `import { MISSIONS } from '../lib/missions'; ${code}`;

testRule('no-list-position', {
  good: [
    list("const done = MISSIONS.slice(0, MISSIONS.findIndex(({ id }) => id === 'change-the-past'));"),
    list('const first = MISSIONS[0]; const rest = MISSIONS.slice(1); const last = MISSIONS.at(-1);'),
    // A list the test wrote itself changes only with the test.
    'const ORDER = ["a", "b", "c"]; const two = ORDER.slice(0, 2);',
    "import { expect } from 'vitest'; const rows = render(); expect(rows[2]).toBeTruthy();",
  ],
  bad: [
    // A mission added in front turned these red.
    list('const old = MISSIONS.slice(0, 9).map(mission => mission.id);'),
    list('const step = MISSIONS[3].steps[0];'),
    list('const other = MISSIONS.at(-2);'),
    list("const BASICS = MISSIONS.filter(({ chapter }) => chapter === 'basics').map(({ id }) => id); const three = BASICS.slice(0, 3);"),
  ],
});
