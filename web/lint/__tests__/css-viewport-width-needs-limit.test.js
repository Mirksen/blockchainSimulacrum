import { testStyleRule } from './testStyleRule.js';

testStyleRule('viewport-width-needs-limit', {
  good: [
    '.a { width: min(1120px, calc(100vw - 32px)); max-width: 100%; }',
    '.a { width: min(1120px, 100%); }',
    '.a { position: fixed; width: min(420px, calc(100vw - 2 * var(--s-4))); }',
    '.a { position: absolute; min-width: 40vw; }',
    '.a { width: 60vw; max-width: min(900px, 100%); }',
    '.a { max-width: calc(100vw - 24px); padding: 0 3vw; }',
    '.a { width: min(282px, 42dvh); }',
  ],
  bad: [
    '.a { width: min(1120px, calc(100vw - 32px)); max-height: 80%; }',
    '.a { width: 94dvw; }',
    '.a { inline-size: 50vi; }',
    '.a { width: 100vw; max-width: 1200px; }',
    '.a { min-width: 60vw; max-width: 100%; }',
    '.a { position: relative; width: 90vw; }',
    '.a { position: fixed; & .b { width: 90vw; } }',
  ],
});
