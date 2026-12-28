/**
 * The hash of the address names the open view (`#/hash-lab`). A plain in-page
 * link such as the skip link `href="#workbench"` therefore closed the open lab
 * and did not even move the focus.
 */
import { fixedText } from '../visibleText.js';
import { attribute } from '../jsx.js';

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { anchor: '`{{href}}` is no view, so this link leaves the open one. Link to `#/…`, or call `event.preventDefault()` in onClick and focus the target.' },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        const href = attribute(node, 'href');
        const start = fixedText(href) ?? (href?.type === 'TemplateLiteral' ? href.quasis[0].value.cooked : '');
        if (!/^#(?!\/)/.test(start)) return;
        const onClick = attribute(node, 'onClick');
        if (onClick && context.sourceCode.getText(onClick).includes('preventDefault()')) return;
        context.report({ node, messageId: 'anchor', data: { href: start } });
      },
    };
  },
};
