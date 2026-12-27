/**
 * A frame or timer runs later, when the condition around it may no longer hold: the chain row
 * jumped back although the learner had scrolled away in between. The callback reads the ref
 * that guards it itself.
 */
import { contains, isFunction, lookups, nameOf, walk } from '../ast.js';

const LATER = /^(?:requestAnimationFrame|setTimeout|queueMicrotask|requestIdleCallback)$/;

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { early: 'By the time this callback runs, `{{ref}}` can have changed. Check it inside the callback.' },
  },
  create(context) {
    const { sourceCode } = context;
    const { functionOf } = lookups(context);
    const refsIn = node => {
      const refs = new Set();
      walk(node, inner => { if (inner.type === 'MemberExpression' && !inner.computed && inner.property.name === 'current') refs.add(sourceCode.getText(inner)); });
      return refs;
    };
    // Every function the callback can reach within this file.
    const reads = (fn, ref, depth = 2) => contains(fn.body, node => (node.type === 'MemberExpression' && sourceCode.getText(node) === ref && !(node.parent.type === 'AssignmentExpression' && node.parent.left === node))
      || Boolean(depth && node.type === 'CallExpression' && functionOf(node.callee) && reads(functionOf(node.callee), ref, depth - 1)));

    function check(test, guarded) {
      const refs = refsIn(test);
      if (!refs.size) return;
      walk(guarded, node => {
        if (isFunction(node)) return false;
        if (node.type !== 'CallExpression' || !LATER.test(nameOf(node.callee) ?? '')) return true;
        const callback = functionOf(node.arguments[0]);
        const ref = callback && [...refs].find(name => !reads(callback, name));
        if (ref) context.report({ node, messageId: 'early', data: { ref } });
        return true;
      });
    }
    return {
      IfStatement: node => check(node.test, node.consequent),
      'LogicalExpression[operator="&&"]': node => check(node.left, node.right),
    };
  },
};
