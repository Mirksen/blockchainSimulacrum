import { testRule } from './testRule.js';

testRule('names-can-change', {
  good: [
    't("{coin} is virtual.", { coin: coinName });',
    'function Wallets({ coinName = DEFAULT_COIN_NAME }) { return coinName; }',
    { code: "export const DEFAULT_COIN_NAME = 'powfyicoin';", filename: 'web/src/lib/coinName.js' },
    "const mine = miner.id === 'me';",
    "const known = miner.colorKey === 'minas';",
    "const aborted = error.name === 'AbortError';",
    'const same = miner.name === winner.name;',
  ],
  bad: [
    "const text = 'powfyicoin is virtual. It has no value.';",
    '<b>Powfyicoin</b>',
    'const text = `1 powfyicoin for ${name}`;',
    "function Wallets({ coinName = 'powfyicoin' }) { return coinName; }",
    "const color = miner?.name?.toLowerCase() === 'minas' ? 'minas' : 'other';",
    "if ('Alice' !== wallet.name) show();",
  ],
});
