/** Whether the browser shows the focus on `node`; true where it does not know the selector. */
export function focusVisible(/** @type {Element} */ node) {
  try { return node.matches(':focus-visible'); } catch { return true; }
}
