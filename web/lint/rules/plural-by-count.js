/**
 * "1 blocks", "1 leading zeros": a number that a visitor reads was followed by a
 * plural that was written down, and the number could be one. Every inserted value
 * with a plural noun behind it needs a branch that asks whether this value is 1.
 */
import { isConstant, sourcesOf } from '../sources.js';
import { reporter, visitTexts } from '../visibleText.js';

/** The word behind a number, with up to two adjectives before it: "new blocks", "leading zeros". */
const PLURAL = /^\s+(?:(?!(?:after|an?|and|are|at|before|by|for|from|in|is|it|of|on|or|per|that|the|then|to|when|with|without)\s)[a-z-]+\s+){0,2}?([a-z]{2,}s)(?!\p{L})/u;
/** Words with an s at the end that follow a name or a number and are no plural noun. */
const NO_NOUN = /^(?:is|was|has|does|as|its|this|thus|plus|minus|less|always|across|versus|pass|guess|unterwegs|bis|aus|als|das|uns)$|ss$/;
/** "Block 3 stores …", "Alice pays …": what follows names one thing, and the word is its verb. */
const VERBS = /^(?:breaks|checks|claims|covers|exists|extends|fails|finds|fits|gets|gives|keeps|knows|matches|meets|needs|pays|points|records|selects|sends|spends|starts|stays|stores|switches|uses|waits|wins)$/;

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      plural: '`{{value}}` can be 1, and then this reads "1 {{noun}}". Write the singular as its own message: `{{value}} === 1 ? t(\'1 …\') : t(\'{n} {{noun}}\', …)`.',
    },
  },
  create(context) {
    const report = reporter(context);
    const { sourceCode } = context;

    /** Does this test compare one of the names with 1? */
    function asksForOne(test, names) {
      if (!test) return false;
      if (test.type === 'BinaryExpression') {
        const isOne = (side) => side.type === 'Literal' && String(side.value) === '1';
        const other = isOne(test.right) ? test.left : isOne(test.left) ? test.right : null;
        if (other) return [...sourcesOf(other, sourceCode)].some((name) => names.has(name));
      }
      return (sourceCode.visitorKeys[test.type] ?? []).some((key) => [test[key]].flat().some((child) => child && asksForOne(child, names)));
    }

    function branched(node, names) {
      for (let child = node, parent = node.parent; parent; child = parent, parent = parent.parent) {
        if (/^(?:ConditionalExpression|IfStatement)$/.test(parent.type) && child !== parent.test && asksForOne(parent.test, names)) return true;
        if (parent.type === 'LogicalExpression' && child === parent.right && asksForOne(parent.left, names)) return true;
        if (parent.type === 'BlockStatement' && parent.body.slice(0, parent.body.indexOf(child))
          .some((statement) => statement.type === 'IfStatement' && asksForOne(statement.test, names))) return true;
      }
      return false;
    }

    return visitTexts((parts) => parts.forEach((part, index) => {
      const { text, node } = parts[index + 1] ?? {};
      const noun = part.value && text?.match(PLURAL)?.[1];
      if (!noun || NO_NOUN.test(noun) || VERBS.test(noun)) return;
      // "#3 stores …" is one block; in "1 of 4 steps", "3/4 zeros" and "2–9 blocks" the noun means the whole group.
      if (/(?:#|\/|–|\b(?:of|to) )$/.test(parts[index - 1]?.text ?? '')) return;
      const names = sourcesOf(part.value, sourceCode);
      // A limit that is fixed in the source is not one.
      if (![...names].some((name) => !isConstant(name))) return;
      if (!branched(part.value, names) && !branched(node, names)) report(node, 'plural', { noun, value: sourceCode.getText(part.value).replace(/\s+/g, ' ') });
    }));
  },
};
