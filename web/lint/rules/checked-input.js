/**
 * A text field that hands every keystroke to the app hands over unfinished values too: a blank
 * coin name left every amount without a unit, and a miner was renamed letter by letter before
 * the server had accepted the name. The field keeps a draft; the app gets a checked value.
 */
import { contains, isFunction, leaves, lookups, nameOf, walk } from '../ast.js';

const NOT_TYPED = /^(?:range|checkbox|radio|color|file|date|time|button|submit|hidden)$/;

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { raw: '`{{callee}}` gets every keystroke, also an empty or unfinished value. Keep a draft with `useState`, and call it after a check, on blur or Enter (a draft kept further up is passed as `{ draft }`).' },
  },
  create(context) {
    const { functionOf, setsState, stateOf, variable } = lookups(context);
    const isTyped = node => node.type === 'MemberExpression' && /^(?:value|valueAsNumber)$/.test(node.property.name ?? '') && /^(?:target|currentTarget)$/.test(nameOf(node.object) ?? '');

    // The app's functions: a prop of this component, or a method such as `actions.rename`.
    const belongsToApp = callee => {
      if (callee.type === 'MemberExpression') return variable(root(callee))?.defs[0]?.type !== 'ImportBinding' && !isTyped(callee.object);
      if (stateOf(callee)) return false;
      return variable(callee)?.defs[0]?.type === 'Parameter';
    };
    return {
      'JSXAttribute[name.name=/^on(?:Change|Input)$/]'(attribute) {
        const element = attribute.parent;
        const type = element.attributes.find(item => item.name?.name === 'type')?.value?.value;
        if (!/^(?:input|textarea)$/.test(element.name.name ?? '') || NOT_TYPED.test(type ?? '')) return;
        const handler = functionOf(attribute.value?.expression);
        if (!handler) return;
        const names = new Set();
        walk(handler.body, node => { if (node.type === 'VariableDeclarator' && contains(node.init, isTyped) && node.id.name) names.add(node.id.name); });
        const carries = node => contains(node, inner => isTyped(inner) || (inner.type === 'Identifier' && names.has(inner.name)));
        walk(handler.body, node => {
          if (isFunction(node)) return false;
          if (node.type !== 'CallExpression' || setsState(node) || !belongsToApp(node.callee) || !node.arguments.some(argument => !isDraft(argument) && carries(argument))) return true;
          if (!checked(node, handler, carries, setsState)) context.report({ node, messageId: 'raw', data: { callee: context.sourceCode.getText(node.callee) } });
          return true;
        });
      },
    };
  },
};

// `setEdit({ draft })`: the draft lives further up, and says so.
const isDraft = node => node.type === 'ObjectExpression' && node.properties.some(property => property.key?.name === 'draft');

const root = node => { while (node.type === 'MemberExpression') node = node.object; return node; };

// An `if` on the typed value, around the call or before it with a way out; or one that keeps a draft otherwise.
function checked(node, handler, carries, setsState) {
  for (let at = node; at !== handler.body && at.parent; at = at.parent) {
    const { parent } = at;
    if (/^(?:If|Conditional)/.test(parent.type) && at !== parent.test && (carries(parent.test)
      || contains(at === parent.consequent ? parent.alternate : parent.consequent, part => setsState(part)))) return true;
    if (parent.type === 'LogicalExpression' && at === parent.right && carries(parent.left)) return true;
    if (parent.type === 'BlockStatement' && parent.body.slice(0, parent.body.indexOf(at)).some(statement => statement.type === 'IfStatement' && leaves(statement.consequent) && carries(statement.test))) return true;
  }
  return false;
}
