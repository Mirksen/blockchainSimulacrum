/**
 * `count % 50 === 0` misses its moment when the counter grows by more than one between two
 * checks: the mining loop almost never gave the page a turn, so Stop and the page froze.
 */
import { contains, isFunction, nameOf } from '../ast.js';

const LOOP = /^(?:For|While|DoWhile|ForOf|ForIn)Statement$/;

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { step: '`{{counter}}` can jump over the multiple this waits for. Count since the last time instead: `if (since >= n) { since = 0; … }`.' },
  },
  create(context) {
    return {
      'BinaryExpression[operator="%"]'(node) {
        const counter = nameOf(node.left);
        const compared = node.parent;
        if (!counter || compared.type !== 'BinaryExpression' || !/^[!=]==?$/.test(compared.operator)) return;
        const loop = loopAround(node);
        if (!loop) return;
        const jumps = contains(loop.body, inner => (inner.type === 'AssignmentExpression' && inner.operator === '+=' && nameOf(inner.left) === counter && inner.right.value !== 1)
          || (inner.type === 'UpdateExpression' && nameOf(inner.argument) === counter && loopAround(inner) !== loop));
        if (jumps) context.report({ node: compared, messageId: 'step', data: { counter } });
      },
    };
  },
};

function loopAround(node) {
  for (let at = node.parent; at && !isFunction(at); at = at.parent) if (LOOP.test(at.type)) return at;
  return null;
}
