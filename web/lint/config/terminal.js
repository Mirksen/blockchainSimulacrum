/** The historical terminal program in the root of the repository. */
import globals from 'globals';
import { TERMINAL } from '../files.js';

const PROGRAM = TERMINAL.filter((glob) => !glob.startsWith('tests/'));

export default [
  { files: TERMINAL, languageOptions: { sourceType: 'commonjs', globals: globals.node } },
  {
    files: PROGRAM,
    rules: {
      'pow/reduce-needs-start': 'error',
      'pow/predicate-does-not-throw': 'error',
      'pow/parse-outside-text': 'error',
      'pow/no-literal-identity': 'error',
      'pow/no-secret-output': 'error',
      // An assignment inside a returned expression changes the state while it seems to compute.
      'no-return-assign': ['error', 'always'],
      'array-callback-return': 'error',
    },
  },
];
