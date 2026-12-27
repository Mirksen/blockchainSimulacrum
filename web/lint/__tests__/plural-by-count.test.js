import { testRule } from './testRule.js';

testRule('plural-by-count', {
  good: [
    '<p>{n === 1 ? t("1 block") : t("{n} blocks", { n })}</p>',
    'function text(count, tries) { return count === 1 ? t("{one} try", { one: tries }) : t("{count} tries", { count }); }',
    'function text(n) { if (n === 1) return t("1 block"); return t("{n} blocks", { n }); }',
    'const n = count.toLocaleString(locale()); const text = count === 1 ? t("1 try") : t("{n} tries", { n });',
    // A fixed limit is not one.
    't("At most {n} miners race.", { n: MAX_MINERS });',
    // One block, and the noun of the whole group.
    't("#{n} stores the hash of the block before it.", { n });',
    't("{done} of {total} steps", { done, total });',
    '<p>{zeros}/{difficulty} zeros</p>',
    't("{name} pays {amount}.", { name, amount });',
    '<p>{seconds} s</p>',
    '<p>{n} is odd</p>',
  ],
  bad: [
    { code: "<p>Last {ROUND_WINDOW} blocks: {formatNumber(miner.summary.window.proofs)} blocks · best {miner.summary.window.bestZeros ?? '—'} zeros</p>", errors: 2 },
    '<span className="settings-dialog-unit">{difficulty} leading zeros</span>',
    'const text = `${count} new blocks`;',
    't("{n} tries so far", { n: tries.toLocaleString(locale()) });',
    // The branch asks about another number.
    '<p>{miners === 1 ? <b>one</b> : t("{n} races", { n: races })}</p>',
  ],
});
