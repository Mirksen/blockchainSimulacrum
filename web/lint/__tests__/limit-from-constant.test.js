import { testRule } from './testRule.js';

testRule('limit-from-constant', {
  good: [
    't("The list shows up to {n} recent attempts.", { n: ROWS });',
    'const n = MAX_ROWS.toLocaleString(locale()); t("The list shows up to {n} recent attempts.", { n });',
    '<p>At most {MAX_MINERS} miners race.</p>',
    // Asks the visitor to add up numbers; no limit.
    't("The parts add up to {total}.", { total });',
    't("Up to now {n} blocks", { n: blocks });',
  ],
  bad: [
    't(`About ${rate} attempts per second; the list shows up to ${stream.length} recent attempts.`);',
    't("The list shows up to {n} recent attempts.", { n: stream.length });',
    '<p>At most {rows.length} rows</p>',
    'const text = `bis zu ${count} Versuche`;',
  ],
});
