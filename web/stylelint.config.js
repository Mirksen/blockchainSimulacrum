/**
 * Style rules. Like the lint rules in `lint/`, each one stands for a class of
 * breakages that got through before; see docs/guards.md. Our own rules live in
 * `lint/css/`, one per file.
 */
import { readdirSync } from 'node:fs';

const own = readdirSync(new URL('./lint/css/', import.meta.url)).filter((file) => file.endsWith('.js'));

export default {
  plugins: own.map((file) => `./lint/css/${file}`),
  reportDescriptionlessDisables: true,
  reportInvalidScopeDisables: true,
  reportNeedlessDisables: true,
  rules: {
    'declaration-block-no-duplicate-properties': [true, { ignore: ['consecutive-duplicates-with-different-values'] }],
    'property-no-unknown': true,
    'unit-no-unknown': true,
    'block-no-empty': true,
  },
};
