import stylelint from 'stylelint';
import { expect, it } from 'vitest';

/** Runs one of our style rules against CSS it must report (`bad`) and CSS it must accept (`good`). */
export function testStyleRule(name, { good, bad }) {
  const lint = async (code) => {
    const plugin = (await import(`../css/${name}.js`)).default;
    const { results } = await stylelint.lint({ code, config: { plugins: [plugin], rules: { [`pow/${name}`]: true } } });
    expect(results[0].parseErrors, code).toEqual([]);
    return results[0].warnings;
  };
  it.each(good)(`${name} accepts %s`, async (code) => { expect(await lint(code)).toEqual([]); });
  it.each(bad)(`${name} reports %s`, async (code) => {
    const warnings = await lint(code);
    expect(warnings.map(({ rule }) => rule)).toContain(`pow/${name}`);
  });
}
