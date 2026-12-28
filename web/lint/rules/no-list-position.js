/**
 * `MISSIONS[3]` or `MISSIONS.slice(0, 4)` names an entry by its place, and the tests turned red
 * when a mission was added in front of it. A test finds an entry by its id. The first entry is
 * fine: whichever comes first is still the first.
 */
import { lookups, nameOf } from '../ast.js';

// Any place but the first, counted from either end; `slice(1)` is all but the first.
const isPlace = node => (node?.type === 'Literal' && typeof node.value === 'number' && node.value > 0)
  || (node?.type === 'UnaryExpression' && node.operator === '-' && node.argument.value > 1);

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { place: 'A new entry in `{{list}}` moves this place. Find the entry by its id: `{{list}}.find(({ id }) => id === …)` or `{{list}}.findIndex(…)`.' },
  },
  create(context) {
    const { variable } = lookups(context);
    // A list of the app: imported from it, or picked from such a list.
    function isAppList(node, depth = 2) {
      const [definition] = node?.type === 'Identifier' ? variable(node)?.defs ?? [] : [];
      if (definition?.type === 'ImportBinding') return /^[A-Z][A-Z_]+$/.test(node.name) && definition.parent.source.value.startsWith('.');
      if (!depth || definition?.type !== 'Variable') return false;
      let source = definition.node.init;
      while (source?.type === 'CallExpression' || source?.type === 'MemberExpression') source = source.callee ?? source.object;
      return isAppList(source, depth - 1);
    }
    const report = (node, list) => context.report({ node, messageId: 'place', data: { list: list.name } });
    return {
      'MemberExpression[computed=true]'(node) { if (isPlace(node.property) && isAppList(node.object)) report(node, node.object); },
      'CallExpression[callee.type="MemberExpression"]'(node) {
        if (/^(?:at|slice)$/.test(nameOf(node.callee) ?? '') && !(node.arguments.length === 1 && node.arguments[0].value === 1) && node.arguments.some(isPlace) && isAppList(node.callee.object)) report(node, node.callee.object);
      },
    };
  },
};
