import { testRule } from './testRule.js';

testRule('no-plain-lookup', {
  good: [
    "const VIEWS = { pool: 'pool' }; const view = path => (Object.hasOwn(VIEWS, path) ? VIEWS[path] : 'workbench');",
    "const VIEWS = { pool: 'pool' }; const has = path => Object.hasOwn(VIEWS, path) && VIEWS[path].open;",
    "const VIEWS = { __proto__: null, pool: 'pool' }; const view = path => VIEWS[path] ?? 'workbench';",
    // Without a fallback the key is one of the table's own.
    "const LABELS = { start: 'Start' }; const label = view => LABELS[view];",
    'const names = new Map(); const nameOf = id => names.get(id) ?? id;',
    'const LIST = [1, 2]; const at = index => LIST[index] ?? 0;',
    'function count(items) { const seen = {}; for (const item of items) seen[item] = (seen[item] ?? 0) + 1; return seen; }',
  ],
  bad: [
    "const VIEWS = { pool: 'pool' }; const view = path => VIEWS[path] ?? 'workbench';",
    'const TEXTS = { a: () => 1 }; const text = kind => TEXTS[kind]?.();',
    "const NOTES = { saved: 'saved' }; const note = state => NOTES[state] || '';",
    'const CODES = { gone: 1 }; const known = code => { if (!CODES[code]) return false; return true; };',
  ],
});
