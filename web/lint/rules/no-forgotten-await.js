/**
 * A browser check runs only when it is awaited. Without `await` the script goes
 * on, closes the page and passes, or the next step races the one before it.
 *
 * The rule finds a call whose promise nobody takes: Playwright's own steps, and
 * the async helpers of the file or of the scripts next to it. Code that runs
 * inside the page (`evaluate` and the like) is left alone: there a click is plain DOM.
 */
const STEPS = new Set(['addInitScript', 'check', 'click', 'dblclick', 'dragTo', 'emulateMedia', 'fill', 'focus', 'goBack', 'goForward',
  'goto', 'hover', 'press', 'pressSequentially', 'reload', 'screenshot', 'scrollIntoViewIfNeeded', 'selectOption', 'setChecked',
  'setViewportSize', 'tap', 'uncheck', 'unroute', 'waitFor', 'waitForEvent', 'waitForFunction', 'waitForLoadState', 'waitForRequest',
  'waitForResponse', 'waitForTimeout', 'waitForURL']);
const IN_PAGE = new Set(['addInitScript', 'evaluate', 'evaluateAll', 'evaluateHandle', 'waitForFunction']);
const isFunction = (node) => /Function/.test(node?.type ?? '');

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { forgotten: 'Nobody waits for this step, so a failure in it does not count. Write `await`.' },
  },
  create(context) {
    const { sourceCode } = context;
    const runsInPage = (node) => {
      for (let at = node; at; at = at.parent) {
        if (isFunction(at) && at.parent.type === 'CallExpression' && at.parent.arguments.includes(at) && IN_PAGE.has(at.parent.callee.property?.name)) return true;
      }
      return false;
    };
    const isAsyncHelper = (id) => {
      let scope = sourceCode.getScope(id);
      while (scope && !scope.set.has(id.name)) scope = scope.upper;
      const [def] = scope?.set.get(id.name).defs ?? [];
      if (def?.type === 'ImportBinding') return def.parent.source.value.startsWith('./');
      const fn = def?.type === 'FunctionName' ? def.node : def?.node.init;
      return isFunction(fn) && fn.async;
    };
    return {
      'ExpressionStatement > CallExpression'(node) {
        const { callee } = node;
        const forgotten = callee.type === 'Identifier' ? isAsyncHelper(callee)
          : callee.type === 'MemberExpression' && STEPS.has(callee.property.name);
        if (forgotten && !runsInPage(node)) context.report({ node, messageId: 'forgotten' });
      },
    };
  },
};
