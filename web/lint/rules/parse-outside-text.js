/**
 * Values from the command line, the environment, a form, the address or the browser
 * storage are text, and every text but the empty one is true: Boolean("false") is true.
 * Compare the text with the values you accept.
 */
const OUTSIDE = /^(?:process\.(?:argv|env)\b|(?:window\.|globalThis\.)?(?:local|session)Storage\b|import\.meta\.env\b)/;
const READER = /(?:params|query|form|formdata|storage|headers)$/i;

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { parse: '`{{text}}` is text from outside, and "false" and "0" are true. Compare it with the values you accept.' },
  },
  create(context) {
    const { sourceCode } = context;
    /** The value itself, not something computed from it: `argv.length` and `argv.includes(…)` are fine. */
    function isOutsideText(node, seen = new Set()) {
      if (!node || seen.has(node)) return false;
      seen.add(node);
      if (node.type === 'ChainExpression') return isOutsideText(node.expression, seen);
      if (node.type === 'LogicalExpression') return isOutsideText(node.left, seen) || isOutsideText(node.right, seen);
      if (node.type === 'CallExpression') {
        const { callee } = node;
        if (callee.type !== 'MemberExpression' || !/^(?:get|getItem)$/.test(callee.property.name)) return false;
        const from = callee.object;
        const name = from.type === 'MemberExpression' ? from.property.name : from.type === 'NewExpression' ? from.callee.name : from.name;
        return OUTSIDE.test(sourceCode.getText(from)) || READER.test(name ?? '');
      }
      if (node.type === 'MemberExpression') {
        if (!OUTSIDE.test(sourceCode.getText(node))) return false;
        return node.computed || /^(?:process|import\.meta)\.env$/.test(sourceCode.getText(node.object)) || /Storage$/.test(sourceCode.getText(node.object));
      }
      if (node.type !== 'Identifier') return false;
      let scope = sourceCode.getScope(node);
      while (scope && !scope.set.has(node.name)) scope = scope.upper;
      const [definition, ...more] = scope?.set.get(node.name).defs ?? [];
      return !more.length && definition?.type === 'Variable' && definition.node.id.type === 'Identifier' && isOutsideText(definition.node.init, seen);
    }
    const check = (node, value) => {
      if (isOutsideText(value)) context.report({ node, messageId: 'parse', data: { text: sourceCode.getText(value) } });
    };
    return {
      'CallExpression[callee.name="Boolean"]': (node) => check(node, node.arguments[0]),
      'UnaryExpression[operator="!"] > UnaryExpression[operator="!"]': (node) => check(node.parent, node.argument),
    };
  },
};
