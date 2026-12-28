/**
 * Work that repeats on an interval has one owner that starts it once, never lets two
 * runs overlap and really ends it. The Bitcoin tracker broke all three: a slow poll
 * overlapped with the next one, a second start() left the first interval running, and
 * after stop() a pending request still published its answer.
 */
import { childrenOf, functionOf, isInside, ownerOf, variableOf } from './helpers/functions.js';

const isTimerCall = (node, name) => node.type === 'CallExpression' && (node.callee.name === name || node.callee.property?.name === name);

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      overlap: 'This work waits for something, so a slow run overlaps with the next one: let the function return first while its last run is pending.',
      twice: 'A second start leaves the first interval running: return early when `{{name}}` is already set, or clear it first.',
      endless: 'Nobody can end this interval: keep its id and give it to clearInterval().',
      late: 'A run that is still waiting goes on after this: abort it too (AbortController), so that it cannot publish its result.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    const { visitorKeys } = sourceCode;
    const starts = [];
    const stops = [];

    /** Every node of a function, with the functions written inside it. */
    function eachNode(node, visit) {
      for (const child of childrenOf(node, visitorKeys)) {
        visit(child);
        eachNode(child, visit);
      }
    }

    /** Whether the function, or one it calls in this file, waits for something. */
    function waits(node, seen = new Set()) {
      if (!node || seen.has(node)) return false;
      seen.add(node);
      let found = node.async;
      eachNode(node.body, (inner) => {
        if (inner.type === 'AwaitExpression') found = true;
        if (inner.type !== 'CallExpression') return;
        if (/^fetch/.test(inner.callee.name ?? '') || inner.callee.property?.name === 'then') found = true;
        if (waits(functionOf(inner.callee, sourceCode), seen)) found = true;
      });
      return found;
    }

    /** `if (pending) return …;` before anything that waits, on something the function itself sets. */
    function returnsWhilePending(node) {
      if (node.body.type !== 'BlockStatement') return false;
      const sets = [];
      eachNode(node.body, (inner) => { if (inner.type === 'AssignmentExpression') sets.push(sourceCode.getText(inner.left)); });
      const isLock = (test) => sets.some((name) => sourceCode.getText(test).includes(name));
      for (const step of node.body.body) {
        if (step.type === 'IfStatement' && isLock(step.test) &&
          (step.consequent.type === 'ReturnStatement' || step.consequent.body?.at(-1)?.type === 'ReturnStatement')) return true;
        let waiting = false;
        eachNode({ type: 'Program', body: [step] }, (inner) => {
          if (inner.type === 'AwaitExpression' || (inner.type === 'CallExpression' && waits(functionOf(inner.callee, sourceCode)))) waiting = true;
        });
        if (waiting) return false;
      }
      return false;
    }

    function overlaps(node) {
      if (!node || !waits(node) || returnsWhilePending(node)) return false;
      const called = [];
      eachNode(node.body, (inner) => {
        const target = inner.type === 'CallExpression' && functionOf(inner.callee, sourceCode);
        if (target && waits(target)) called.push(target);
      });
      // `() => void poll()` only passes on: poll() itself may keep its runs apart.
      return node.async || called.length === 0 || called.some(overlaps);
    }

    /** What keeps the id: `const id = …`, `timer = …` or `this.timer = …`. */
    function keeperOf(call) {
      const { parent } = call;
      if (parent.type === 'VariableDeclarator') return { id: parent.id, isNew: true };
      if (parent.type === 'AssignmentExpression') return { id: parent.left, isNew: false };
      return parent.type === 'ReturnStatement' || parent.type === 'Property' || (parent.type === 'ArrowFunctionExpression' && parent.body === call)
        ? { id: null } : null;
    }

    const isSame = (a, b) => sourceCode.getText(a) === sourceCode.getText(b) &&
      (a.type !== 'Identifier' || variableOf(a, sourceCode) === variableOf(b, sourceCode));

    function isGuarded(call, id) {
      const owner = ownerOf(call);
      // `timer ??= setInterval(…)` sets it only once.
      if (owner.type === 'Program' || /^(?:\?\?|\|\|)=$/.test(call.parent.operator)) return true;
      let guarded = false;
      eachNode(owner.body, (node) => {
        const names = (part) => part && sourceCode.getText(part).includes(sourceCode.getText(id));
        if (node.type === 'IfStatement' && names(node.test) && isInside(call, node.consequent)) guarded = true;
        if (node.range[1] > call.range[0]) return;
        if (node.type === 'IfStatement' && names(node.test) && /Return|Block/.test(node.consequent.type)) guarded = true;
        if (isTimerCall(node, 'clearInterval') && names(node.arguments[0])) guarded = true;
      });
      return guarded;
    }

    return {
      CallExpression(node) {
        if (isTimerCall(node, 'setInterval')) starts.push(node);
        if (isTimerCall(node, 'clearInterval') && node.arguments[0]) stops.push(node);
      },
      'Program:exit'() {
        for (const call of starts) {
          const work = functionOf(call.arguments[0], sourceCode);
          if (overlaps(work)) context.report({ node: call, messageId: 'overlap' });
          const keeper = keeperOf(call);
          if (keeper?.id === null) continue;
          const ends = keeper ? stops.filter((stop) => isSame(stop.arguments[0], keeper.id)) : [];
          if (ends.length === 0) context.report({ node: call, messageId: 'endless' });
          if (keeper && !keeper.isNew && !isGuarded(call, keeper.id)) {
            context.report({ node: call, messageId: 'twice', data: { name: sourceCode.getText(keeper.id) } });
          }
          if (!waits(work)) continue;
          for (const stop of ends) {
            const owner = ownerOf(stop);
            if (isInside(call, owner)) continue; // It clears the old interval to start a new one.
            let aborts = false;
            eachNode(owner.body?.type ? owner.body : owner, (inner) => {
              if (inner.type === 'CallExpression' && inner.callee.property?.name === 'abort') aborts = true;
            });
            if (!aborts) context.report({ node: stop, messageId: 'late' });
          }
        }
      },
    };
  },
};
