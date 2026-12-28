/**
 * A `catch` that computes another answer hides the error: an impossible reward got the hash of
 * a text as its ID and looked like a valid transaction. A `catch` returns a constant that says
 * "nothing" (null, false, a fixed value), reports, or throws again.
 */
import { contains, isFunction, walk } from '../ast.js';

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { computed: 'This hides the error behind a value computed another way. Return null, false or a fixed value, or throw again.' },
  },
  create(context) {
    return {
      CatchClause(node) {
        // With the error in hand, the answer can be about the error.
        if (node.param) return;
        walk(node.body, inner => {
          if (isFunction(inner)) return false;
          if (inner.type === 'ReturnStatement' && contains(inner.argument, part => isComputed(part), { own: true })) context.report({ node: inner, messageId: 'computed' });
          return true;
        });
      },
    };
  },
};

// A call without arguments is a fixed start value, `Promise.resolve(false)` the async way to say false.
const isComputed = node => (node.type === 'CallExpression' && node.arguments.length > 0 && node.callee.object?.name !== 'Promise') || (node.type === 'TemplateLiteral' && node.expressions.length > 0)
  || (node.type === 'BinaryExpression' && /^[-+*/%]$/.test(node.operator));
