/**
 * A changed `key` throws a component away and starts it anew. A key that follows from mission
 * progress does that at the moment a learner succeeds: the lab with the chain they had just
 * repaired was gone. A key names what the visitor chose or what the item is.
 */
import { contains, lookups, nameOf } from '../ast.js';

const PROGRESS = /(?:^|\/)(?:missions|useMissionProgress)(?:\.js)?$/;

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { progress: 'This key changes when a mission is completed, and the component loses everything the learner did in it. Use what the visitor chose as the key, and pass the lesson as a prop.' },
  },
  create(context) {
    const { variable } = lookups(context);
    // Whether a value comes out of the mission rules, over any number of variables.
    function fromProgress(node, seen = new Set()) {
      return contains(node, part => {
        if (part.type !== 'Identifier' || (part.parent.type === 'MemberExpression' && part.parent.property === part && !part.parent.computed)) return false;
        const found = variable(part);
        const [definition] = found?.defs ?? [];
        if (!definition || seen.has(found)) return false;
        seen.add(found);
        if (definition.type === 'ImportBinding') return PROGRESS.test(definition.parent.source.value) && isCalled(part);
        return definition.type === 'Variable' && Boolean(definition.node.init) && fromProgress(definition.node.init, seen);
      }, { own: true });
    }
    return {
      'JSXAttribute[name.name="key"] > JSXExpressionContainer'(node) {
        if (/^[A-Z]/.test(nameOf(node.parent.parent.name) ?? node.parent.parent.name.name ?? '') && fromProgress(node.expression)) context.report({ node, messageId: 'progress' });
      },
    };
  },
};

// `activeMission(progress)` and `missions.activeMission(progress)`; the list of missions itself never changes.
function isCalled(node) {
  const callee = node.parent.type === 'MemberExpression' ? node.parent : node;
  return callee.parent.type === 'CallExpression' && callee.parent.callee === callee;
}
