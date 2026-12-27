/**
 * "Green: zeros that meet the target" stayed in the text when these zeros had
 * become orange. A colour is a design token that changes, and not everybody sees
 * it. A text names the state, not its colour.
 */
import { reporter, visitTexts } from '../visibleText.js';

const COLOUR = /(?<![\p{L}-])(?:amber|black|blue|brown|cyan|golden|gray|green|grey|orange|pink|purple|red|teal|turquoise|violet|white(?! paper)|yellow|(?:blau|braun|gelb|grau|grün|lila|rosa|rot|schwarz|türkis|violett|weiß)(?:e[mnrs]?)?)(?![\p{L}-])/giu;

export default {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: { colour: 'This text explains with the colour "{{colour}}", which the design may change and not everyone sees. Name the state or the place instead.' },
  },
  create(context) {
    const report = reporter(context);
    return visitTexts((parts, root) => {
      // A template on its own may be a gradient or a shader; inside an element or a message it is seen there.
      if (root.type === 'TemplateLiteral') return;
      for (const { text, node } of parts) for (const [colour] of text?.matchAll(COLOUR) ?? []) report(node, 'colour', { colour });
    });
  },
};
