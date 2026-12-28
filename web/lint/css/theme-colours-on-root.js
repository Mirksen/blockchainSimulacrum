/**
 * Views showed different palettes and the logo changed colour with the desk, because one view
 * class gave the global colour tokens other values. A colour token of `:root` gets its value on
 * `:root` or `html[data-theme]` only; a component that needs another colour uses another token.
 */
import { createRule, declarations } from './shared/createRule.js';

const COLOUR = /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/i;
const isRoot = (rule) => rule.type === 'rule' && rule.selectors.every((selector) => /^(:root|html)(?![-\w])[^\s>+~]*$/.test(selector.trim()));

/** Custom properties that hold a colour on the root, also those that take it from another one. */
function colourTokens(roots) {
  const values = [];
  for (const root of roots) {
    root.walkRules((rule) => {
      if (isRoot(rule)) for (const { prop, value } of declarations(rule)) if (prop.startsWith('--')) values.push([prop, value]);
    });
  }
  const found = new Set();
  for (let size = -1; size !== found.size;) {
    size = found.size;
    for (const [name, value] of values) {
      if (COLOUR.test(value) || value.match(/var\(--[\w-]+/g)?.some((use) => found.has(use.slice('var('.length)))) found.add(name);
    }
  }
  return found;
}

export default createRule(
  'theme-colours-on-root',
  (property, selector) => `"${selector}" gives the global colour token ${property} another value, so the same colour differs between views. Set it on :root and html[data-theme="light"], or use another token here`,
  ({ root, others, report }) => {
    const tokens = colourTokens([root, ...others]);
    root.walkDecls(/^--/, (node) => {
      if (node.parent.type === 'rule' && !isRoot(node.parent) && tokens.has(node.prop)) report(node, node.prop, node.parent.selector);
    });
  },
);
