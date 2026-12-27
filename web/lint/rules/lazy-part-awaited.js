/**
 * A part that the app loads on demand is not there right after the click that asks for it.
 * Tests that looked at once failed when the miner panel and the block card became such parts,
 * one of them only now and then. The rule reads from the sources which texts come with them.
 */
import { resolve } from 'node:path';
import { comesLater } from '../lazyParts.js';
import { contains, functionAround, nameOf, walk } from '../ast.js';

const QUERY = /^get(?:All)?By[A-Z]/;
// One round only: a part that loads another part needs a second one on a slow machine.
const ONE_ROUND = /^dynamicImportSettled$/;
const PARTS = /^(?:arrived|find(?:All)?By[A-Z]\w*|waitFor)$/;
const ACTION = /^(?:fireEvent|userEvent|render|rerender|click)$/;

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { early: '"{{text}}" comes with a part that is loaded on demand, so it may not be there yet. Use `await screen.findBy…`, or with fake timers `await arrived(() => screen.queryBy…)` (src/__tests__/arrived.js).' },
  },
  create(context) {
    const imports = [];
    return {
      ImportDeclaration(node) { if (node.source.value.startsWith('.')) imports.push(node.source.value); },
      CallExpression(node) {
        if (!QUERY.test(nameOf(node.callee) ?? '')) return;
        const text = textOf(node);
        const fn = functionAround(node);
        if (!text || !fn || !acts(fn, node)) return;
        if (comesLater(resolve(context.cwd, context.filename), imports, text)) context.report({ node, messageId: 'early', data: { text } });
      },
    };
  },
};

// The name or text that is looked for, with `{}` for each value filled in.
function textOf(query) {
  const [first, options] = query.arguments;
  const name = options?.type === 'ObjectExpression' ? options.properties.find(property => property.key?.name === 'name')?.value : null;
  const node = /Role$/.test(nameOf(query.callee)) ? name : first;
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  return node?.type === 'TemplateLiteral' ? node.quasis.map(({ value }) => value.cooked).join('{}') : null;
}

// Whether the function did something to the page before the query, and neither waited since nor
// waited for such parts at all: a part that has arrived stays.
function acts(fn, query) {
  let acted = false;
  let arrived = false;
  walk(fn.body, node => {
    if (node.range[1] > query.range[0]) return node.range[0] < query.range[0];
    if (node.type === 'AwaitExpression') {
      const has = names => contains(node, part => part.type === 'CallExpression' && names.test(nameOf(part.callee) ?? ''));
      arrived = arrived || has(PARTS) || contains(node, part => part.type === 'ImportExpression');
      if (!has(ONE_ROUND)) acted = false;
      return false;
    }
    const { callee } = node;
    if (node.type === 'CallExpression' && ACTION.test((callee.type === 'MemberExpression' ? nameOf(callee.object) : nameOf(callee)) ?? '')) acted = true;
    return true;
  });
  return acted && !arrived;
}
