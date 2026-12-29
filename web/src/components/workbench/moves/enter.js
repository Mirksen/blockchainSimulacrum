/** How a view, a card or a mark comes to rest. */
export const settle = 'cubic-bezier(.22,.76,.22,1)';

/**
 * What a choice shows comes in from the side where the choice lies.
 * @param {Iterable<Element>} nodes
 * @param {number} side  -1 from the left, 1 from the right
 */
export function enterFrom(nodes, side, distance = 20) {
  return [...nodes].map(node => node.animate([
    { opacity: .25, transform: `translateX(${side * distance}px)` }, { opacity: 1, transform: 'none' }
  ], { duration: 250, easing: settle }));
}
