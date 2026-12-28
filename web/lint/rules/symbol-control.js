/**
 * `<button onClick={onClose}>✕</button>` is read out as "multiplication x", and
 * every hand-made close button had its own size. A symbol alone names nothing.
 */
import { partsOf } from '../visibleText.js';
import { attribute, tagOf } from '../jsx.js';

const CLOSE = /^[×✕✖✗✘╳⨯xX]$/;

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      close: 'Use <CloseButton aria-label=…>: it has the size, the focus ring and the icon that all close buttons share.',
      name: '"{{symbol}}" is no name for a control. Add an aria-label that says what it does.',
    },
  },
  create(context) {
    return {
      JSXElement(node) {
        if (!/^(?:button|a|summary)$/.test(tagOf(node) ?? '') && attribute(node, 'role')?.value !== 'button') return;
        const parts = node.children.flatMap((child) => (child.type === 'JSXElement' ? child.children.flatMap(partsOf) : partsOf(child)));
        if (!parts.length || parts.some((part) => part.text === undefined)) return;
        const symbol = parts.map((part) => part.text).join('').trim();
        if (CLOSE.test(symbol)) context.report({ node: node.openingElement, messageId: 'close' });
        if (symbol && !/[\p{L}\p{N}]/u.test(symbol) && !attribute(node, 'aria-label') && !attribute(node, 'aria-labelledby')) {
          context.report({ node: node.openingElement, messageId: 'name', data: { symbol } });
        }
      },
    };
  },
};
