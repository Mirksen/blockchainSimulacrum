import { testStyleRule } from './testStyleRule.js';

testStyleRule('no-mixed-transforms', {
  good: [
    '.a { translate: -50% -50%; scale: 1 .9; rotate: 3deg; }',
    '.a { transform: translate(-50%, -50%) scaleY(.55); }',
    '.a { translate: -50% -50%; } :where(.a) { transform: scaleY(.55); }',
    '.a { transform: none; &:hover { translate: 0 -2px; } }',
    '@keyframes in { from { translate: 0 3px; } to { opacity: 1; } }',
  ],
  bad: [
    '.a { translate: -50% -50%; scale: 1 .936; transform: scaleY(.55); display: grid; }',
    '.a { transform: scaleY(.55); translate: 0 1px; }',
    '.a { rotate: 3deg; color: red; transform: none; }',
    '@keyframes in { from { translate: 0 3px; transform: scale(.9); } }',
    '.a { &:hover { scale: 1.1; transform: rotate(2deg); } }',
  ],
});
