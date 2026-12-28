import { testStyleRule } from './testStyleRule.js';

testStyleRule('role-keeps-its-colour', {
  good: [
    '.ticker-zero { color: var(--proof-color); font-weight: 600; }',
    '.ticker-was .band-zero { color: var(--text-3); }',
    '.octet .different:not(.zero) { color: var(--red); }',
    '.die .is-zero { fill: var(--amber-bg); stroke: var(--proof-color); }',
    '.is-invalid .band-link { background: var(--green); }',
    '.pill.is-ok { color: var(--green); }',
    '.pill.is-err { color: var(--red); }',
    '.pill.is-broken { color: var(--amber); }',
    '.validator { color: var(--red); }',
    '.is-zero > .hint { color: var(--blue); }',
  ],
  bad: [
    '.ticker-zero { color: var(--green); font-weight: 600; }',
    '.hash .is-zeros { color: var(--blue); }',
    '.hash [data-kind="zeros"] { border-bottom: 1px solid var(--amber); }',
    '.hash.is-leading, .hash-zero::after { background: var(--green); }',
    '.pill.is-valid { color: var(--red); }',
    '.card .is-invalid { color: var(--green); }',
    '.link:is(.is-broken, .is-late) { stroke: var(--green); }',
    '@media (max-width: 600px) { .ticker-zero { color: var(--green); } }',
  ],
});
