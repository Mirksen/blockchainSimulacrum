/** The parts of the repository, as lint patterns from its root. */
export const APP = ['web/src/**/*.{js,jsx}'];
export const COMPONENTS = ['web/src/**/*.jsx'];
export const UNIT_TESTS = ['web/src/**/__tests__/**', 'web/lint/__tests__/**'];
export const SCRIPTS = ['web/scripts/**/*.mjs'];
export const PAGE_SCRIPTS = ['web/scripts/**/*.page.js'];
export const SERVER = ['server/**/*.{js,mjs}', 'shared/**/*.mjs'];
export const TERMINAL = ['*.js', '*.cjs', 'tests/**/*.cjs'];
export const NODE = ['web/*.js', 'web/lint/**/*.js', '.github/**/*.mjs', 'deploy/**/*.{js,mjs,cjs}', '*.mjs'];
