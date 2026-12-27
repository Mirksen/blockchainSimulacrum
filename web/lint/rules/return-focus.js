/**
 * Safari ignores `focus()` after a dialog has closed while a stylesheet still loads, and the
 * keyboard was left on the page itself. The element that opened a dialog gets the focus back
 * through `returnFocus`, which looks whether it worked and tries again.
 */
import { contains, lookups, nameOf } from '../ast.js';

const isRef = node => node?.type === 'MemberExpression' && !node.computed && node.property.name === 'current' && node.object.type === 'Identifier';

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { once: 'Safari can ignore this one attempt while styles load. Give the opener of a dialog to `returnFocus` from components/workbench/returnFocus.js.' },
  },
  create(context) {
    const { valueOf, variable } = lookups(context);
    // A ref that is filled from another ref or the focused element remembers who opened the dialog.
    const isOpener = node => {
      const target = valueOf(node);
      if (!isRef(target)) return false;
      return Boolean(variable(target.object)?.references.some(({ identifier }) => {
        const member = identifier.parent;
        const assignment = member.parent;
        return isRef(member) && assignment.type === 'AssignmentExpression' && assignment.left === member
          && (isRef(assignment.right) || nameOf(assignment.right) === 'activeElement');
      }));
    };
    const calls = [];
    return {
      'CallExpression[callee.property.name="focus"]'(node) { if (isOpener(node.callee.object)) calls.push(node); },
      'Program:exit'(program) {
        if (!calls.length || !contains(program, node => node.type === 'CallExpression' && nameOf(node.callee) === 'showModal')) return;
        for (const node of calls) context.report({ node, messageId: 'once' });
      },
    };
  },
};
