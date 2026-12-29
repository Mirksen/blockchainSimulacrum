/**
 * Browser acceptance scripts. Most red browser runs here were no fault of the
 * app: the script looked too early, clicked on whatever lay in the way, or knew
 * only the build on the author's desk. These rules leave the waiting way as the
 * only way; `web/scripts/workbench.helpers.mjs` has the helpers they name.
 *
 * A later block that sets `no-restricted-syntax` or `no-restricted-properties`
 * for the same files replaces these lists instead of adding to them.
 */
import playwright from 'eslint-plugin-playwright';
import { NODE, SCRIPTS } from '../files.js';

const open = 'Open pages with `openPage(browser, visitor, …)` or `openContext(browser, visitor, …)`, and another page of that context with `pageIn(context)`: they state the visitor and cut the page off from the live hosts.';
const pick = 'It takes the first match of the moment, whatever that is. Use a locator: it waits, scrolls and insists on one element.';
const inject = 'The content security policy of the live site refuses injected tags. Use `addInitScript` or `evaluate`.';

export default [
  { files: [...SCRIPTS, ...NODE], rules: { 'pow/strip-process-output': 'error' } },
  {
    files: SCRIPTS,
    plugins: { playwright },
    rules: {
      'pow/no-one-shot-check': 'error',
      'pow/no-forgotten-await': 'error',
      'playwright/missing-playwright-await': 'error',
      'playwright/valid-expect': 'error',
      'playwright/no-force-option': 'error',
      'playwright/no-networkidle': 'error',
      // By property, not by the name of the page: here pages are called `mobile`, `phone`, `short` …
      'no-restricted-properties': ['error',
        { property: 'newPage', message: open },
        { property: 'newContext', message: open },
        { property: 'waitForTimeout', message: 'A pause is too short on a slow runner. Wait for the state itself, or say what must not happen with `atOnce(check, { page, after })`.' },
        { property: 'pauseAt', message: 'Nothing that needs a timer or a frame happens while the clock stands still, so a wait can hang. Watch the state inside the page, or use `fastForward`.' },
        { property: 'touchscreen', message: 'A tap on coordinates hits whatever lies there. `locator.tap()` scrolls and checks what it hits; with `{ position }` it taps a spot of a layer.' },
        { property: 'addScriptTag', message: inject },
        { property: 'addStyleTag', message: inject },
        { property: '$', message: pick },
        { property: '$$', message: pick },
        { property: 'waitForSelector', message: pick },
        { property: 'elementHandle', message: 'The element may be replaced while you hold it. Keep the locator.' },
      ],
      'no-restricted-syntax': ['error',
        {
          selector: 'CallExpression[callee.object.property.name="mouse"][callee.property.name=/^(dbl)?click$/]',
          message: 'A click on coordinates hits whatever lies there. `locator.click()` scrolls and checks what it hits.',
        },
        {
          selector: 'CallExpression[callee.property.name="waitFor"][callee.object.callee.property.name="first"][callee.object.callee.object.callee.property.name=/^getBy/]',
          message: '`first()` hides that something else already matches, and the wait ends too early. Name the level or the container; if any match will do, `expect(locator.filter({ visible: true })).not.toHaveCount(0)`.',
        },
        {
          selector: 'CallExpression[callee.property.name="waitFor"] Property[key.name="state"][value.value=/^(hidden|detached)$/]',
          message: 'What closes leaves a picture, and with both in the page `waitFor` fails. Use `gone(locator)`.',
        },
        {
          selector: 'IfStatement[test.type="AwaitExpression"][test.argument.callee.property.name=/^(count|isVisible)$/] CallExpression[callee.property.name=/^(click|tap|press|fill)$/]',
          message: 'Something is pressed only if it happens to be there: with one build and not with the other, or a moment too late, and it takes the focus with it. The script knows what this visitor sees: seed the storage, or use `optOut(page)`.',
        },
        {
          selector: 'CallExpression[callee.name="atOnce"][arguments.length=1] MemberExpression[property.name="activeElement"]',
          message: 'When a pressed control goes away, the page moves the focus three frames later (`src/lib/keepFocus.js`), so one look sees either place. Wait with `eventually`, or give a late change its time: `atOnce(check, { page, after })`.',
        },
        {
          selector: 'BinaryExpression[operator=/^[!=]==?$/][left.property.name=/^(startTime|currentTime)$/][right.property.name=/^(startTime|currentTime)$/]',
          message: 'Animation times differ in the last digits. Compare them with a tolerance.',
        },
        {
          selector: 'Property[key.name="telemetry"] CallExpression[callee.property.name=/^(continue|fallback|fetch)$/]:not(:has(Property[key.name="postData"]))',
          message: 'An event that reaches the real usage service has to be marked as synthetic: `route.continue({ postData })` with the marked body.',
        },
      ],
    },
  },
];
