/**
 * A function that is asked whether something holds (isValid, hasRoom, areBlocksValid)
 * answers true or false. If it throws for bad data, the check that calls it crashes
 * on exactly the data it was written to find.
 */
const PREDICATE = /^(?:is|are|has|can)(?=[A-Z_]|$)/;
const FUNCTION = /Function/;

/** The name under which a function is called: declared, assigned, or a method. */
function nameOf(node) {
  if (node.id) return node.id.name;
  const { parent } = node;
  const target = { VariableDeclarator: parent.id, AssignmentExpression: parent.left, PropertyDefinition: parent.key, MethodDefinition: parent.key, Property: parent.key }[parent.type];
  const name = target?.type === 'MemberExpression' ? target.property : target;
  return name?.name ?? name?.value ?? '';
}

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { answer: '`{{name}}` is a question; return false for bad data instead of throwing.' },
  },
  create(context) {
    return {
      ThrowStatement(node) {
        let child = node;
        for (let outer = node.parent; outer; child = outer, outer = outer.parent) {
          if (outer.type === 'TryStatement' && outer.block === child && outer.handler) return;
          if (FUNCTION.test(outer.type)) {
            const name = String(nameOf(outer));
            if (PREDICATE.test(name)) context.report({ node, messageId: 'answer', data: { name } });
            return;
          }
        }
      },
    };
  },
};
