/**
 * A lookup with a fallback expects keys it does not know, and a plain object also answers to
 * `constructor` and `toString`: such an address or a saved value then gets a function instead
 * of the fallback. Ask `Object.hasOwn` first, or use a Map or an object without a prototype.
 */
import { contains, functionAround, lookups } from '../ast.js';

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { plain: '`{{table}}` also answers to keys like `constructor`, so the fallback is skipped for them. Use `Object.hasOwn({{table}}, key) ? {{table}}[key] : …`, a Map, or start the object with `__proto__: null`.' },
  },
  create(context) {
    const { sourceCode } = context;
    const { variable } = lookups(context);
    const isTable = node => {
      const [definition] = variable(node)?.defs ?? [];
      const init = definition?.type === 'Variable' && definition.parent.kind === 'const' ? definition.node.init : null;
      return init?.type === 'ObjectExpression' && !functionAround(definition.node) && !init.properties.some(({ key }) => key && (key.name ?? key.value) === '__proto__');
    };
    return {
      'MemberExpression[computed=true][object.type="Identifier"][property.type!="Literal"]'(node) {
        if (!isTable(node.object)) return;
        // `TABLE[key]?.name`, `TABLE[key] ?? other`, `if (!TABLE[key])`: the key may be unknown.
        const { parent } = node;
        const fallback = (parent.type === 'LogicalExpression' && parent.left === node) || (parent.type === 'MemberExpression' && parent.optional)
          || (parent.type === 'CallExpression' && parent.optional) || (parent.type === 'UnaryExpression' && parent.operator === '!');
        if (!fallback) return;
        const table = node.object.name;
        const key = sourceCode.getText(node.property);
        for (let at = node; at.parent; at = at.parent) {
          if (/^(?:If|Conditional|Logical)/.test(at.parent.type) && contains(at.parent.test ?? at.parent.left, part => isAsked(part, table))) return;
        }
        context.report({ node, messageId: 'plain', data: { table, key } });
      },
    };
  },
};

const isAsked = (node, table) => node.type === 'CallExpression' && node.callee.property?.name === 'hasOwn' && node.arguments[0]?.name === table;
