/**
 * In the published build every seal sat 58 px beside its ring: the CSS minifier drops
 * `translate`, `scale` and `rotate` when `transform` stands in the same rule, and puts them
 * in the wrong order when it stands before them.
 */
import { createRule, declarations } from './shared/createRule.js';

const SINGLE = new Set(['translate', 'scale', 'rotate']);

export default createRule(
  'no-mixed-transforms',
  (property) => `The CSS minifier loses \`${property}\` next to \`transform\` in one rule. Write the whole movement in one of the two ways`,
  ({ root, report }) => root.walkRules((rule) => {
    const own = declarations(rule);
    if (!own.some(({ prop }) => prop === 'transform')) return;
    for (const node of own) if (SINGLE.has(node.prop)) report(node, node.prop);
  }),
);
