/**
 * The mission progress could not be stored, `save` said so with `false`, and nobody asked: the
 * learner lost everything without a word.
 *
 * A function that ends with `return true` or `return false` answers whether it worked. The rule
 * reads the module a call is imported from and reports a call whose answer is dropped. Where
 * nobody needs it, `void save(…)` says that this is meant.
 *
 * Half an answer is not enough either: `if (result.success) celebrate()` and nothing else. The
 * button Mine stayed silent without an active miner, although the model had sent the reason.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { contains, lookups } from '../ast.js';

const answers = new Map();

/** Whether the exported function `name` of the module at `path` answers with both `true` and `false`. */
function hasAnswer(file, path, name) {
  const base = resolve(dirname(file), path);
  const module = ['', '.js', '.jsx'].map((end) => base + end).find((found) => /\.m?jsx?$/.test(found) && existsSync(found));
  if (!module) return false;
  if (!answers.has(module)) {
    const parts = readFileSync(module, 'utf8').split(/^(?=export )/m);
    answers.set(module, new Set(parts.filter((part) => /^\s+return true;/m.test(part) && /\breturn false;/.test(part))
      .map((part) => /^export (?:async )?function (\w+)/.exec(part)?.[1])));
  }
  return answers.get(module).has(name);
}

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { dropped: '`{{name}}` answers whether it worked, and nobody asks. Use the answer, or write `void` where a failure may stay unnoticed.',
      half: 'Only the success of `{{name}}` is looked at: whoever pressed the button never learns why nothing happened. Handle the refusal too (`else`, or return the result to somebody who does).' },
  },
  create(context) {
    const { sourceCode } = context;
    const importOf = (id) => {
      let scope = sourceCode.getScope(id);
      while (scope && !scope.set.has(id.name)) scope = scope.upper;
      const [def] = scope?.set.get(id.name).defs ?? [];
      return def?.type === 'ImportBinding' && def.parent.source.value.startsWith('.') ? def : null;
    };
    const { variable } = lookups(context);
    return {
      // `if (result.ok) …` without an `else`, and `result` is used nowhere outside of it.
      IfStatement(node) {
        if (node.alternate) return;
        let name = null;
        contains(node.test, (part) => {
          if (part.type === 'UnaryExpression') return false;
          if (part.type === 'MemberExpression' && /^(?:ok|success)$/.test(part.property.name) && part.object.type === 'Identifier') name ??= part.object;
          return false;
        });
        const negated = contains(node.test, (part) => part.type === 'UnaryExpression' && part.operator === '!');
        const found = name && !negated ? variable(name) : null;
        const [def] = found?.defs ?? [];
        const call = def?.type === 'Variable' && def.node.init?.type === 'AwaitExpression' ? def.node.init.argument : def?.type === 'Variable' ? def.node.init : null;
        if (call?.type !== 'CallExpression') return;
        if (found.references.some(({ identifier, init }) => !init && (identifier.range[0] < node.range[0] || identifier.range[1] > node.range[1]))) return;
        context.report({ node, messageId: 'half', data: { name: sourceCode.getText(call.callee) } });
      },
      ExpressionStatement({ expression }) {
        const call = expression.type === 'AwaitExpression' ? expression.argument : expression;
        if (call.type !== 'CallExpression') return;
        const { callee } = call;
        const id = callee.type === 'MemberExpression' ? callee.object : callee;
        const def = id.type === 'Identifier' ? importOf(id) : null;
        if (!def) return;
        // `startChoice.save()` of `import * as startChoice`, or `save()` of `import { save }`.
        const name = callee.type === 'MemberExpression' ? def.node.type === 'ImportNamespaceSpecifier' && callee.property.name : def.node.imported?.name;
        if (name && hasAnswer(context.filename, def.parent.source.value, name)) context.report({ node: call, messageId: 'dropped', data: { name } });
      },
    };
  },
};
