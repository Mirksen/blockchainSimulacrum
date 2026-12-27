/** What several of our rules need to know about a piece of React code. */

const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
export const isFunction = node => FUNCTIONS.has(node?.type);

/** The node itself, without `?.` chains, parentheses casts and `await`. */
export function bare(node) {
  while (node && (node.type === 'ChainExpression' || node.type === 'AwaitExpression')) node = node.expression ?? node.argument;
  return node;
}

/** The last part of a callee: `useState` for `React.useState`, `then` for `a.b.then`. */
export function nameOf(node) {
  const target = bare(node);
  if (target?.type === 'Identifier') return target.name;
  if (target?.type === 'MemberExpression' && !target.computed) return target.property.name;
  return null;
}

/** Calls `visit` for `node` and everything in it; `visit` returns false to skip what is inside. */
export function walk(node, visit) {
  if (!node || visit(node) === false) return;
  for (const [key, value] of Object.entries(node)) {
    if (key === 'parent' || key === 'range' || key === 'loc') continue;
    for (const child of Array.isArray(value) ? value : [value]) {
      if (typeof child?.type === 'string') walk(child, visit);
    }
  }
}

/** Whether something in `node` satisfies `test`; `own` leaves out the functions inside it. */
export function contains(node, test, { own = false } = {}) {
  let found = false;
  walk(node, inner => {
    if (found || (own && inner !== node && isFunction(inner))) return false;
    if (test(inner)) found = true;
    return !found;
  });
  return found;
}

/** The closest function around `node`, or null at the top of the file. */
export function functionAround(node) {
  let at = node.parent;
  while (at && !isFunction(at)) at = at.parent;
  return at ?? null;
}

/** The name a function is known by: its own, or that of the variable, property or JSX attribute that holds it. */
export function functionName(fn) {
  if (fn.id) return fn.id.name;
  let holder = fn.parent;
  // `useCallback(fn, [])`, `memo(fn)` and `() => { … }` as an attribute value.
  while (holder && (holder.type === 'CallExpression' || holder.type === 'JSXExpressionContainer')) holder = holder.parent;
  if (holder?.type === 'VariableDeclarator') return holder.id.name ?? null;
  if (holder?.type === 'Property' || holder?.type === 'MethodDefinition') return holder.key.name ?? null;
  if (holder?.type === 'JSXAttribute') return holder.name.name;
  return null;
}

/** The component or hook `node` belongs to, or null: the outermost function named like one. */
export function componentAround(node) {
  let component = null;
  for (let fn = isFunction(node) ? node : functionAround(node); fn; fn = functionAround(fn)) {
    if (/^(?:use)?[A-Z]/.test(functionName(fn) ?? '')) component = fn;
  }
  return component;
}

/** Lookups that follow names to what they stand for. */
export function lookups(context) {
  const { sourceCode } = context;

  function variable(identifier) {
    if (identifier?.type !== 'Identifier') return null;
    for (let scope = sourceCode.getScope(identifier); scope; scope = scope.upper) {
      const found = scope.set.get(identifier.name);
      if (found) return found;
    }
    return null;
  }

  /** The expression a `const` stands for, else the node itself. */
  function valueOf(node, depth = 3) {
    const target = bare(node);
    const [definition] = variable(target)?.defs ?? [];
    if (!depth || definition?.type !== 'Variable' || definition.parent.kind !== 'const'
      || definition.node.id.type !== 'Identifier' || !definition.node.init) return target;
    return valueOf(definition.node.init, depth - 1);
  }

  /** The function a callback, a name or `useCallback(…)` stands for, or null. */
  function functionOf(node) {
    const target = valueOf(node);
    if (isFunction(target)) return target;
    if (target?.type === 'CallExpression' && /^use(?:Callback|EffectEvent)$/.test(nameOf(target.callee) ?? '')) return functionOf(target.arguments[0]);
    const [definition] = variable(target)?.defs ?? [];
    return definition?.type === 'FunctionName' ? definition.node : null;
  }

  /** `{ value, setter }` of the `useState` pair a name belongs to, and which of both it is. */
  function stateOf(identifier) {
    const found = variable(identifier);
    const [definition] = found?.defs ?? [];
    const pair = definition?.type === 'Variable' && definition.node.id.type === 'ArrayPattern' ? definition.node : null;
    if (!pair || pair.init?.type !== 'CallExpression' || !/^use(?:State|Reducer)$/.test(nameOf(pair.init.callee) ?? '')) return null;
    const [value, setter] = pair.id.elements.map(element => element?.name);
    // `const [store] = useState(create)` keeps one object for good; nothing there gets old.
    if (!setter) return null;
    return { pair, value, setter, kind: found.name === setter ? 'setter' : 'value', init: pair.init.arguments[0] ?? null };
  }

  /** Whether `node` is the call of a `useState` setter; `setter` limits it to one. */
  function setsState(node, setter = null) {
    if (node?.type !== 'CallExpression' || node.callee.type !== 'Identifier') return false;
    const state = stateOf(node.callee);
    return state?.kind === 'setter' && (!setter || state.setter === setter);
  }

  return { variable, valueOf, functionOf, stateOf, setsState };
}

/** Whether a function can go on after an `await`. */
export const isAsync = fn => Boolean(fn?.async);

/** Finds out whether code that runs late makes sure that its request is still the current one. */
export function currentRequest(context) {
  const { functionOf, variable } = lookups(context);

  // A condition does when it reads a ref, an abort signal or a variable that somebody else
  // can change (`let gone = false` in an effect), itself or in a function it calls.
  const checks = (test, depth = 2) => contains(test, node => {
    if (node.type === 'MemberExpression') return !node.computed && /^(?:current|aborted)$/.test(node.property.name);
    if (node.type === 'Identifier') {
      const found = variable(node);
      const [definition] = found?.defs ?? [];
      return definition?.type === 'Variable' && definition.parent.kind === 'let' && found.references.some(({ identifier, init }) => !init
        && identifier.parent.type === 'AssignmentExpression' && identifier.parent.left === identifier && functionAround(identifier) !== functionAround(node));
    }
    const callee = depth && node.type === 'CallExpression' ? functionOf(node.callee) : null;
    return Boolean(callee) && checks(callee.body, depth - 1);
  });

  /** An `if` around `node`, or one between the last `await` and it that leaves `fn`, with such a condition. */
  function guarded(node, fn, last = null) {
    const since = last?.range[1] ?? 0;
    const stops = statement => statement.type === 'IfStatement' && statement.range[1] > since && statement.range[1] <= node.range[0]
      && leaves(statement.consequent) && checks(statement.test);
    for (let at = node; at !== fn.body && at.parent; at = at.parent) {
      const { parent } = at;
      if (/^(?:If|Conditional)/.test(parent.type) && at !== parent.test && parent.test.range[1] >= since && checks(parent.test)) return true;
      if (parent.type === 'LogicalExpression' && at === parent.right && checks(parent.left)) return true;
      if (parent.type === 'BlockStatement' && parent.body.some(stops)) return true;
    }
    for (let at = last; at && at !== fn.body; at = at.parent) if (at.parent.type === 'BlockStatement' && at.parent.body.some(stops)) return true;
    return false;
  }
  return { guarded };
}

/** The first `await` of `fn` itself before `node`, on a way that also leads to `node`. */
export function awaitBefore(fn, node) {
  let last = null;
  walk(fn.body, inner => {
    if (isFunction(inner)) return false;
    if (inner.type === 'AwaitExpression' && inner.range[1] <= node.range[0] && !otherBranch(inner, node)) last = inner;
    return true;
  });
  return last;
}

// `await` in one branch of an `if` says nothing about the other one, nor about what follows a
// branch that always leaves.
function otherBranch(first, node) {
  for (let at = first; at.parent; at = at.parent) {
    const { parent } = at;
    if (parent.type === 'IfStatement' || parent.type === 'ConditionalExpression') {
      if (at === parent.test) continue;
      const within = parent.range[0] <= node.range[0] && node.range[1] <= parent.range[1];
      const same = at.range[0] <= node.range[0] && node.range[1] <= at.range[1];
      if (within ? !same : leaves(at)) return true;
    }
  }
  return false;
}

/** Whether a statement always ends its function or the turn of its loop. */
export function leaves(statement) {
  if (!statement) return false;
  if (/^(?:Return|Throw|Continue|Break)Statement$/.test(statement.type)) return true;
  if (statement.type === 'BlockStatement') return leaves(statement.body.at(-1));
  return statement.type === 'IfStatement' && leaves(statement.consequent) && leaves(statement.alternate);
}

/** Whether `node` lies in a function or JSX attribute with one of these names. */
export function insideNamed(node, names) {
  for (let at = node; at; at = at.parent) {
    if (names.includes(isFunction(at) ? functionName(at) : at.type === 'JSXAttribute' ? at.name.name : null)) return true;
  }
  return false;
}
