/** `reduce` without a start value throws on an empty list, and most lists can be empty. */
export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { start: 'Give `{{name}}` a start value: without one it throws for an empty list.' },
  },
  create(context) {
    return {
      CallExpression({ callee, arguments: args }) {
        const name = callee.type === 'MemberExpression' && (callee.computed ? callee.property.value : callee.property.name);
        if (/^reduce(?:Right)?$/.test(name) && args.length === 1 && args[0].type !== 'SpreadElement') {
          context.report({ node: callee.property, messageId: 'start', data: { name } });
        }
      },
    };
  },
};
