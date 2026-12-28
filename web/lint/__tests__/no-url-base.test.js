import { testRule } from './testRule.js';

testRule('no-url-base', {
  good: [
    "const target = `http://localhost${req.url ?? '/'}`; if (URL.canParse(target)) route(new URL(target));",
    "readFileSync(new URL('../../shared/genesis.json', import.meta.url), 'utf8');",
    "const path = URL.parse(`http://localhost${req.url ?? '/'}`)?.pathname;",
  ],
  bad: [
    // app.js: a path starting with // was read as a host and ended in a 500.
    "const url = new URL(req.url ?? '/', 'http://localhost');",
    'const url = new URL(req.url, `http://${req.headers.host}`);',
    "const url = URL.parse(req.url, 'http://localhost');",
    "if (URL.canParse(req.url, base)) next();",
  ],
});
