/** The React app: hooks, state, effects, accessibility. */
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import { APP, UNIT_TESTS } from '../files.js';

export default [
  {
    files: APP,
    extends: [reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
    languageOptions: { globals: globals.browser },
  },
  // Nothing in a test is replaced while the page runs.
  { files: UNIT_TESTS, rules: { 'react-refresh/only-export-components': 'off' } },
  {
    files: APP,
    ignores: UNIT_TESTS,
    rules: {
      // As errors: a warning passes the check and nobody reads it.
      'react-hooks/exhaustive-deps': 'error', 'react-hooks/incompatible-library': 'error', 'react-hooks/unsupported-syntax': 'error',
      'pow/no-stale-state': 'error', 'pow/run-owns-its-flag': 'error', 'pow/lazy-initial-state': 'error', 'pow/late-state': 'error', 'pow/fresh-notice': 'error',
      'pow/release-on-unmount': 'error', 'pow/guard-in-frame': 'error', 'pow/no-modulo-yield': 'error', 'pow/use-the-decision': 'error', 'pow/checked-input': 'error', 'pow/answer-is-used': 'error',
      // The browser checks look at a page once its parts are there: they wait until no placeholder is left.
      'no-restricted-syntax': ['error', { selector: "JSXOpeningElement[name.name='Suspense'] > JSXAttribute[name.name='fallback'] > JSXExpressionContainer > JSXElement > JSXOpeningElement:not(:has(> JSXAttribute[name.name='data-loading']))", message: 'Mark what stands in for a part that loads with data-loading, so that the browser checks wait for the part (scripts/invariants.helpers.mjs).' }],
      'pow/no-computed-fallback': 'error', 'pow/enter-does-not-reopen': 'error', 'pow/one-home': 'error', 'pow/no-plain-lookup': 'error', 'pow/return-focus': 'error', 'pow/identity-key': 'error',
    },
  },
];
