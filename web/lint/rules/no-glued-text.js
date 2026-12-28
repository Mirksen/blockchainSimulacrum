/**
 * `textContent` of an element with several parts glues their words: '2Take a fingerprint'. A
 * test with such a text breaks with every space or tag between the parts, and hides that a
 * screen reader gets the glued words too. Look at each part, or at the accessible name.
 */
import { contains, walk } from '../ast.js';

// A new word that starts right behind another one, a number or a sign.
const GLUED = /[\p{Ll}\p{Nd}✓×%)]\p{Lu}\p{Ll}{2}/u;

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { glued: 'This expects words from several elements glued together ("{{glue}}"). Check each part on its own, or the accessible name.' },
  },
  create(context) {
    return {
      'CallExpression[callee.property.name=/^to(?:Be|Equal|StrictEqual|Contain|Match)$/]'(node) {
        if (!contains(node.callee.object, inner => inner.type === 'MemberExpression' && inner.property.name === 'textContent')) return;
        for (const expected of node.arguments) {
          walk(expected, inner => {
            const text = inner.type === 'TemplateElement' ? inner.value.cooked : inner.type === 'Literal' && !inner.regex ? inner.value : null;
            const glue = typeof text === 'string' ? text.match(GLUED)?.[0] : null;
            if (glue) context.report({ node: inner, messageId: 'glued', data: { glue } });
          });
        }
      },
    };
  },
};
