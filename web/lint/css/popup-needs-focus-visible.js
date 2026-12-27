/**
 * The tooltip of a block tile stayed open after a click on the tile, because it was shown for
 * any focus inside the tile, and a mouse click sets focus too. What a trigger shows depends on
 * `:focus-visible`; `:focus-within` is right on the popup itself, which stays open while in use.
 */
import { createRule, declarations } from './shared/createRule.js';

// `:focus` or `:focus-within` in front of the last part of a selector. Brackets that open
// before it, as in `:is(:hover, :focus) .tip`, are closed first.
const FOCUS_ON_TRIGGER = /:focus(-within)?(?![-\w])([^()]*\))*[^,]*[\s>+~]\s*[^,\s]/;
const shows = ({ prop, value }) => (prop === 'display' && value !== 'none')
  || (prop === 'visibility' && value === 'visible')
  || (prop === 'opacity' && Number.parseFloat(value) > 0);

export default createRule(
  'popup-needs-focus-visible',
  (selector) => `A mouse click sets :focus too, so what "${selector}" shows stays open after it. Use :focus-visible on the trigger; :focus-within only on the popup itself`,
  ({ root, report }) => root.walkRules(FOCUS_ON_TRIGGER, (rule) => {
    const shown = declarations(rule).find(shows);
    if (shown) report(shown, rule.selector);
  }),
);
