/**
 * What a child process prints is made for a terminal. In CI it carries colour
 * codes, so searching it for `http://127.0.0.1:4180` finds nothing and a server
 * that runs is reported as not started; it works on the desk of the author.
 *
 * The rule follows the text from `child.stdout.on('data', …)` to the place that
 * searches or compares it, and asks for `stripVTControlCharacters` in between.
 */
const SEARCHES = new Set(['endsWith', 'exec', 'includes', 'indexOf', 'match', 'matchAll', 'search', 'split', 'startsWith', 'test']);
const nameOf = (callee) => (callee.type === 'MemberExpression' && !callee.computed ? callee.property.name : callee.name);

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      strip: 'Process output has colour codes in CI. Search `stripVTControlCharacters(output)` (from `node:util`), or ask the server itself with a request.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    const keys = sourceCode.visitorKeys;
    const children = (node) => (keys[node.type] ?? []).flatMap((key) => node[key] ?? []).filter(Boolean);
    const variableOf = (id) => {
      for (let scope = sourceCode.getScope(id); scope; scope = scope.upper) if (scope.set.has(id.name)) return scope.set.get(id.name);
      return null;
    };
    /** `child.stdout.on('data', chunk => …)`: the chunk is what the process printed. */
    const isChunk = (definition) => {
      const call = definition.type === 'Parameter' && definition.node.parent;
      return Boolean(call) && call.type === 'CallExpression' && call.callee.type === 'MemberExpression' && call.arguments[0]?.value === 'data' &&
        /^std(out|err)$/.test(nameOf(call.callee.object) ?? '');
    };
    const isPrinted = (node, seen = new Set()) => {
      if (node.type === 'CallExpression' && nameOf(node.callee) === 'stripVTControlCharacters') return false;
      if (node.type !== 'Identifier') return children(node).some((child) => isPrinted(child, seen));
      const variable = variableOf(node);
      if (!variable || seen.has(variable)) return false;
      seen.add(variable);
      return variable.defs.some(isChunk) || variable.references.some(({ writeExpr }) => writeExpr && isPrinted(writeExpr, seen));
    };
    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== 'MemberExpression' || !SEARCHES.has(nameOf(callee))) return;
        if (isPrinted(callee.object) || node.arguments.some((argument) => isPrinted(argument))) context.report({ node, messageId: 'strip' });
      },
      BinaryExpression(node) {
        if (/^[!=]==?$/.test(node.operator) && (isPrinted(node.left) || isPrinted(node.right))) context.report({ node, messageId: 'strip' });
      },
    };
  },
};
