import { testStyleRule } from './testStyleRule.js';

testStyleRule('motion-can-be-reduced', {
  good: [
    '.a { animation: spin 1s infinite; transition: opacity .2s; }',
    '@media (prefers-reduced-motion: reduce) { * { animation: none !important; scroll-behavior: auto !important; } }',
    '@media (prefers-reduced-motion: no-preference) { .a { animation: spin 1s infinite !important; } }',
    '.a { transition: none !important; }',
    '.a { display: none !important; }',
  ],
  bad: [
    '.a { animation: spin 1s infinite !important; }',
    '.a { transition: transform .3s !important; }',
    '.a { animation-duration: 2s !important; }',
    '.a { scroll-behavior: smooth !important; }',
    '@media (max-width: 600px) { .a { animation-name: spin !important; } }',
  ],
});
