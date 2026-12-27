/**
 * A notice that a timer takes away again must be a new object for each event. As a plain name
 * or `true`, the same event twice changes nothing: the second find showed no notice, a second
 * copy kept the old timer, and `Copied` stayed next to a hash that had changed.
 */
import { contains, isFunction, lookups, nameOf, walk } from '../ast.js';

const isEmpty = node => !node || (node.type === 'Literal' && !node.value) || (node.type === 'Identifier' && node.name === 'undefined');

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { plain: 'A timer clears `{{value}}` again, so the same value twice neither shows nor restarts anything. Store a new object for each event that names what it is about, such as `{ id, text }`.' },
  },
  create(context) {
    const { functionOf, setsState, stateOf, valueOf, variable } = lookups(context);
    const isFresh = node => {
      if (!node) return true;
      const value = valueOf(node);
      if (value.type === 'ConditionalExpression') return isFresh(value.consequent) && isFresh(value.alternate);
      if (value.type === 'LogicalExpression') return isFresh(value.right);
      return isEmpty(value) || isFunction(value) || /^(?:Object|Array|New)Expression$/.test(value.type);
    };
    return {
      CallExpression(node) {
        if (!/^use(?:Layout)?Effect$/.test(nameOf(node.callee) ?? '') || node.arguments[1]?.type !== 'ArrayExpression') return;
        walk(node.arguments[0], timer => {
          if (timer.type !== 'CallExpression' || nameOf(timer.callee) !== 'setTimeout') return;
          contains(functionOf(timer.arguments[0])?.body, clear => {
            if (!setsState(clear) || !isEmpty(clear.arguments[0])) return false;
            const { value, setter } = stateOf(clear.callee);
            if (!node.arguments[1].elements.some(item => item?.name === value)) return false;
            for (const { identifier } of variable(clear.callee).references) {
              const call = identifier.parent;
              if (call.type === 'CallExpression' && call.callee === identifier && setter && !isFresh(call.arguments[0] ?? null)) {
                context.report({ node: call, messageId: 'plain', data: { value } });
              }
            }
            return true;
          });
        });
      },
    };
  },
};
