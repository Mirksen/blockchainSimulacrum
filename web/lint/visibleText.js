/**
 * What a visitor reads, as the rules see it: the children of a JSX element, a
 * naming attribute, a message `t('… {n} …', { n })` or a template literal, cut
 * into a row of fixed texts and inserted values. A rule asks "which text stands
 * next to which value" and does not care how the sentence was written.
 */

/** Attributes whose value is read out or shown. */
export const NAMING = /^(?:title|alt|placeholder|label|aria-(?:label|description|valuetext))$/;

const isT = (node) => node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 't';

/** The text of a string that is fixed in the source, or null. */
export function fixedText(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked;
  if (node?.type === 'BinaryExpression' && node.operator === '+') {
    const [left, right] = [fixedText(node.left), fixedText(node.right)];
    return left === null || right === null ? null : left + right;
  }
  return null;
}

/** The message of a `t()` call with its `{slots}`, or null. */
export const messageOf = (node) => (isT(node) ? fixedText(node.arguments[0]) : null);

function messageParts(node) {
  const values = new Map((node.arguments[1]?.properties ?? [])
    .filter((property) => property.type === 'Property')
    .map((property) => [property.key.name ?? property.key.value, property.value]));
  return messageOf(node).split(/\{(\w+)\}/g).flatMap((part, index) => {
    if (index % 2) return [{ value: values.get(part) ?? node, node, message: true }];
    return part ? [{ text: part, node: node.arguments[0], message: true }] : [];
  });
}

/** Splits an expression that ends up in a text into fixed texts and values. */
export function partsOf(node) {
  if (!node || node.type === 'JSXEmptyExpression') return [];
  if (node.type === 'JSXText') return [{ text: node.value.replace(/\s*\n\s*/g, ''), node }].filter((part) => part.text);
  if (node.type === 'JSXExpressionContainer') return partsOf(node.expression);
  if (fixedText(node) !== null) return [{ text: fixedText(node), node }];
  if (messageOf(node) !== null) return messageParts(node);
  if (node.type === 'TemplateLiteral') {
    return node.quasis.flatMap((quasi, index) => [
      ...(quasi.value.cooked ? [{ text: quasi.value.cooked, node: quasi }] : []),
      ...(index < node.expressions.length ? [{ value: node.expressions[index], node }] : []),
    ]);
  }
  if (/^JSX(?:Element|Fragment)$/.test(node.type)) return [{ element: node, node }];
  return [{ value: node, node }];
}

/** Calls `check` with the parts of every visible text of a file. */
export const visitTexts = (check) => ({
  'JSXElement, JSXFragment': (node) => check(node.children.flatMap(partsOf), node),
  JSXAttribute(node) {
    if (NAMING.test(node.name.name) && node.value) check(partsOf(node.value), node);
  },
  CallExpression(node) {
    if (messageOf(node) !== null) check(partsOf(node), node);
  },
  TemplateLiteral: (node) => check(partsOf(node), node),
});

/** Reports each place once, although a message inside JSX is seen as both. */
export function reporter(context) {
  const seen = new Set();
  return (node, messageId, data = {}) => {
    const key = `${node.range[0]} ${messageId} ${JSON.stringify(data)}`;
    if (!seen.has(key)) context.report({ node, messageId, data });
    seen.add(key);
  };
}
