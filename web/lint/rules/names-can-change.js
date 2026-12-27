/**
 * Visitors rename the coin, the miners and the wallets. A text that contained the
 * default name of the coin kept it after the change, and a mark that was chosen
 * with `name === 'minas'` was missing for every miner a visitor had added.
 */
import { readdirSync, readFileSync } from 'node:fs';

const lib = new URL('../../src/lib/', import.meta.url);
/** Every default name, from the module that defines it: `export const DEFAULT_COIN_NAME = '…'`. */
const DEFAULTS = readdirSync(lib).filter((file) => file.endsWith('.js')).flatMap((file) => [
  ...readFileSync(new URL(file, lib), 'utf8').matchAll(/export const (DEFAULT_\w*NAME) = '([^']+)'/g),
].map(([, constant, name]) => ({ constant, name, file: `src/lib/${file}` })));

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      text: '"{{name}}" is only the default; a visitor can rename it. Insert the current name into the text, or use {{constant}} from {{file}}.',
      compare: 'A name is no key: it can be changed, and new ones appear. Decide by an id, a colorKey or a flag, not by `name === {{literal}}`.',
    },
  },
  create(context) {
    const known = DEFAULTS.filter(({ file }) => !context.filename.replaceAll('\\', '/').endsWith(file));
    const findDefault = (node, text) => {
      const found = known.find(({ name }) => text.toLowerCase().includes(name.toLowerCase()));
      if (found) context.report({ node, messageId: 'text', data: found });
    };
    /** `x.name`, `x.name.toLowerCase()`, `x?.name` */
    const isName = (node) => (node.type === 'ChainExpression' ? isName(node.expression)
      : node.type === 'CallExpression' ? node.callee.type === 'MemberExpression' && isName(node.callee.object)
        : node.type === 'MemberExpression' && !node.computed && node.property.name === 'name');
    return {
      Literal: (node) => typeof node.value === 'string' && findDefault(node, node.value),
      TemplateElement: (node) => findDefault(node, node.value.cooked),
      JSXText: (node) => findDefault(node, node.value),
      BinaryExpression(node) {
        if (!/^[!=]==?$/.test(node.operator)) return;
        const literal = [node.left, node.right].find((side) => side.type === 'Literal' && typeof side.value === 'string');
        // The name of an exception is its class.
        if (!literal || /(?:Error|Exception)$/.test(literal.value)) return;
        if (isName(literal === node.left ? node.right : node.left)) context.report({ node, messageId: 'compare', data: { literal: literal.raw } });
      },
    };
  },
};
