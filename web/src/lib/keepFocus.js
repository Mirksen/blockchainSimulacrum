/**
 * Keeps the place of whoever uses the keyboard or a screen reader. When the element with the focus
 * goes away (a note is closed, a button gives way to another, a list becomes a page), browsers drop
 * the focus to the start of the page. Here it goes to the control that took its place, or to the
 * content. A component that moves the focus itself comes first: this waits until it had its turn.
 */
const CONTROL = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary';
// Nobody deletes something by pressing Enter twice.
const DANGER = '.btn-danger, .is-danger';
const FRAMES = 3;

/** @type {(element: Element) => boolean} */
const visible = element => element.isConnected && element.getClientRects().length > 0 && element.checkVisibility?.({ visibilityProperty: true }) !== false;
/** @type {(element: Element) => boolean} */
const usable = element => visible(element) && !element.matches(':disabled') && !element.closest('[inert]');

/** The control or content this put the focus on, until the visitor does something with it.
 * @type {Element | null} */
let standIn = null;
/** Nobody chose what has the focus now, so a finished action may move it to its next step. */
export const focusIsFree = () => document.activeElement === document.body || document.activeElement === standIn;

/** Watches the page until the returned function is called. */
export function keepFocus({ content = () => document.querySelector('main') } = {}) {
  if (typeof MutationObserver !== 'function') return () => {};
  /**
   * The focused element and, for each element around it, how many controls came before it there.
   * @type {{ element: HTMLElement, around: { box: Element, before: number }[] } | null}
   */
  let last = null;
  let frame = 0;

  const remember = (/** @type {HTMLElement | null} */ target) => {
    if (!target || target === document.body) return;
    const around = [];
    for (let box = target.parentElement; box && box !== document.body; box = box.parentElement) {
      around.push({ box, before: [.../** @type {NodeListOf<Element>} */ (box.querySelectorAll(CONTROL))].indexOf(target) });
    }
    last = { element: target, around };
  };
  // A button that is switched off keeps the focus until the next frame, so look at the element first.
  const gone = () => last && !usable(last.element);
  const lost = () => last && (document.activeElement === document.body || document.activeElement === null);
  const stand = (/** @type {HTMLElement | null} */ element) => { element?.focus({ preventScroll: true }); standIn = element; };

  function restore() {
    if (!last) return;
    const { element, around } = last;
    // Switched off only for a moment: it is the same control again.
    if (usable(element)) { element.focus({ preventScroll: true }); return; }
    last = null;
    // A dialog in front keeps the focus to itself.
    const front = document.querySelector('dialog[open]');
    const main = content();
    for (const { box, before } of around) {
      if (box === main || box.contains(main)) break;
      if (!visible(box) || (front && !front.contains(box))) continue;
      const controls = [...box.querySelectorAll(CONTROL)].filter(control => usable(control) && !control.matches(DANGER));
      if (controls.length) return stand(controls[Math.min(Math.max(before, 0), controls.length - 1)]);
    }
    if (!front) stand(main);
  }

  function check() {
    if (!gone()) return;
    cancelAnimationFrame(frame);
    let wait = FRAMES;
    const next = () => {
      if (wait--) frame = requestAnimationFrame(next); else if (lost()) restore();
    };
    frame = requestAnimationFrame(next);
  }

  const chosen = () => { standIn = null; };
  const follow = (/** @type {FocusEvent} */ event) => { chosen(); remember(/** @type {HTMLElement | null} the focus is on an element */ (event.target)); };
  document.addEventListener('focusin', follow);
  for (const type of ['keydown', 'pointerdown']) document.addEventListener(type, chosen, true);
  // A dialog that opens with the page took the focus before this started.
  remember(/** @type {HTMLElement | null} */ (document.activeElement));
  const observer = new MutationObserver(check);
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'open', 'hidden', 'inert'] });
  return () => { cancelAnimationFrame(frame); observer.disconnect(); document.removeEventListener('focusin', follow);
    for (const type of ['keydown', 'pointerdown']) document.removeEventListener(type, chosen, true);
    chosen();
  };
}
