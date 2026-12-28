import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';
import plugin from '../plugin.js';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } } },
});

/** Runs one of our rules against code it must report (`bad`) and code it must accept (`good`). */
export function testRule(name, { good, bad }) {
  const only = (item) => (typeof item === 'string' ? { code: item } : item);
  tester.run(name, plugin.rules[name], {
    valid: good.map(only),
    invalid: bad.map((item) => ({ errors: 1, ...only(item) })),
  });
}
