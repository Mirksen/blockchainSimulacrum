import { testRule } from './testRule.js';

testRule('disable-needs-reason', {
  good: [
    '// eslint-disable-next-line no-undef -- set by the page under test\nfoo();',
    '// the word eslint-disable in a sentence is no directive\nlet a;',
  ],
  bad: [
    '// eslint-disable-next-line no-undef\nfoo();',
    '/* eslint-disable no-undef -- */ foo();',
    '// @ts-expect-error\nfoo();',
  ],
});
