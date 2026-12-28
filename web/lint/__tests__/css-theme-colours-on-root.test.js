import { testStyleRule } from './testStyleRule.js';

const TOKENS = ':root { --bg: #101113; --panel: rgb(1 2 3); --overlay: var(--panel); --glow: 0 0 4px var(--overlay); --r-md: 8px; --u: 1px; }';

testStyleRule('theme-colours-on-root', {
  good: [
    TOKENS,
    `${TOKENS} html[data-theme="light"] { --bg: #fff; --overlay: white; }`,
    `${TOKENS} @media (min-width: 600px) { :root { --bg: #222; } }`,
    `${TOKENS} .dialog { --r-md: 14px; --u: 2px; }`,
    `${TOKENS} .bar { --bar-colour: var(--bg); background: var(--bar-colour); }`,
    '.bar { --own: #fff; }',
  ],
  bad: [
    `${TOKENS} .app:is(.is-home, .is-lab) { --bg: #000; }`,
    `${TOKENS} html[data-theme="light"] .app { --bg: #eee; }`,
    `${TOKENS} .app { --overlay: transparent; }`,
    `${TOKENS} .app { --glow: none; }`,
    `${TOKENS} :root, .app { --bg: #000; }`,
    `${TOKENS} :root > .app { --bg: #000; }`,
    `${TOKENS} @media (min-width: 600px) { .card { & .head { --panel: red; } } }`,
    `${TOKENS} @keyframes flash { to { --bg: #fff; } }`,
  ],
});
