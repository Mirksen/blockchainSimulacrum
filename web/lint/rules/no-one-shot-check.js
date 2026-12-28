/**
 * A browser script that reads the page once and checks the value loses a race
 * whenever the app needs one more frame, request or lazy file: the most common
 * cause of red browser runs here (focus, geometry, storage, texts, contrast).
 * So a check waits for its condition: a web-first `expect(locator)`, or
 * `eventually(async () => { read; assert })`. Where waiting would hide the bug,
 * because something must NOT have happened, the check says so with
 * `atOnce(async () => { read; assert })`. (Both are in `workbench.helpers.mjs`.)
 *
 * The rule follows the value, not a name: from the read, through variables,
 * loops and helper functions of the file, into `assert`, `expect` or a `throw`.
 */

/** What Playwright answers at once, with the state of this very moment. */
const READS = new Set(['allInnerTexts', 'allTextContents', 'ariaSnapshot', 'boundingBox', 'content', 'count', 'evaluate',
  'evaluateAll', 'getAttribute', 'innerHTML', 'innerText', 'inputValue', 'isChecked', 'isDisabled', 'isEditable',
  'isEnabled', 'isHidden', 'isVisible', 'textContent', 'title']);
const INPUT = new Set(['check', 'click', 'dblclick', 'dragTo', 'fill', 'goto', 'press', 'pressSequentially', 'reload',
  'selectOption', 'setChecked', 'tap', 'uncheck']);
/** `url()` is the page's address, but on these it is a fixed fact. */
const FIXED_URL = /(^|\.)(request|response|route|worker)(\(\))?$/i;

const isInput = (callee) => callee.type === 'MemberExpression' && INPUT.has(nameOf(callee)) && rootOf(callee).name !== 'Array';
const isFunction = (node) => /Function/.test(node?.type ?? '');
const nameOf = (callee) => (callee.type === 'MemberExpression' && !callee.computed ? callee.property.name : callee.name);
const rootOf = (node) => {
  let at = node;
  while (at.type === 'MemberExpression' || at.type === 'CallExpression') at = at.object ?? at.callee;
  return at;
};

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      once: 'This checks what the page showed at one moment. Wait for it: `await expect(locator).toHave…(…)` or `await eventually(async () => { read and assert })`; use `atOnce(…)` only where waiting would hide the bug, such as something that must not have happened.',
      stale: 'This value was read before the retry began, so retrying cannot change it. Read it inside the callback.',
      input: 'A retry must only look. Repeating user input hides an app that ignored it the first time; do it before the retry.',
      waits: '`expect(locator)` waits, so a wrong state that goes away by itself would pass. Inside `atOnce` read the value and `assert` it.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    const keys = sourceCode.visitorKeys;
    const children = (node) => (keys[node.type] ?? []).flatMap((key) => node[key] ?? []).filter(Boolean);
    const variableOf = (id) => {
      for (let scope = sourceCode.getScope(id); scope; scope = scope.upper) {
        const found = scope.set.get(id.name);
        if (found) return found;
      }
      return null;
    };
    const within = (node, outer) => node.range[0] >= outer.range[0] && node.range[1] <= outer.range[1];

    /** The function behind a name, when this file defines it. */
    const localFunction = (id) => {
      const node = variableOf(id)?.defs[0]?.node;
      if (node?.type === 'FunctionDeclaration') return node;
      return node?.type === 'VariableDeclarator' && isFunction(node.init) ? node.init : null;
    };
    /** What a function hands back; not what the functions inside of it do. */
    const returnsOf = (fn) => {
      if (fn.body.type !== 'BlockStatement') return [fn.body];
      const found = [];
      const visit = (node) => {
        if (isFunction(node)) return;
        if (node.type === 'ReturnStatement' && node.argument) found.push(node.argument);
        else children(node).forEach(visit);
      };
      visit(fn.body);
      return found;
    };
    const readers = new Map();
    /** A helper of this file that hands back what it read. One that opens a page and returns it with a value is none. */
    const handsBackRead = (fn) => {
      if (!readers.has(fn)) {
        readers.set(fn, false); // A function that calls itself adds nothing.
        const isValue = (node) => (node.type === 'ObjectExpression'
          ? node.properties.length > 0 && node.properties.every((item) => origin(item.value ?? item.argument).size > 0)
          : origin(node).size > 0);
        readers.set(fn, returnsOf(fn).some(isValue));
      }
      return readers.get(fn);
    };
    const isAddress = ({ callee, arguments: args }) => {
      if (args.length || FIXED_URL.test(sourceCode.getText(callee.object))) return false;
      // `waitForResponse(answer => answer.url()…)`: handed to a callback, it is a request or a response.
      const owner = callee.object.type === 'Identifier' && variableOf(callee.object)?.defs[0];
      return !(owner && owner.type === 'Parameter' && owner.node.parent.type === 'CallExpression');
    };
    function isRead(call) {
      const { callee } = call;
      if (callee.type === 'MemberExpression') return nameOf(callee) === 'url' ? isAddress(call) : READS.has(nameOf(callee));
      const fn = callee.type === 'Identifier' && localFunction(callee);
      return Boolean(fn) && handsBackRead(fn);
    }
    /** What a check awaits inline, `await progress(page)`, it wants to know now, whoever wrote the helper. */
    const isInlineCall = (node) => node.type === 'AwaitExpression' && node.argument.type === 'CallExpression' &&
      node.argument.callee.type === 'Identifier';

    /** Every place a variable gets its value from. */
    const sourcesOf = (variable) => variable.defs.flatMap(({ type, node }) => {
      if (type === 'Variable') {
        const loop = node.parent.parent;
        if (loop?.type === 'ForOfStatement' && loop.left === node.parent) return [loop.right];
        const written = variable.references.filter((ref) => ref.isWrite() && ref.writeExpr && !within(ref.writeExpr, node)).map((ref) => ref.writeExpr);
        const pushed = variable.references.map(({ identifier: { parent } }) => parent)
          .filter((member) => member.type === 'MemberExpression' && nameOf(member) === 'push' && member.parent.type === 'CallExpression')
          .flatMap((member) => member.parent.arguments);
        return [node.init, ...written, ...pushed].filter(Boolean);
      }
      // `sizes.every(size => …)`: the parameter is an element of `sizes`.
      if (type === 'Parameter' && node.parent.type === 'CallExpression' && node.parent.callee.type === 'MemberExpression' &&
        !READS.has(nameOf(node.parent.callee))) return [node.parent.callee.object];
      return [];
    });

    /** Whether a value comes from a read: 'fresh' inside `retry`, 'old' outside of it. */
    function origin(node, retry = null, inline = false, seen = new Set()) {
      const found = new Set();
      const visit = (at) => {
        if ((at.type === 'CallExpression' && isRead(at)) || (inline && isInlineCall(at))) {
          found.add(retry && within(at, retry) ? 'fresh' : 'old');
          return; // What a read gets as arguments does not make it older.
        }
        if (at.type === 'Identifier') {
          const variable = variableOf(at);
          if (!variable || seen.has(variable)) return;
          seen.add(variable);
          // `resting(row => assert…)`: the helper reads and hands the value over.
          const [def] = variable.defs;
          if (def?.type === 'Parameter' && def.node.parent.type === 'CallExpression' && def.node.parent.callee.type === 'Identifier') found.add('fresh');
          // A page, a locator or a helper is not a value that was read.
          for (const source of sourcesOf(variable)) if (!isFunction(source)) for (const from of origin(source, retry, false, seen)) found.add(from);
          return;
        }
        if (at.type === 'MemberExpression') { visit(at.object); if (at.computed) visit(at.property); return; }
        if (at.type === 'Property') { if (at.computed) visit(at.key); visit(at.value); return; }
        for (const child of children(at)) visit(child);
      };
      visit(node);
      return found;
    }

    /** The callback that repeats this check, or the `atOnce` callback that says it must not be repeated. */
    const wrapperOf = (node) => {
      for (let at = node; at; at = at.parent) {
        if (!isFunction(at) || at.parent.type !== 'CallExpression' || at.parent.arguments[0] !== at) continue;
        const { callee } = at.parent;
        if (callee.type === 'Identifier' && callee.name === 'atOnce') return { body: at, repeats: false };
        const repeats = (callee.type === 'Identifier' && callee.name === 'eventually') || (rootOf(callee).name === 'expect' &&
          (nameOf(callee) === 'poll' || (nameOf(callee) === 'expect' && at.parent.parent.property?.name === 'toPass')));
        if (repeats) return { body: at, repeats };
      }
      return null;
    };
    const check = (node, values) => {
      const wrapper = wrapperOf(node);
      const from = new Set(values.flatMap((value) => [...origin(value, wrapper?.body, true)]));
      if (from.has('old') && !from.has('fresh')) context.report({ node, messageId: wrapper ? 'stale' : 'once' });
    };
    /** `await expect(locator)…` waits; `expect(value)…` does not and is not awaited. */
    const isAwaited = (node) => {
      let at = node.parent;
      while (at.type === 'MemberExpression' || at.type === 'CallExpression') at = at.parent;
      return at.type === 'AwaitExpression';
    };

    return {
      CallExpression(node) {
        const { callee } = node;
        const isAssert = rootOf(callee).name === 'assert' && nameOf(callee) !== 'fail';
        const isExpect = callee.type === 'Identifier' && callee.name === 'expect' && !isFunction(node.arguments[0]);
        if (isAssert) check(node, node.arguments);
        else if (isExpect && isAwaited(node) && node.arguments[0].type !== 'AwaitExpression') {
          if (wrapperOf(node)?.repeats === false) context.report({ node, messageId: 'waits' });
        } else if (isExpect) check(node, node.arguments.slice(0, 1));
        else if (isInput(callee) && wrapperOf(node)?.repeats) context.report({ node, messageId: 'input' });
      },
      'IfStatement > ThrowStatement.consequent, IfStatement > BlockStatement.consequent > ThrowStatement:first-child'(node) {
        const branch = node.parent.type === 'IfStatement' ? node.parent : node.parent.parent;
        check(branch.test, [branch.test]);
      },
    };
  },
};
