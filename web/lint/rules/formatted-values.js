/**
 * English pages showed "25 %", German ones "0.5", a fee of one satoshi was
 * "0.0000", and a visitor could read the id of a step. A time broke into "0.1"
 * at the end of one line and "s" on the next. A value in a text is
 * written by the formatter for its kind, not by hand where it is shown.
 */
import { partsOf, reporter, visitTexts } from '../visibleText.js';

const TITLES = /^(?:label|title|text)$/;
/** An amount of coins. The smallest unit, one satoshi, has eight decimals. */
const COINS = /(?:amount|balance|fees?|received|rewards?|sent)$/i;

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      percent: 'German writes a space before the percent sign, English does not. Use percentText() (percent() in the lessons) for `{{value}}`.',
      number: '`{{value}}` always writes a decimal point and rounds here. Pass it through the formatter for its kind (coins, seconds, rate), which knows the language and the decimals.',
      coins: '`{{value}}` is an amount of coins. One satoshi has eight decimals and would read "0.0000" or "1e-8" here. Use formatAmount().',
      unit: 'A line may end between `{{value}}` and its unit. Put a no-break space there: \\u00a0, or &nbsp; in JSX.',
      id: '`{{value}}` turns an id into words, which stay English and change with the code. Give the thing a label from the catalog.',
    },
  },
  create(context) {
    const report = reporter(context);
    const { sourceCode } = context;

    /** A number that is written out here and passed to no formatter. */
    function rawNumber(node) {
      if (node.type === 'ConditionalExpression') return rawNumber(node.consequent) ?? rawNumber(node.alternate);
      if (node.type === 'LogicalExpression') return rawNumber(node.left) ?? rawNumber(node.right);
      if (node.type === 'BinaryExpression') return rawNumber(node.left) ?? rawNumber(node.right);
      if (node.type === 'ChainExpression') return rawNumber(node.expression);
      if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') return null;
      const { name } = node.callee.property;
      const language = /^toLocale\w*String$/.test(name) && !node.arguments.length;
      return language || /^to(?:Fixed|Precision|Exponential)$/.test(name) ? node : rawNumber(node.callee.object);
    }
    /** Is this an amount of coins that no formatter has seen, or one that is cut before the eighth decimal? */
    function isBareAmount(node) {
      if (node.type === 'ChainExpression') return isBareAmount(node.expression);
      if (node.type === 'MemberExpression') return !node.computed && /(?:amount|balance)$/i.test(node.property.name);
      return false;
    }
    function checkNumber(value) {
      const raw = rawNumber(value);
      if (raw) report(raw, 'number', { value: sourceCode.getText(raw) });
      else if (isBareAmount(value)) report(value, 'coins', { value: sourceCode.getText(value) });
    }

    const texts = visitTexts((parts, node) => parts.forEach((part, index) => {
      if (!part.value) return;
      const template = node.type === 'TemplateLiteral';
      // A template may also build a path or a style; there the number needs a point.
      if (!template) checkNumber(part.value);
      const next = parts[index + 1];
      // `${share}%` is a width in CSS. The signs in messages belong to the catalogs, which check-languages reads.
      if (next?.text && !next.message && (/^\s+%/.test(next.text) || (!template && /^%/.test(next.text)))) {
        report(next.node, 'percent', { value: sourceCode.getText(part.value) });
      }
      if (next?.text && !next.message && /^ (?:s|min|h)(?![\p{L}\d])/u.test(next.text)) report(next.node, 'unit', { value: sourceCode.getText(part.value) });
    }));
    return {
      ...texts,
      Property(node) {
        if (TITLES.test(node.key.name) && node.value.type === 'TemplateLiteral') for (const part of partsOf(node.value)) if (part.value) checkNumber(part.value);
      },
      'CallExpression[callee.property.name="toFixed"]'(node) {
        const [decimals] = node.arguments;
        const { object } = node.callee;
        const name = object.type === 'MemberExpression' ? object.property.name : object.name;
        if (COINS.test(name ?? '') && decimals?.value > 0 && decimals.value < 8) report(node, 'coins', { value: sourceCode.getText(node) });
      },
      'CallExpression[callee.property.name=/^(?:replace|replaceAll|split|toUpperCase|toLowerCase|charAt)$/]'(node) {
        const { object } = node.callee;
        if (object.type === 'MemberExpression' && object.property.name === 'id' && /^(?:TemplateLiteral|JSXExpressionContainer|Property)$/.test(node.parent.type)) {
          report(node, 'id', { value: sourceCode.getText(node) });
        }
      },
    };
  },
};
