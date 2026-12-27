/**
 * The mission progress could not be stored, `save` said so with `false`, and nobody asked: the
 * learner lost everything without a word.
 *
 * A function that ends with `return true` or `return false` answers whether it worked. The rule
 * reads the module a call is imported from and reports a call whose answer is dropped. Where
 * nobody needs it, `void save(…)` says that this is meant.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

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
    messages: { dropped: '`{{name}}` answers whether it worked, and nobody asks. Use the answer, or write `void` where a failure may stay unnoticed.' },
  },
  create(context) {
    const { sourceCode } = context;
    const importOf = (id) => {
      let scope = sourceCode.getScope(id);
      while (scope && !scope.set.has(id.name)) scope = scope.upper;
      const [def] = scope?.set.get(id.name).defs ?? [];
      return def?.type === 'ImportBinding' && def.parent.source.value.startsWith('.') ? def : null;
    };
    return {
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
