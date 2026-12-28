/** What holds for every JavaScript file in the repository. */
import js from '@eslint/js';
import globals from 'globals';
import pow from '../plugin.js';
import { NODE, PAGE_SCRIPTS, SCRIPTS, SERVER } from '../files.js';

export default [
  {
    files: ['**/*.{js,jsx,mjs,cjs}'],
    plugins: { pow },
    extends: [js.configs.recommended],
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    languageOptions: { ecmaVersion: 'latest', parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]' }],
      // A switched-off check says why, or nobody can tell whether it still has to be off.
      'pow/disable-needs-reason': 'error',
    },
  },
  { files: [...SCRIPTS, ...SERVER, ...NODE], languageOptions: { globals: globals.node } },
  { files: [...SCRIPTS, ...PAGE_SCRIPTS], languageOptions: { globals: globals.browser } },
];
