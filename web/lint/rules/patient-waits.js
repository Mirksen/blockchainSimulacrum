/**
 * `findBy…` and `waitFor` give up after one second. On a busy machine a part that is loaded on
 * demand needs longer, and the checks failed at random. `fixtures/patience.js` gives every
 * wait of a test file enough time; a wait that succeeds is not slower.
 */
import { nameOf } from '../ast.js';

const WAIT = /^(?:find(?:All)?By[A-Z]\w*|waitFor\w*)$/;

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { hasty: '`{{wait}}` gives up after one second here. Add `import \'./fixtures/patience\';` to this file.' },
  },
  create(context) {
    let patient = false;
    const waits = [];
    return {
      ImportDeclaration(node) { if (/(?:^|\/)fixtures\/patience(?:\.js)?$/.test(node.source.value)) patient = true; },
      CallExpression(node) {
        const wait = nameOf(node.callee);
        const options = node.arguments[/^waitFor/.test(wait ?? '') ? 1 : 2];
        if (WAIT.test(wait ?? '') && !options) waits.push({ node, wait });
      },
      'Program:exit'() {
        if (!patient) for (const { node, wait } of waits) context.report({ node, messageId: 'hasty', data: { wait } });
      },
    };
  },
};
