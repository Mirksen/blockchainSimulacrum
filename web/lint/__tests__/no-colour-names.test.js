import { testRule } from './testRule.js';

testRule('no-colour-names', {
  good: [
    '<p>Highlighted: zeros that meet the target; marked: the first character that does not.</p>',
    't("Read the Bitcoin white paper");',
    't("The scored blocks are shared.");',
    // Colours of the design, not of a text.
    "const style = { color: 'red', background: `linear-gradient(white, black)` };",
    '<rect fill="orange" className="is-green" />',
  ],
  bad: [
    { code: '<p>Green: zeros that meet the target; red: the first character that does not.</p>', errors: 2 },
    't("The orange zeros meet the target.");',
    '<span title="Grün: gültig" />',
    '<p>{t("The chain is red.")}</p>',
  ],
});
