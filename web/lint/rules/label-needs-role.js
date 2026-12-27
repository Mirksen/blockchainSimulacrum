/**
 * `<span tabIndex={0} aria-label="…">`: assistive technology ignores the label of
 * an element without a role, and a stop of the Tab key that says nothing is worse
 * than none. The links between the blocks of the chain were nameless this way.
 */
import { attribute, tagOf } from '../jsx.js';

/** Elements that have no role of their own, or one that may not be named (ARIA 1.2, 5.2.8.6). */
const UNNAMED = /^(?:abbr|b|bdi|bdo|br|cite|code|data|del|div|dfn|em|i|ins|kbd|mark|p|pre|q|s|samp|small|span|strong|sub|sup|time|u|var)$/;

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      label: 'A <{{tag}}> without a role has no name: screen readers skip this {{attribute}}. Add the role it plays (group, img, region …), or say it in a visually hidden text.',
      focus: 'The Tab key stops at this <{{tag}}>, and nothing says what it is. Use a button, or add a role and a label.',
    },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        const tag = tagOf(node);
        if (!UNNAMED.test(tag ?? '') || attribute(node, 'role')) return;
        const name = ['aria-label', 'aria-labelledby'].find((item) => attribute(node, item));
        if (name) context.report({ node, messageId: 'label', data: { tag, attribute: name } });
        else if (attribute(node, 'tabIndex')?.value === 0) context.report({ node, messageId: 'focus', data: { tag } });
      },
    };
  },
};
