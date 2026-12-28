/**
 * The guards guard themselves: a rule that has no test, or that no file is
 * checked with, looks like a passing check and protects nothing.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { expect, it } from 'vitest';
import plugin from '../plugin.js';

const lint = fileURLToPath(new URL('..', import.meta.url));
const root = fileURLToPath(new URL('../../..', import.meta.url));

/** One real file for each part of the repository that has its own rules. */
const SAMPLES = [
  'main.js', 'server/src/app.js', 'shared/pool-proof.mjs', 'web/src/App.jsx', 'web/src/lib/blockchain.js',
  'web/src/__tests__/AppMining.test.jsx', 'web/scripts/acceptance.mjs', '.github/scripts/wait-for-release.mjs',
];

it('has a test with accepted and reported code for every rule', () => {
  const css = readdirSync(`${lint}css`).filter((file) => file.endsWith('.js')).map((file) => `css-${file.slice(0, -3)}`);
  const names = [...Object.keys(plugin.rules), ...css];
  for (const name of names) {
    const test = `${lint}__tests__/${name}.test.js`;
    expect(existsSync(test), `${name} has no test`).toBe(true);
    expect(readFileSync(test, 'utf8')).toMatch(/\bgood: \[[\s\S]*\bbad: \[/);
  }
  const tests = readdirSync(`${lint}__tests__`).filter((file) => file.endsWith('.test.js') && file !== 'guards.test.js');
  expect(tests.map((file) => file.replace('.test.js', '')).filter((name) => !names.includes(name))).toEqual([]);
});

it('switches every rule on as an error for the files it is about', async () => {
  const eslint = new ESLint({ cwd: root });
  const on = new Set();
  for (const file of SAMPLES) {
    expect(existsSync(root + file), `${file} is gone; name another sample`).toBe(true);
    const { rules } = await eslint.calculateConfigForFile(root + file);
    for (const [name, [severity]] of Object.entries(rules)) if (severity === 2) on.add(name);
  }
  expect(Object.keys(plugin.rules).filter((name) => !on.has(`pow/${name}`))).toEqual([]);
});
