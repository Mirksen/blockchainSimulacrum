/**
 * `useState(create())` and `useRef(create())` run `create()` on every render and throw the
 * result away: every render built a whole chain with new keys. The lazy form runs it once.
 */
import { contains, isFunction, nameOf } from '../ast.js';

// Empty containers and conversions cost nothing.
const CHEAP = new Set(['Map', 'Set', 'WeakMap', 'WeakSet']);
const isCheapCall = name => /^(?:use[A-Z]|Boolean$|Number$|String$)/.test(name ?? '');

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      state: 'This initial value is computed again on every render and thrown away. Pass a function: `useState(() => …)`.',
      ref: 'This initial value is computed again on every render and thrown away. Create it once with `useState(() => …)`, or start with null and fill the ref where it is first needed.',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const hook = nameOf(node.callee);
        const [initial] = node.arguments;
        if (!/^use(?:State|Ref)$/.test(hook ?? '') || !initial || isFunction(initial)) return;
        const costly = contains(initial, inner => (inner.type === 'CallExpression' && !isCheapCall(nameOf(inner.callee)))
          || (inner.type === 'NewExpression' && !(CHEAP.has(nameOf(inner.callee)) && !inner.arguments.length)), { own: true });
        if (costly) context.report({ node: initial, messageId: hook === 'useRef' ? 'ref' : 'state' });
      },
    };
  },
};
