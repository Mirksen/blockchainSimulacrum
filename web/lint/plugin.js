/**
 * Our own lint rules: every file in `rules/` is one rule, named after the file.
 * A rule exists because a whole class of breakages got through without it; the
 * file says which. `__tests__/guards.test.js` keeps each rule tested and on.
 */
import { readdirSync } from 'node:fs';

const names = readdirSync(new URL('./rules/', import.meta.url))
  .filter((file) => file.endsWith('.js'))
  .map((file) => file.slice(0, -'.js'.length))
  .sort();

const rules = Object.fromEntries(await Promise.all(names.map(
  async (name) => [name, (await import(`./rules/${name}.js`)).default],
)));

export default { meta: { name: 'pow' }, rules };
