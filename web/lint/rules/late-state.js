/**
 * An answer can arrive after the question has changed or the component is gone: a slow
 * clipboard answer for the old hash marked the new one as copied. So state set after an
 * `await` (or in `.then`) needs a check that its request is still the current one.
 */
import { awaitBefore, contains, currentRequest, functionAround, isAsync, lookups, nameOf } from '../ast.js';

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { late: '`{{setter}}` runs after an `await` without a check that this request is still the current one. Compare a request object in a ref, or look at the `aborted` signal of a controller that the cleanup aborts, right before it.' },
  },
  create(context) {
    const { setsState } = lookups(context);
    const { guarded } = currentRequest(context);
    return {
      CallExpression(node) {
        if (!setsState(node)) return;
        for (let fn = functionAround(node), inner = node; fn; inner = fn, fn = functionAround(fn)) {
          const { parent } = fn;
          const settled = parent.type === 'CallExpression' && parent.arguments.includes(fn) && /^(?:then|catch|finally)$/.test(nameOf(parent.callee) ?? '');
          // `setX(await answer())` waits inside the call itself.
          const last = isAsync(fn) ? awaitBefore(fn, inner) ?? (inner === node && contains(node, part => part.type === 'AwaitExpression', { own: true }) ? node : null) : null;
          if (!settled && !last) { if (guarded(inner, fn)) return; continue; }
          if (!guarded(inner, fn, last)) context.report({ node, messageId: 'late', data: { setter: nameOf(node.callee) } });
          return;
        }
      },
    };
  },
};
