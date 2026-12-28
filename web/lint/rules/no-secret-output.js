/**
 * Keys, recovery phrases and tokens never go to the console, a log or a usage report:
 * whoever keeps that output keeps the wallet.
 */
const SECRET = /(?:private_?key|secret(?:_?key)?|mnemonic|(?:seed|recovery)_?phrase|pass(?:word|phrase)|(?:^|[a-z]_?)token|key_?pair|^seed)$/i;
const OUTPUT = /^(?:console|logger|log|posthog|analytics|process\.std(?:out|err))\./;
const OUTPUT_CALL = /^(?:log|print|track|capture|report)$/;
/** What tells nothing about the value. */
const ABOUT = new Set(['length', 'size']);

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { secret: '`{{name}}` must not be written to a log or a report.' },
  },
  create(context) {
    const { sourceCode } = context;
    /** The secret in an expression, if its value is part of the result. */
    function secretIn(node) {
      if (!node) return null;
      switch (node.type) {
        case 'Identifier': return SECRET.test(node.name) ? node : null;
        case 'MemberExpression': {
          const name = node.computed ? node.property.value : node.property.name;
          if (typeof name === 'string' && SECRET.test(name)) return node;
          return ABOUT.has(name) ? null : secretIn(node.object);
        }
        case 'ChainExpression': return secretIn(node.expression);
        case 'TemplateLiteral': return first(node.expressions);
        case 'BinaryExpression': return /[=<>]/.test(node.operator) ? null : first([node.left, node.right]);
        case 'LogicalExpression': return first([node.left, node.right]);
        case 'ConditionalExpression': return first([node.consequent, node.alternate]);
        case 'CallExpression': return node.callee.name === 'Boolean' ? null : first([node.callee.type === 'MemberExpression' ? node.callee.object : null, ...node.arguments]);
        case 'ObjectExpression': return first(node.properties.map((property) => property.value ?? property.argument));
        case 'ArrayExpression': return first(node.elements);
        case 'SpreadElement': return secretIn(node.argument);
        default: return null;
      }
    }
    const first = (nodes) => { for (const node of nodes) { const found = secretIn(node); if (found) return found; } return null; };
    return {
      CallExpression(node) {
        const name = sourceCode.getText(node.callee);
        const secret = (OUTPUT.test(name) || OUTPUT_CALL.test(name)) && first(node.arguments);
        if (secret) context.report({ node: secret, messageId: 'secret', data: { name: sourceCode.getText(secret) } });
      },
    };
  },
};
