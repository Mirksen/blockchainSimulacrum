/** Which variables is a value made of? Two rules about numbers in texts ask this. */

export const isConstant = (name) => /^[A-Z][A-Z0-9_]*$/.test(name);

/**
 * The names of the variables and properties behind an expression, also through
 * `const n = count.toLocaleString(locale())`. Functions and their options do not count.
 */
export function sourcesOf(node, sourceCode, found = new Set()) {
  if (node.type === 'Identifier') {
    const { name } = node;
    if (found.has(name) || /^(?:Math|Number|String|undefined)$/.test(name)) return found;
    found.add(name);
    if (isConstant(name)) return found;
    let scope = sourceCode.getScope(node);
    while (scope && !scope.set.has(name)) scope = scope.upper;
    const definition = scope?.set.get(name)?.defs[0]?.node;
    if (definition?.type === 'VariableDeclarator' && definition.id.type === 'Identifier' && definition.init) sourcesOf(definition.init, sourceCode, found);
    return found;
  }
  if (node.type === 'CallExpression') {
    // `count.toLocaleString(locale())` is made of `count`, and `Math.round(rate)` of `rate`.
    const method = node.callee.type === 'MemberExpression' ? node.callee.object : null;
    const parts = method && method.name !== 'Math' ? [method] : node.arguments;
    for (const part of parts) sourcesOf(part, sourceCode, found);
    return found;
  }
  for (const key of sourceCode.visitorKeys[node.type] ?? []) {
    for (const child of [node[key]].flat()) {
      if (child && key === 'property' && !node.computed) found.add(child.name);
      else if (child) sourcesOf(child, sourceCode, found);
    }
  }
  return found;
}
