/** Unit tests must not depend on luck, order or timing. */
import { UNIT_TESTS } from '../files.js';

export default [
  {
    files: UNIT_TESTS,
    rules: {
      'pow/one-home': ['error', { area: 'tests' }],
      'pow/lazy-part-awaited': 'error', 'pow/patient-waits': 'error', 'pow/no-list-position': 'error', 'pow/no-glued-text': 'error',
    },
  },
];
