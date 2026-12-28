/**
 * A notice stayed open while the pointer or the focus was in it, but both shared
 * one flag: moving the pointer away closed it under the keyboard user. What a
 * pointer leaves, the focus may still hold, so each has its own state.
 */
import { attribute } from '../jsx.js';

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { shared: 'The pointer leaving and the focus leaving do the same here, so one ends what the other still holds. Keep one flag for the pointer and one for the focus, and end it when both are gone.' },
  },
  create(context) {
    const text = (node) => node && context.sourceCode.getText(node).replace(/\s+/g, ' ');
    const first = (element, names) => names.map((name) => text(attribute(element, name))).find(Boolean);
    return {
      JSXOpeningElement(node) {
        const leave = first(node, ['onPointerLeave', 'onMouseLeave', 'onPointerOut', 'onMouseOut']);
        if (leave && leave === first(node, ['onBlur', 'onBlurCapture'])) context.report({ node, messageId: 'shared' });
      },
    };
  },
};
