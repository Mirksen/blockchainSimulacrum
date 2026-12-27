/** Small questions about a JSX element that several rules ask. */
const opening = (element) => element.openingElement ?? element;

/** What an attribute is set to: a literal, an expression, the attribute itself if it stands alone, or null. */
export function attribute(element, name) {
  const found = opening(element).attributes.find((item) => item.type === 'JSXAttribute' && item.name.name === name);
  if (!found) return null;
  return found.value?.type === 'JSXExpressionContainer' ? found.value.expression : found.value ?? found;
}

/** The tag or component name, or null for `<a.b>`. */
export const tagOf = (element) => (opening(element).name.type === 'JSXIdentifier' ? opening(element).name.name : null);

/** Is the element kept from screen readers? */
export function isHidden(element) {
  const value = attribute(element, 'aria-hidden');
  return Boolean(value) && value.value !== false && value.value !== 'false';
}

/** Is a change inside the element read out? */
export const isLive = (element) => Boolean(attribute(element, 'aria-live'))
  || /^(?:alert|status|log)$/.test(attribute(element, 'role')?.value ?? '') || tagOf(element) === 'output';

/** The element around a node, up to the function that renders it. */
export function parentElement(node) {
  for (let parent = node.parent; parent; parent = parent.parent) if (parent.type === 'JSXElement') return parent;
  return null;
}
