import stylelint from 'stylelint';

/**
 * The frame every own style rule needs. `check` gets the parsed file, the other style
 * sheets (`referenceFiles` in stylelint.config.js) and `report(node, ...message arguments)`.
 */
export function createRule(name, message, check) {
  const ruleName = `pow/${name}`;
  const { ruleMessages, validateOptions, report } = stylelint.utils;
  const messages = ruleMessages(ruleName, { rejected: message });
  const rule = (primary) => (root, result) => {
    if (!validateOptions(result, ruleName, { actual: primary, possible: [true] })) return;
    check({
      root,
      others: result.stylelint.referenceRoots ?? [],
      report: (node, ...messageArgs) => report({ ruleName, result, node, message: messages.rejected, messageArgs, word: node.prop ?? node.selector }),
    });
  };
  Object.assign(rule, { ruleName, messages, meta: { url: `web/lint/css/${name}.js` } });
  return stylelint.createPlugin(ruleName, rule);
}

/** The declarations written directly in a rule, without those of rules nested in it. */
export const declarations = (rule) => rule.nodes.filter((node) => node.type === 'decl');

/** True inside `@name …` whose parameters match, at any depth. */
export function isInside(node, name, params = /(?:)/) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === 'atrule' && name.test(parent.name) && params.test(parent.params)) return true;
  }
  return false;
}
