/**
 * With the missions open, the Chain lab was wider than the column it stands in: its width was
 * computed from the window. A box in the page may take its width from the window only up to
 * `max-width: 100%`. Boxes that float over the page (`fixed`, `absolute`) have no column.
 */
import { createRule, declarations } from './shared/createRule.js';

const WIDTH = /^(min-)?(width|inline-size)$/;
const WINDOW_UNIT = /\d(?:[sld]?v[wi]|v(?:max|min))\b/;

export default createRule(
  'viewport-width-needs-limit',
  (property, value) => `\`${property}: ${value}\` follows the window, not the column the box stands in. Use % or cqi, or add \`max-width: 100%\``,
  ({ root, report }) => root.walkRules((rule) => {
    const own = declarations(rule);
    const has = (property, pattern) => own.some(({ prop, value }) => prop === property && pattern.test(value));
    if (has('position', /^(fixed|absolute)$/)) return;
    const limited = has('max-width', /(^|\s|\()100%/) || has('max-inline-size', /(^|\s|\()100%/);
    for (const node of own) {
      if (!WIDTH.test(node.prop) || !WINDOW_UNIT.test(node.value)) continue;
      // `min-width` wins against `max-width`, so there the limit does not help.
      if (!limited || node.prop.startsWith('min-')) report(node, node.prop, node.value);
    }
  }),
);
