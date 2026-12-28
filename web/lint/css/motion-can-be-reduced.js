/**
 * One rule in index.css switches every animation and transition off for visitors who ask for
 * less motion. An `!important` animation elsewhere beats it, so it has to stand in a
 * `prefers-reduced-motion` query.
 */
import { createRule, isInside } from './shared/createRule.js';

export default createRule(
  'motion-can-be-reduced',
  (property) => `\`${property}: … !important\` also runs for visitors who ask for less motion. Drop !important or put the rule in @media (prefers-reduced-motion: no-preference)`,
  ({ root, report }) => root.walkDecls(/^(animation|transition|scroll-behavior)/, (node) => {
    if (node.important && !/^(none|auto|0s)$/.test(node.value) && !isInside(node, /^media$/, /prefers-reduced-motion/)) report(node, node.prop);
  }),
);
