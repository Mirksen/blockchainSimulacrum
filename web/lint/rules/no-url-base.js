/**
 * `new URL(text, base)` takes a host out of the text: a request path that starts with
 * `//` became a host name, and the server answered 500 instead of 404. Text from outside
 * goes behind a fixed origin instead: `http://localhost${req.url}`, checked with
 * URL.canParse() first. A file beside the module (base import.meta.url) is fine.
 */
const isUrl = (node) => node.type === 'Identifier' && node.name === 'URL';
const isModuleUrl = (node) => node.type === 'MemberExpression' && node.object.type === 'MetaProperty' && node.property.name === 'url';

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { base: 'A path starting with // replaces the host of the base. Write `http://localhost${path}` and check it with URL.canParse().' },
  },
  create(context) {
    const check = (node) => {
      const [, base] = node.arguments;
      if (base && !isModuleUrl(base)) context.report({ node, messageId: 'base' });
    };
    return {
      NewExpression(node) { if (isUrl(node.callee)) check(node); },
      CallExpression({ callee, arguments: given }) {
        if (callee.type === 'MemberExpression' && isUrl(callee.object) && /^(?:parse|canParse)$/.test(callee.property.name) && given[1]) check(callee.parent);
      },
    };
  },
};
