/** What a visitor reads: numbers, units, names and translations. */
import { APP, COMPONENTS, UNIT_TESTS } from '../files.js';

export default [
  {
    files: APP,
    ignores: UNIT_TESTS,
    rules: {
      'pow/formatted-values': 'error',
      'pow/limit-from-constant': 'error',
      'pow/names-can-change': 'error',
      'pow/no-colour-names': 'error',
      'pow/plural-by-count': 'error',
    },
  },
  { files: COMPONENTS, ignores: UNIT_TESTS, rules: { 'pow/empty-is-a-state': 'error' } },
];
