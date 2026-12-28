/**
 * A comment that switches a check off has to say why, after ` -- `. Without the
 * reason nobody can tell later whether the exception is still needed.
 */
const DIRECTIVE = /^\s*(?:eslint-disable(?:-next-line|-line)?|stylelint-disable(?:-next-line|-line)?|@ts-(?:ignore|expect-error|nocheck))\b/;

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { reason: 'Say why this check is off: `{{directive}} … -- reason`.' },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const directive = comment.value.match(DIRECTIVE)?.[0].trim();
          if (directive && !/\s--\s+\S/.test(comment.value)) {
            context.report({ loc: comment.loc, messageId: 'reason', data: { directive } });
          }
        }
      },
    };
  },
};
