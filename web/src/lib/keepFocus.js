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

const visible = element => element.isConnected && element.getClientRects().length > 0 && element.checkVisibility?.({ visibilityProperty: true }) !== false;
const usable = element => visible(element) && !element.matches(':disabled') && !element.closest('[inert]');

/** Watches the page until the returned function is called. */
export function keepFocus({ content = () => document.querySelector('main') } = {}) {
  if (typeof MutationObserver !== 'function') return () => {};
  /** The focused element and, for each element around it, how many controls came before it there. */
  let last = null;
  let frame = 0;

  const remember = ({ target }) => {
    const around = [];
    for (let box = target.parentElement; box && box !== document.body; box = box.parentElement) {
      around.push({ box, before: [...box.querySelectorAll(CONTROL)].indexOf(target) });
    }
    last = { element: target, around };
  };
  const lost = () => last && (document.activeElement === document.body || document.activeElement === null) && !usable(last.element);

  function restore() {
    const { around } = last;
    last = null;
    // A dialog in front keeps the focus to itself.
    const front = document.querySelector('dialog[open]');
    const main = content();
    for (const { box, before } of around) {
      if (box === main || box.contains(main)) break;
      if (!visible(box) || (front && !front.contains(box))) continue;
      const controls = [...box.querySelectorAll(CONTROL)].filter(control => usable(control) && !control.matches(DANGER));
      if (controls.length) { controls[Math.min(Math.max(before, 0), controls.length - 1)].focus({ preventScroll: true }); return; }
    }
    if (!front) main?.focus({ preventScroll: true });
  }

  function check() {
    if (!lost()) return;
    cancelAnimationFrame(frame);
    let wait = FRAMES;
    const next = () => {
      if (!lost()) return;
      if (wait--) frame = requestAnimationFrame(next); else restore();
    };
    frame = requestAnimationFrame(next);
  }

  document.addEventListener('focusin', remember);
  const observer = new MutationObserver(check);
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'open', 'hidden', 'inert'] });
  return () => { cancelAnimationFrame(frame); observer.disconnect(); document.removeEventListener('focusin', remember); };
}
