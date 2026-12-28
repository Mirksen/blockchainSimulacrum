/**
 * What a component or hook starts must stop with it: an answer that came after the component
 * was gone set its state and made the checks red. A request, worker, observer or interval,
 * and every timer or listener of an effect, is released by the cleanup of an effect.
 */
import { componentAround, contains, functionAround, lookups, nameOf } from '../ast.js';

const RELEASE = {
  AbortController: 'abort', Worker: 'terminate', EventSource: 'close', WebSocket: 'close', BroadcastChannel: 'close',
  ResizeObserver: 'disconnect', MutationObserver: 'disconnect', IntersectionObserver: 'disconnect',
  setInterval: 'clearInterval', setTimeout: 'clearTimeout', requestAnimationFrame: 'cancelAnimationFrame', addEventListener: 'removeEventListener',
};
// These end by themselves after an event; started by an effect they can outlive its reason.
const ENDS_ITSELF = new Set(['setTimeout', 'requestAnimationFrame', 'addEventListener']);
const isEffect = node => node?.type === 'CallExpression' && /^use(?:Layout|Insertion)?Effect$/.test(nameOf(node.callee) ?? '');

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { leak: 'Nothing releases this `{{what}}` when the component goes away. Return a cleanup from an effect that calls `{{release}}`.' },
  },
  create(context) {
    const { functionOf, valueOf } = lookups(context);

    // The functions an effect returns as its cleanup; null when it returns something we cannot see into.
    function cleanupsOf(fn) {
      const body = fn?.body;
      if (!body) return null;
      const returned = [];
      if (body.type !== 'BlockStatement') returned.push(body);
      else contains(body, node => { if (node.type === 'ReturnStatement' && node.argument) returned.push(node.argument); return false; }, { own: true });
      const functions = [];
      for (const value of returned) {
        const cleanup = functionOf(value);
        if (cleanup) functions.push(cleanup);
        else if (!/^(?:Literal|Identifier|UnaryExpression)$/.test(valueOf(value).type)) return null;
      }
      return functions;
    }
    const releases = (fn, release, depth = 2) => contains(fn.body, node => {
      if (node.type !== 'CallExpression') return false;
      // One observer can serve many elements; each of them leaves with `unobserve`.
      if (nameOf(node.callee) === release || (release === 'disconnect' && nameOf(node.callee) === 'unobserve')) return true;
      const callee = depth && node.callee.type === 'Identifier' ? functionOf(node.callee) : null;
      return Boolean(callee) && releases(callee, release, depth - 1);
    });

    function check(node) {
      const what = nameOf(node.callee);
      if (!Object.hasOwn(RELEASE, what ?? '')) return;
      const component = componentAround(node);
      if (!component) return;
      let effect = null;
      for (let fn = functionAround(node); fn && fn !== component; fn = functionAround(fn)) if (isEffect(fn.parent)) effect = fn.parent;
      if (ENDS_ITSELF.has(what) && functionAround(node)?.parent !== effect) return;
      if (what === 'addEventListener' && node.arguments[2] && contains(node.arguments[2], part => /^(?:signal|once)$/.test(part.key?.name ?? ''))) return;
      const release = RELEASE[what];
      const effects = [];
      if (effect) effects.push(effect);
      else contains(component.body, inner => { if (isEffect(inner)) effects.push(inner); return false; });
      // A function that returns its own cleanup, such as the one for useSyncExternalStore, does it itself.
      const done = cleanupsOf(functionAround(node))?.some(fn => releases(fn, release)) || effects.some(item => {
        const cleanups = cleanupsOf(functionOf(item.arguments[0]));
        return cleanups === null || cleanups.some(fn => releases(fn, release));
      });
      if (!done) context.report({ node, messageId: 'leak', data: { what, release } });
    }
    return { NewExpression: check, CallExpression: check };
  },
};
