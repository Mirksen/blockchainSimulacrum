import { testRule } from './testRule.js';

testRule('parse-outside-text', {
  good: [
    "config.miningLog = process.argv[3] === 'true';",
    "const logging = process.argv[3] ?? 'false'; config.miningLog = logging === 'true' || logging === '1';",
    'const some = Boolean(process.argv.length > 3);',
    "const quiet = !!process.argv.includes('--quiet');",
    'const shown = Boolean(state.open);',
    "const known = Boolean(cache.get('chain'));",
    'if (!process.env.TOKEN) stop();',
  ],
  bad: [
    'config.miningLog = Boolean(process.argv[3]);',
    'const logging = process.argv[3]; config.miningLog = !!logging;',
    'const share = Boolean(process.env.SHARE_USAGE);',
    "const muted = !!localStorage.getItem('muted');",
    "const step = Boolean(new URLSearchParams(location.search).get('step'));",
    "const step = Boolean(url.searchParams.get('step') ?? '0');",
    "const auto = !!formData.get('auto');",
  ],
});
