/** Every control can be used without a mouse and without seeing the page. */
import a11y from 'eslint-plugin-jsx-a11y-x';
import { COMPONENTS, UNIT_TESTS } from '../files.js';

const strict = a11y.configs.strict;
const error = (options) => ['error', options];

/**
 * A table or list that CSS lays out as blocks loses its role in some browsers.
 * These elements may therefore name the role they already have.
 */
const OWN_ROLES = {
  table: ['table'], thead: ['rowgroup'], tbody: ['rowgroup'], tr: ['row'],
  th: ['columnheader', 'rowheader'], td: ['cell'], ul: ['list'], ol: ['list'],
};
/** Handlers that do something. Others, such as Escape for a whole region, only listen. */
const ACTIONS = { handlers: ['onClick', 'onDoubleClick', 'onMouseDown', 'onMouseUp', 'onPointerDown', 'onPointerUp'] };

export default [
  {
    files: COMPONENTS,
    ignores: UNIT_TESTS,
    extends: [strict],
    rules: {
      'jsx-a11y-x/anchor-ambiguous-text': 'error',
      'jsx-a11y-x/lang': 'error',
      'jsx-a11y-x/no-aria-hidden-on-focusable': 'error',
      'jsx-a11y-x/control-has-associated-label': error(strict.rules['jsx-a11y-x/control-has-associated-label'][1]),
      'jsx-a11y-x/no-redundant-roles': error(OWN_ROLES),
      'jsx-a11y-x/no-interactive-element-to-noninteractive-role': error(OWN_ROLES),
      'jsx-a11y-x/no-static-element-interactions': error(ACTIONS),
      'jsx-a11y-x/no-noninteractive-element-interactions': error(ACTIONS),
      // A region that scrolls and a term with an explanation take the focus on purpose.
      'jsx-a11y-x/no-noninteractive-tabindex': error({ tags: ['dt'], roles: ['region', 'group', 'tabpanel'], allowExpressionValues: true }),

      'pow/anchor-is-view': 'error',
      'pow/announced-outcome': 'error',
      'pow/label-needs-role': 'error',
      'pow/number-said-twice': 'error',
      'pow/pointer-and-focus': 'error',
      'pow/symbol-control': 'error',
    },
  },
];
