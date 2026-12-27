/** The historical terminal program in the root of the repository. */
import globals from 'globals';
import { TERMINAL } from '../files.js';

export default [
  { files: TERMINAL, languageOptions: { sourceType: 'commonjs', globals: globals.node } },
];
