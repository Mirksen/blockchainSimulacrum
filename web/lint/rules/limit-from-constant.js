/**
 * "The list shows up to 32 recent attempts" stood above a list of 20 rows: the
 * text took its number from the length of a buffer. A limit in a text is the
 * constant that also sets the limit. (Limits written as digits: lint/languages.js.)
 */
import { isConstant, sourcesOf } from '../sources.js';
import { reporter, visitTexts } from '../visibleText.js';

const LIMIT = /(?<!\badd )\b(?:up to|at most|no more than|bis zu|höchstens)\s+$/i;

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { limit: '`{{value}}` is named as a limit here, but no constant sets it. Use the constant that the list or the check uses too.' },
  },
  create(context) {
    const report = reporter(context);
    return visitTexts((parts) => parts.forEach((part, index) => {
      if (!part.value || !LIMIT.test(parts[index - 1]?.text ?? '')) return;
      const names = [...sourcesOf(part.value, context.sourceCode)];
      if (!names.some(isConstant)) report(part.value, 'limit', { value: context.sourceCode.getText(part.value) });
    }));
  },
};
