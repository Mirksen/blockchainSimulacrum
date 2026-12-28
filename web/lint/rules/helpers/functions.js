/** What several rules ask about functions and variables of one file. */

const isFunction = (node) => /Function/.test(node?.type ?? '');

/** The child nodes of `node`, in source order. */
export function childrenOf(node, visitorKeys) {
  return (visitorKeys[node.type] ?? []).flatMap((key) => node[key] ?? []).filter(Boolean);
}

/** Calls `visit` for every node below `node` that runs together with it: nested functions are left out. */
export function eachOwnNode(node, visitorKeys, visit) {
  for (const child of childrenOf(node, visitorKeys)) {
    if (isFunction(child)) continue;
    visit(child);
    eachOwnNode(child, visitorKeys, visit);
  }
}

/** The variable an identifier means, or null for a global. */
export function variableOf(identifier, sourceCode) {
  for (let scope = sourceCode.getScope(identifier); scope; scope = scope.upper) {
    const variable = scope.set.get(identifier.name);
    if (variable) return variable.defs.length > 0 ? variable : null;
  }
  return null;
}

/** The function an expression means: written in place, or declared in this file. */
export function functionOf(node, sourceCode) {
  if (isFunction(node)) return node;
  if (node?.type !== 'Identifier') return null;
  const definition = variableOf(node, sourceCode)?.defs[0]?.node;
  if (isFunction(definition)) return definition;
  return definition?.type === 'VariableDeclarator' && isFunction(definition.init) ? definition.init : null;
}

/** The closest function around `node`, or the program. */
export function ownerOf(node) {
  let owner = node.parent;
  while (owner && !isFunction(owner) && owner.type !== 'Program') owner = owner.parent;
  return owner;
}

export const isInside = (node, outer) => node.range[0] >= outer.range[0] && node.range[1] <= outer.range[1];
