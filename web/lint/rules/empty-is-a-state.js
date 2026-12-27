/**
 * The band with the leaderboard was missing for every visitor until somebody had
 * found a block: "still loading", "failed" and "nothing there yet" all returned
 * null. What a component has loaded can be empty, and that is worth saying.
 */
export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { empty: '`{{name}}` was loaded here and is empty: show that, for example "No blocks yet". Return null only while there is no answer.' },
  },
  create(context) {
    const { sourceCode } = context;
    const root = (node) => (node.type === 'MemberExpression' ? root(node.object) : node.type === 'ChainExpression' ? root(node.expression) : node);

    /** The state variables whose length a test compares with nothing. */
    function lengths(test) {
      if (test.type === 'MemberExpression' && test.property.name === 'length') return [root(test)];
      return (sourceCode.visitorKeys[test.type] ?? []).flatMap((key) => [test[key]].flat().filter(Boolean).flatMap(lengths));
    }
    function isOwnState(node) {
      if (node.type !== 'Identifier') return false;
      let scope = sourceCode.getScope(node);
      while (scope && !scope.set.has(node.name)) scope = scope.upper;
      const { init } = scope?.set.get(node.name)?.defs[0]?.node ?? {};
      return init?.type === 'CallExpression' && (init.callee.name ?? init.callee.property?.name) === 'useState';
    }
    return {
      IfStatement(node) {
        const body = node.consequent.type === 'BlockStatement' ? node.consequent.body[0] : node.consequent;
        if (body?.type !== 'ReturnStatement' || body.argument?.type !== 'Literal' || body.argument.value !== null) return;
        const state = lengths(node.test).find(isOwnState);
        if (state) context.report({ node: node.test, messageId: 'empty', data: { name: state.name } });
      },
    };
  },
};
