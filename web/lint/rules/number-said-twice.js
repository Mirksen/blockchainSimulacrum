/**
 * "1", then "Mission 1": a round badge showed the number that the words beside it
 * say as well, and screen readers read both. A bare value that is repeated with
 * words next to it is decoration.
 */
import { partsOf } from '../visibleText.js';
import { attribute, isHidden } from '../jsx.js';

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { twice: 'The text beside this badge says `{{value}}` too, so it is read out twice. Add aria-hidden="true" to the badge.' },
  },
  create(context) {
    const { sourceCode } = context;

    /** The values an expression can show, through `a ? b : c` and `a && b`. */
    function values(node) {
      if (node.type === 'ConditionalExpression') return [...values(node.consequent), ...values(node.alternate)];
      if (node.type === 'LogicalExpression') return values(node.right);
      return /^(?:Identifier|MemberExpression|BinaryExpression)$/.test(node.type) ? [sourceCode.getText(node)] : [];
    }
    /** Does the element, or one inside it, say the value in a text with words? */
    function says(element, value) {
      if (element.type === 'JSXElement' && (isHidden(element) || attribute(element, 'aria-label'))) return false;
      const parts = element.children.flatMap(partsOf);
      const words = parts.some((part) => /\p{L}{2}/u.test(part.text ?? ''));
      return parts.some((part) => (part.element ? says(part.element, value) : words && part.value && values(part.value).includes(value)));
    }

    return {
      JSXElement(node) {
        if (isHidden(node) || !/^JSX(?:Element|Fragment)$/.test(node.parent.type)) return;
        const parts = node.children.flatMap(partsOf).filter((part) => part.text?.trim() !== '');
        if (parts.length !== 1 || !parts[0].value) return;
        for (let parent = node.parent; /^JSX/.test(parent.type); parent = parent.parent) {
          if (parent.type === 'JSXElement' && (isHidden(parent) || attribute(parent, 'aria-label'))) return;
        }
        const others = node.parent.children.filter((child) => child !== node && child.type === 'JSXElement');
        const twice = values(parts[0].value).find((value) => others.some((other) => says(other, value)));
        if (twice) context.report({ node: node.openingElement, messageId: 'twice', data: { value: twice } });
      },
    };
  },
};
