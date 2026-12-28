/**
 * Who or what is looked up comes from a parameter or the configuration. A name or key
 * written into the lookup gives every caller the same answer.
 */
const IDENTITY = /^(?:name|id|publicKey|privateKey|address|owner|sender|recipient)$/;
const isText = (node) => (node.type === 'Literal' && typeof node.value === 'string' && node.value !== '') || (node.type === 'TemplateLiteral' && node.expressions.length === 0);

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { literal: '`{{property}}` is compared with a fixed text; every call would find the same one. Compare it with a parameter or a setting.' },
  },
  create(context) {
    return {
      BinaryExpression({ operator, left, right }) {
        if (!/^[!=]==?$/.test(operator)) return;
        for (const [one, other] of [[left, right], [right, left]]) {
          const property = one.type === 'ChainExpression' ? one.expression.property : one.property;
          if (property && IDENTITY.test(property.name ?? property.value) && isText(other)) {
            context.report({ node: other, messageId: 'literal', data: { property: property.name ?? property.value } });
          }
        }
      },
    };
  },
};
