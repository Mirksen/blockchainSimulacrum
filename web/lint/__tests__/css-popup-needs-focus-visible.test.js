import { testStyleRule } from './testStyleRule.js';

testStyleRule('popup-needs-focus-visible', {
  good: [
    '.tile:hover .tip, .tile-face:focus-visible ~ .tip, .tip:focus-within { display: block; }',
    '.tile:has(.tile-face:focus-visible) .tip { visibility: visible; }',
    '.row:is(:hover, :focus-within) .lamp { opacity: 0; }',
    '.row:focus-within .menu { display: none; }',
    '.field:focus-within .label { color: red; }',
    '.skip-link:focus { opacity: 1; }',
    '.a:focus, .b:not(.c) .d { display: block; }',
    '.a:focus-within,\n.b { display: block; }',
  ],
  bad: [
    '.tile:hover .tip, .tile:focus-within .tip { display: block; }',
    '.tile:focus > .tip { visibility: visible; }',
    '.button:focus + .bubble { opacity: 1; }',
    '.button:focus ~ .bubble { opacity: .9; }',
    '.tile:is(:hover, :focus) .tip { display: grid; }',
    '.tile:is(:focus, :hover) .tip { display: grid; }',
    '.tile:has(.face:focus) .tip { display: block; }',
    '.tile:focus-within:not(.is-off) .tip { display: block; }',
    '@media (hover: hover) { .tile:focus-within .tip { display: flex; color: red; } }',
  ],
});
