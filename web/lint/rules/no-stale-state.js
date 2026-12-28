/**
 * An async function keeps the state of the render it was made in. Read after an `await`, that
 * state is old: a sound setting changed during a search had no effect. Read as a lock, it is
 * old too: two starts before the next render both ran. Such a value lives in a ref.
 */
import { awaitBefore, componentAround, contains, currentRequest, functionAround, isAsync, isFunction, leaves, lookups, nameOf } from '../ast.js';

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      lock: '`{{name}}` is the state of an earlier render, so two calls before the next render both pass this check. Lock with a ref (or a controller) that is set before the first `await`.',
      read: '`{{name}}` is read after an `await`, but still has the value of the render that started this function. Read it from a ref or a store.',
      call: '`{{callee}}` reads the state `{{name}}` of the render that started this function, and this call runs after an `await`. Read it from a ref or a store in there.',
    },
  },
  create(context) {
    const { functionOf, stateOf, setsState } = lookups(context);
    const isValue = node => node.type === 'Identifier' && !/^(?:Property|MemberExpression)$/.test(propertyRole(node)) && stateOf(node)?.kind === 'value';
    const { guarded } = currentRequest(context);
    // While its request is the current one, nothing the request belongs to has changed.
    const afterAwait = node => {
      for (let fn = functionAround(node), inner = node; fn; inner = fn, fn = functionAround(fn)) {
        const last = isAsync(fn) ? awaitBefore(fn, inner) : null;
        if (last) return !guarded(inner, fn, last);
      }
      return false;
    };
    return {
      IfStatement(node) {
        const fn = functionAround(node);
        if (!isAsync(fn) || !leaves(node.consequent) || awaitBefore(fn, node)) return;
        const lock = find(node.test, inner => isValue(inner) && contains(fn.body, call => setsState(call, stateOf(inner).setter)));
        if (lock) context.report({ node: lock, messageId: 'lock', data: { name: lock.name } });
      },
      Identifier(node) {
        if (isValue(node) && afterAwait(node)) context.report({ node, messageId: 'read', data: { name: node.name } });
      },
      CallExpression(node) {
        if (node.callee.type !== 'Identifier' || !afterAwait(node)) return;
        const callee = functionOf(node.callee);
        // Only a function of the same component closes over the state of one render.
        if (!callee || !componentAround(callee) || componentAround(callee) !== componentAround(node) || callee === componentAround(node)) return;
        const read = find(callee.body, inner => isValue(inner));
        if (read) context.report({ node, messageId: 'call', data: { name: read.name, callee: nameOf(node.callee) } });
      },
    };
  },
};

// `object.name` and `{ name: … }` only look like a use of the variable `name`.
function propertyRole(node) {
  const { parent } = node;
  if (parent.type === 'MemberExpression' && parent.property === node && !parent.computed) return parent.type;
  if (parent.type === 'Property' && parent.key === node && !parent.shorthand) return parent.type;
  return '';
}

function find(root, test) {
  let found = null;
  contains(root, node => (test(node) ? (found = node, true) : false));
  return found && !isFunction(found) ? found : null;
}
