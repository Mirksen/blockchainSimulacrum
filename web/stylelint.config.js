/**
 * Style rules. Like the lint rules in `lint/`, each one stands for a class of
 * breakages that got through before; see docs/guards.md. Our own rules live in
 * `lint/css/`, one per file. What needs several files or the built output is in
 * `src/__tests__/invariants/styles.invariants.test.js`.
 */
import { readdirSync } from 'node:fs';

const own = readdirSync(new URL('./lint/css/', import.meta.url)).filter((file) => file.endsWith('.js'));

// More than 85 % of the large viewport. With its toolbars shown, a phone browser leaves about that much.
const NEARLY_FULL_VH = /(?<![\d.])(8[5-9]\.\d*[1-9]|8[6-9]|9\d|\d{3,})(\.\d+)?vh\b/;

const FLEX_HELP = 'Safari leaves an item with only a flex basis out of the width of its row, so its neighbours overlap. Write `flex: none` and a `width` (or `height`)';
const VH_HELP = '`vh` counts the area behind the toolbars of a phone browser, so the end of the box is cut off. Use `dvh`, or `svh` where the size must not change while scrolling';

/** @type {import('stylelint').Config} */
export default {
  plugins: own.map((file) => `./lint/css/${file}`),
  // Rules that look up a name see every style sheet, not only the one they check.
  referenceFiles: ['src/**/*.css'],
  reportDescriptionlessDisables: true,
  reportInvalidScopeDisables: true,
  reportNeedlessDisables: true,
  rules: {
    'declaration-block-no-duplicate-properties': [true, { ignore: ['consecutive-duplicates-with-different-values'] }],
    'block-no-empty': true,

    // A browser drops what it does not understand without a word, and the page only looks wrong.
    'property-no-unknown': true,
    'unit-no-unknown': true,
    // The parser gives up on the long gradient with --wash and says so on every run.
    'declaration-property-value-no-unknown': [true, { ignoreProperties: { background: ['/var\\(--wash\\)/'] } }],
    'declaration-block-no-shorthand-property-overrides': true,
    'custom-property-no-missing-var-function': true,
    'function-calc-no-unspaced-operator': true,
    'function-linear-gradient-no-nonstandard-direction': true,
    'function-no-unknown': true,
    'keyframe-declaration-no-important': true,
    'named-grid-areas-no-invalid': true,
    'no-invalid-double-slash-comments': true,
    'no-invalid-position-declaration': true,
    'no-unknown-animations': true,
    'at-rule-no-unknown': true,
    'at-rule-prelude-no-invalid': true,
    'media-feature-name-no-unknown': true,
    'media-feature-name-value-no-unknown': true,
    'media-query-no-invalid': true,
    'selector-anb-no-unmatchable': true,
    'selector-pseudo-class-no-unknown': true,
    'selector-pseudo-element-no-unknown': true,
    'selector-type-no-unknown': true,
    // The visitor chooses the theme with a button; the setting of the system may say the opposite.
    'media-feature-name-disallowed-list': [['prefers-color-scheme'], { message: 'Use html[data-theme="light"]: the theme button overrides the setting of the system' }],
    // One unknown vendor part makes the browser drop the whole rule, also for the other selectors.
    'selector-disallowed-list': [[String.raw`/::-(webkit|moz)-[^,]*,|,[^,]*::-(webkit|moz)-/`], {
      message: 'Give each vendor pseudo-element a rule of its own: a browser drops a whole rule when it does not know one of its selectors',
    }],

    // Blocks ran into each other in Safari; dialogs were taller than the visible part of a phone screen.
    'declaration-property-value-disallowed-list': [{
      flex: [/^0 0 (?!auto$|content$|0$|[\d.]+%$)/],
      '/./': [NEARLY_FULL_VH],
    }, {
      message: (property, value) => `${property === 'flex' ? FLEX_HELP : VH_HELP}: \`${property}: ${value}\``,
    }],

    ...Object.fromEntries(own.map((file) => [`pow/${file.slice(0, -'.js'.length)}`, true])),
  },
};
