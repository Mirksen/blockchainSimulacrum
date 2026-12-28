/**
 * `pointerenter` also fires when the layout moves content under a resting pointer: a tooltip
 * closed with Escape opened again. What Escape closed opens on a real move or on focus.
 */
import { componentAround, contains, functionAround, lookups, walk } from '../ast.js';

const ENTER = /^on(?:Pointer|Mouse)(?:Enter|Over)$/;

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { enter: 'The layout can move this under a resting pointer, and then `{{event}}` undoes the Escape that set `{{state}}`. Only note the entry here (`setX(now => now && 2)`) and reopen on `onPointerMove` or focus.' },
  },
  create(context) {
    const { functionOf, setsState, stateOf } = lookups(context);
    // A constant opens it whatever the state is; an updater function can look first.
    const constantSetters = handler => {
      const found = [];
      walk(handler?.body, node => { if (setsState(node) && (node.arguments[0]?.type === 'Literal' || node.arguments[0]?.type === 'UnaryExpression')) found.push(node); });
      return found;
    };
    function check(name, value, at) {
      if (!ENTER.test(name ?? '')) return;
      const scope = componentAround(at) ?? functionAround(at);
      if (!scope) return;
      for (const call of constantSetters(functionOf(value))) {
        const { setter, value: state } = stateOf(call.callee);
        const escapes = contains(scope.body, node => node.type === 'IfStatement' && contains(node.test, part => part.value === 'Escape')
          && contains(node.consequent, inner => setsState(inner, setter)));
        if (escapes) context.report({ node: call, messageId: 'enter', data: { event: name, state } });
      }
    }
    return {
      JSXAttribute: node => check(node.name.name, node.value?.expression, node),
      Property: node => check(node.key.name, node.value, node),
    };
  },
};
