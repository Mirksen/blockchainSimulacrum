import { testRule } from './testRule.js';

testRule('reduce-needs-start', {
  good: [
    'const fees = memPool.map((tx) => tx.fee).reduce((sum, fee) => sum + fee, 0);',
    'reduce(add);',
    'const store = list.reduce(...args);',
  ],
  bad: [
    'const fees = memPool.map((tx) => tx.fee).reduce(add);',
    'const last = names?.reduceRight((all, name) => all + name);',
    "list['reduce'](add);",
  ],
});
