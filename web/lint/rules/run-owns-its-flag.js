/**
 * A stop flag shared by all runs and re-armed by each new one forgets an earlier stop: a Reset
 * during the setup was undone, and the old run still committed its block. Every run gets its
 * own token (an AbortController or an object), and only the current one may commit.
 */
import { awaitBefore, contains, functionAround, isAsync } from '../ast.js';

const CONDITIONS = { IfStatement: 'test', WhileStatement: 'test', DoWhileStatement: 'test', ForStatement: 'test', ConditionalExpression: 'test', LogicalExpression: 'left' };

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { shared: 'This run re-arms the shared flag `{{flag}}` that it checks later, so a stop meant for an earlier run is lost. Create an AbortController for each run and check its signal.' },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      'AssignmentExpression[operator="="][right.type="Literal"]'(node) {
        const fn = functionAround(node);
        if (typeof node.right.value !== 'boolean' || !isAsync(fn) || !isShared(node.left, fn)) return;
        const flag = sourceCode.getText(node.left);
        const later = contains(fn.body, inner => {
          const part = CONDITIONS[inner.type];
          return Boolean(part && inner[part]) && inner[part].range[0] > node.range[1] && (awaitBefore(fn, inner[part]) || waitsInLoop(inner, fn))
            && contains(inner[part], read => read.type === node.left.type && sourceCode.getText(read) === flag);
        });
        if (later) context.report({ node, messageId: 'shared', data: { flag } });
      },
    };

    // A ref, a property of something outside, or a variable declared outside the run.
    function isShared(target, fn) {
      const root = target.type === 'MemberExpression' ? rootOf(target) : target;
      if (root.type !== 'Identifier') return false;
      for (let scope = sourceCode.getScope(target); scope; scope = scope.upper) {
        if (scope.set.has(root.name)) return !within(scope.block, fn);
      }
      return true;
    }
  },
};

// A loop with an `await` anywhere in it comes back to its conditions after waiting.
const waitsInLoop = (node, fn) => {
  for (let at = node; at !== fn; at = at.parent) if (/^(?:For|While|DoWhile|ForOf)Statement$/.test(at.type) && contains(at, part => part.type === 'AwaitExpression', { own: true })) return true;
  return false;
};
const rootOf = node => { while (node.type === 'MemberExpression') node = node.object; return node; };
const within = (block, fn) => { for (let at = block; at; at = at.parent) if (at === fn) return true; return false; };
