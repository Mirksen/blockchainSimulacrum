/**
 * A function that answers whether something worked is asked for a reason: the demo ignored
 * that answer, so the finished round was never stored. Use the answer, or write `void` to say
 * that it does not matter here.
 */
import { contains, isFunction, lookups, nameOf, walk } from '../ast.js';

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { dropped: '`{{name}}` tells whether it worked, and this call ignores it. Handle both answers, or write `void {{name}}(…)` when neither matters here.' },
  },
  create(context) {
    const { functionOf } = lookups(context);
    const decides = new Map();
    // true and false, or `{ ok }` and `{ success }`, on the ways out of one function.
    function isDecision(fn) {
      if (!decides.has(fn)) {
        const answers = new Set();
        let all = fn.body.type === 'BlockStatement';
        walk(fn.body, node => {
          if (isFunction(node)) return false;
          if (node.type === 'ReturnStatement') {
            const value = node.argument;
            const flag = value?.type === 'ObjectExpression' ? value.properties.find(property => /^(?:ok|success)$/.test(property.key?.name ?? ''))?.value : value;
            if (typeof flag?.value === 'boolean') answers.add(flag.value);
            else if (!value || !contains(value, part => part.type === 'BinaryExpression')) all = all && Boolean(flag && flag !== value);
          }
          return true;
        });
        decides.set(fn, all && answers.size === 2);
      }
      return decides.get(fn);
    }
    return {
      'ExpressionStatement > CallExpression[callee.type="Identifier"], ExpressionStatement > AwaitExpression > CallExpression[callee.type="Identifier"]'(node) {
        const fn = functionOf(node.callee);
        if (fn && isDecision(fn)) context.report({ node, messageId: 'dropped', data: { name: nameOf(node.callee) } });
      },
    };
  },
};
