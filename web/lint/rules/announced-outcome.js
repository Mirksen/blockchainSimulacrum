/**
 * An error or a success text appeared after an action, and a screen reader said
 * nothing: the text was put into a plain element. Whatever shows up because of
 * an outcome belongs into a live region.
 */
import { partsOf } from '../visibleText.js';
import { isHidden, isLive, parentElement } from '../jsx.js';

/** How the code calls an outcome. These are kinds of results, not names of components. */
const OUTCOME = /(?:error|invalid|fail(?:ed|ure)|success|feedback|copied|refused)$/i;

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { silent: 'This text appears because of `{{name}}`, and nobody hears it. Give it role="alert" (a problem) or role="status" (a result), or show it inside a region that has one.' },
  },
  create(context) {
    const nameOf = (test) => (test.type === 'Identifier' ? test.name
      : test.type === 'MemberExpression' && !test.computed ? test.property.name
        : test.type === 'ChainExpression' ? nameOf(test.expression)
          : test.type === 'LogicalExpression' && test.operator === '&&' ? nameOf(test.right) ?? nameOf(test.left)
            : null);
    const hasText = (element) => element.children.flatMap(partsOf).some((part) => (part.element?.type === 'JSXElement' && !isHidden(part.element)
      ? hasText(part.element) : part.value || /\p{L}/u.test(part.text ?? '')));
    const hasLive = (element) => isLive(element)
      || element.children.some((child) => child.type === 'JSXElement' && hasLive(child));

    function check(test, shown) {
      const name = nameOf(test);
      if (!name || !OUTCOME.test(name) || shown.type !== 'JSXElement' || isHidden(shown) || !hasText(shown) || hasLive(shown)) return;
      for (let parent = parentElement(shown); parent; parent = parentElement(parent)) if (isLive(parent)) return;
      context.report({ node: shown.openingElement, messageId: 'silent', data: { name } });
    }
    return {
      'JSXExpressionContainer > LogicalExpression[operator="&&"]': (node) => check(node.left, node.right),
      'JSXExpressionContainer > ConditionalExpression': (node) => check(node.test, node.consequent),
    };
  },
};
