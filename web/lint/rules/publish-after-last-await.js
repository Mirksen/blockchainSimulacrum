/**
 * An async function changes state that lives outside it only after its last await.
 * Everyone else runs while it waits: the server published half a window of Bitcoin
 * blocks whenever the block explorer was slow or failed on a later page. Build a
 * local copy, and put it in place in one go when every answer has arrived.
 *
 * A flag that the same function resets in `finally` (busy, pending) may change early.
 */
import { eachOwnNode, isInside, variableOf } from './helpers/functions.js';

const CHANGES = new Set(['set', 'add', 'delete', 'clear', 'push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse', 'fill', 'copyWithin']);
const LOOPS = new Set(['ForStatement', 'ForOfStatement', 'ForInStatement', 'WhileStatement', 'DoWhileStatement']);
const EXITS = new Set(['ReturnStatement', 'ThrowStatement']);

const rootOf = (node) => (node.type === 'MemberExpression' ? rootOf(node.object) : node.type === 'ChainExpression' ? rootOf(node.expression) : node);

/** The names an assignment changes: `a = …`, `a.b = …`, `[a, b] = …`, `{ a } = …`. */
function targetsOf(pattern) {
  if (!pattern) return [];
  if (pattern.type === 'ArrayPattern') return pattern.elements.flatMap(targetsOf);
  if (pattern.type === 'ObjectPattern') return pattern.properties.flatMap((property) => targetsOf(property.value ?? property.argument));
  if (pattern.type === 'AssignmentPattern') return targetsOf(pattern.left);
  if (pattern.type === 'RestElement') return targetsOf(pattern.argument);
  return [rootOf(pattern)];
}

function changedBy(node) {
  if (node.type === 'AssignmentExpression') return targetsOf(node.left);
  if (node.type === 'UpdateExpression') return [rootOf(node.argument)];
  if (node.type === 'UnaryExpression' && node.operator === 'delete') return [rootOf(node.argument)];
  if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && CHANGES.has(node.callee.property.name)) {
    return [rootOf(node.callee.object)];
  }
  return [];
}

/** Whether `later` can still run after `change`: further down, or in the next turn of a shared loop. */
function runsAfter(later, change, owner) {
  if (isInside(later, change)) return false;
  let shared = false;
  for (let inner = change, outer = change.parent; outer !== owner.parent; inner = outer, outer = outer.parent) {
    if (!shared && isInside(later, outer)) {
      shared = true;
      const isOtherSide = outer.type === 'IfStatement' && inner !== outer.test && !isInside(later, outer.test);
      if (later.range[0] >= change.range[1] && !isOtherSide) return true;
    }
    // The block ends the function, so nothing further out follows the change.
    if (outer.type === 'BlockStatement' && EXITS.has(outer.body.at(-1)?.type)) return false;
    const once = outer.right ?? outer.init;
    if (shared && LOOPS.has(outer.type) && !(once && isInside(later, once))) return true;
  }
  return false;
}

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      early: '`{{name}}` lives outside this async function and changes before its last await, so others see an unfinished state. Build a local copy and publish it after the last await.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      ':function[async=true]'(owner) {
        const waits = [];
        const changes = [];
        const reset = new Set();
        eachOwnNode(owner.body, sourceCode.visitorKeys, (node) => {
          if (node.type === 'AwaitExpression' || (node.type === 'ForOfStatement' && node.await)) waits.push(node);
          for (const root of changedBy(node)) {
            const variable = root.type === 'Identifier' ? variableOf(root, sourceCode) : null;
            const isOutside = root.type === 'ThisExpression' || (variable && !isInside(variable.defs[0].name, owner));
            if (isOutside) changes.push({ node, name: sourceCode.getText(root), variable });
          }
        });
        eachOwnNode(owner.body, sourceCode.visitorKeys, (node) => {
          if (node.type !== 'TryStatement' || !node.finalizer) return;
          for (const { node: change, variable } of changes) if (variable && isInside(change, node.finalizer)) reset.add(variable);
        });
        for (const { node, name, variable } of changes) {
          if (!reset.has(variable) && waits.some((wait) => runsAfter(wait, node, owner))) {
            context.report({ node, messageId: 'early', data: { name } });
          }
        }
      },
    };
  },
};
