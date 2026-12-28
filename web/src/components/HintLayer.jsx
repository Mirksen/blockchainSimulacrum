import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { locale, t } from '../i18n.js';
import { focusVisible } from '../lib/focusVisible';
import { setHelpMode, useHelpMode } from '../lib/hints/helpMode';
import './HintLayer.css';

// One explaining bubble for the whole app (web/DESIGN.md, "Hints"). Any element with a
// `data-hint` (and optionally `data-hint-title`) gets it on mouse hover and on keyboard
// focus; the texts live in src/lib/hints/ and reach the elements through `hint(key)`.
// Touch has no hover, so there a tap on a control stays a plain click. Instead:
// - a tap on a term (`term()`, dotted underline) that is not itself a control opens its
//   bubble, and a second tap closes it;
// - in explain mode (the "?" in the top bar, lib/hints/helpMode.js) a transparent layer
//   catches every tap and shows the hint of whatever lies under the finger, so nothing
//   acts until the learner taps Done.
// Escape, typing, a click, scrolling and resizing close the bubble. While it shows, the element is
// described by it for screen readers.
//
// The bubble sits in the top layer (popover="manual") where the browser supports it, so it
// also shows above open modal dialogs.

const SHOW_DELAY = 350;
// After one bubble closed, the next one opens without delay for a short while.
const WARM_MS = 500;
const GAP = 10;
const EDGE = 8;

const targetOf = node => (node instanceof Element ? node.closest('[data-hint]') : null);
// A tap on these acts, so a term inside one does not open on touch.
const ACTIVE = 'a[href], button, input, select, textarea, summary, label, [role="button"], [role="link"], [tabindex]:not([tabindex="-1"], [data-hint-term])';
function tappableTerm(node) {
  const term = node instanceof Element ? node.closest('[data-hint-term]') : null;
  return term && !node.closest(ACTIVE) ? term : null;
}
// The element under a tap in explain mode, below the catching layer and the banner.
function hintUnder(x, y) {
  const stack = typeof document.elementsFromPoint === 'function' ? document.elementsFromPoint(x, y) : [];
  const node = stack.find(element => !element.closest('[data-hint-help-ui]'));
  return node ? targetOf(node) : null;
}
const supportsPopover = () => typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.showPopover === 'function';
function addToken(node, attr, token) {
  const tokens = (node.getAttribute(attr) ?? '').split(/\s+/).filter(Boolean);
  if (!tokens.includes(token)) node.setAttribute(attr, [...tokens, token].join(' '));
}
function removeToken(node, attr, token) {
  const tokens = (node.getAttribute(attr) ?? '').split(/\s+/).filter(item => item && item !== token);
  if (tokens.length) node.setAttribute(attr, tokens.join(' '));
  else node.removeAttribute(attr);
}

export function HintLayer() {
  const id = `hint-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [shown, setShown] = useState(null);
  const [missing, setMissing] = useState(false);
  const bubbleRef = useRef(null);
  const state = useRef({ target: null, timer: null, warmUntil: 0, suppressed: null, downShown: null, touchTerm: null, touched: false });
  const explaining = useHelpMode();

  const hide = useCallback(() => {
    const s = state.current;
    clearTimeout(s.timer);
    s.timer = null;
    if (s.target) {
      removeToken(s.target, 'aria-describedby', id);
      s.target = null;
      s.warmUntil = Date.now() + WARM_MS;
    }
    setMissing(false);
    setShown(null);
  }, [id]);

  const show = useCallback(target => {
    const s = state.current;
    clearTimeout(s.timer);
    s.timer = null;
    const text = target.getAttribute('data-hint');
    if (!text || !target.isConnected) return;
    if (s.target && s.target !== target) removeToken(s.target, 'aria-describedby', id);
    s.target = target;
    addToken(target, 'aria-describedby', id);
    setMissing(false);
    setShown({ target, title: target.getAttribute('data-hint-title') || '', text, language: locale() });
  }, [id]);

  useEffect(() => {
    const s = state.current;
    const schedule = target => {
      clearTimeout(s.timer);
      if (Date.now() < s.warmUntil) { show(target); return; }
      s.timer = setTimeout(() => show(target), SHOW_DELAY);
    };
    // Typing, a click, a panel that collapses or a bubble that closes can bring another control under a
    // stationary mouse. Only a mouse that moves asks for an explanation. A zoomed page counts parts of a pixel.
    let rest = null, passed = false;
    const rests = event => rest && Math.abs(event.clientX - rest.x) < 1 && Math.abs(event.clientY - rest.y) < 1;
    const remember = event => { if (event.pointerType !== 'touch') rest = { x: event.clientX, y: event.clientY }; };
    const onPointerOver = event => {
      if (event.pointerType === 'touch') return;
      passed = Boolean(rests(event));
      if (passed) return;
      if (bubbleRef.current?.contains(event.target)) { clearTimeout(s.timer); s.timer = null; return; }
      const target = targetOf(event.target);
      if (target && target === s.target) { clearTimeout(s.timer); s.timer = null; return; }
      if (!target || target === s.suppressed) return;
      schedule(target);
    };
    const onPointerMove = event => {
      if (passed && !event.buttons) onPointerOver(event);
      if (!passed) remember(event);
    };
    const onPointerOut = event => {
      if (event.pointerType === 'touch') return;
      const bubble = bubbleRef.current;
      if (bubble?.contains(event.relatedTarget)) return;
      if (bubble?.contains(event.target)) {
        if (!s.target?.contains(event.relatedTarget)) hide();
        return;
      }
      const from = targetOf(event.target);
      if (!from || from.contains(event.relatedTarget)) return;
      if (from === s.suppressed) s.suppressed = null;
      if (from === s.target || !s.target) {
        if (from.closest('.top-bar-menu')) { clearTimeout(s.timer); s.timer = setTimeout(hide, 200); }
        else hide();
      }
    };
    const onFocusIn = event => {
      const target = targetOf(event.target);
      // Safari marks the button a closing or opening dialog focuses as focus-visible after a tap.
      if (target && target !== s.target && !s.touched && focusVisible(event.target)) show(target);
    };
    const onFocusOut = event => {
      const from = targetOf(event.target);
      if (from && from === s.target && !from.contains(event.relatedTarget)) hide();
    };
    const onPointerDown = event => {
      s.touched = event.pointerType === 'touch';
      remember(event);
      const target = targetOf(event.target);
      if (target) s.suppressed = target;
      // What showed before this tap, so a second tap on the same thing closes it.
      s.downShown = s.target;
      s.touchTerm = event.pointerType === 'touch' ? tappableTerm(event.target) : null;
      if (s.target || s.timer) hide();
    };
    const onClick = event => {
      const term = s.touchTerm;
      s.touchTerm = null;
      if (term && term.contains(event.target) && term !== s.downShown) show(term);
    };
    const onKeyDown = event => {
      s.touched = false;
      if (event.key !== 'Escape' || explaining) return;
      s.suppressed = s.target ?? s.suppressed;
      if (s.target || s.timer) hide();
      else setHelpMode(false);
    };
    const onMove = () => { if (s.target || s.timer) hide(); };
    document.addEventListener('pointerover', onPointerOver);
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerout', onPointerOut);
    document.addEventListener('input', onMove);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      clearTimeout(s.timer);
      document.removeEventListener('pointerover', onPointerOver);
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerout', onPointerOut);
      document.removeEventListener('input', onMove);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [show, hide, explaining]);

  // The pointer shield does not catch keyboard or assistive activation.
  // Leave navigation by Tab and the two exit buttons available.
  useEffect(() => {
    if (!explaining) return;
    function explain(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        hide();
        setHelpMode(false);
        return;
      }
      if (event.target.closest?.('[data-hint-help-ui], [data-hint-help-toggle]')) return;
      if (event.type === 'keydown') {
        if (event.key === 'Tab' || event.metaKey || event.ctrlKey || event.altKey) return;
        if (!event.target.closest?.(ACTIVE) && !['m', 'M'].includes(event.key)) return;
      }
      event.preventDefault();
      event.stopPropagation();
      const target = targetOf(event.target);
      if (target) show(target);
      else { hide(); setMissing(true); }
    }
    const events = ['keydown', 'click', 'beforeinput'];
    for (const type of events) document.addEventListener(type, explain, true);
    return () => {
      for (const type of events) document.removeEventListener(type, explain, true);
    };
  }, [explaining, hide, show]);

  // A re-render can remove the target or translate its hint while the bubble is open.
  useEffect(() => {
    if (!shown || typeof MutationObserver !== 'function') return undefined;
    const { target } = shown;
    const observer = new MutationObserver(() => {
      if (state.current.target !== target) return;
      if (!target.isConnected || !target.getAttribute('data-hint')) hide();
      else if (shown.language !== locale()) show(target);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    observer.observe(target, { attributeFilter: ['data-hint', 'data-hint-title'] });
    return () => observer.disconnect();
  }, [shown, hide, show]);

  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    if (!shown || !bubble) return;
    if (supportsPopover() && !bubble.matches(':popover-open')) {
      try { bubble.showPopover(); } catch { /* not connected or already shown */ }
    }
    const rect = shown.target.getBoundingClientRect();
    const width = bubble.offsetWidth;
    const height = bubble.offsetHeight;
    const viewW = document.documentElement.clientWidth || window.innerWidth;
    const viewH = document.querySelector('.hint-help-banner')?.getBoundingClientRect().top || window.innerHeight;
    // Leave the byte counts below the header visible while explaining their sum.
    const preferAbove = shown.target.matches('.header-bytes-heading');
    const below = rect.top - GAP - height < EDGE || (!preferAbove && rect.bottom + GAP + height <= viewH - EDGE);
    let top = below ? rect.bottom + GAP : rect.top - GAP - height;
    const center = rect.left + rect.width / 2;
    // Chain hints must leave the adjacent mission rail clickable after it collapses.
    const band = shown.target.closest('.chain-band')?.getBoundingClientRect();
    const minLeft = band && band.left + width <= viewW - EDGE ? Math.max(EDGE, band.left) : EDGE;
    let left = Math.max(minLeft, Math.min(center - width / 2, viewW - EDGE - width));
    let side = below ? 'below' : 'above';
    // A menu explanation must leave the other actions clickable. On narrow
    // screens it sits below the menu; on a desktop it sits beside it.
    const menu = shown.target.closest('.top-bar-menu')?.getBoundingClientRect();
    if (menu) {
      if (menu.left - GAP - width >= EDGE) {
        left = menu.left - GAP - width;
        top = Math.max(EDGE, Math.min(rect.top, viewH - EDGE - height));
        side = 'left';
      } else if (menu.bottom + GAP + height <= viewH - EDGE) {
        top = menu.bottom + GAP;
        side = 'below';
      } else if (menu.top - GAP - height >= EDGE) {
        top = menu.top - GAP - height;
        side = 'above';
      }
      // When neither fits, keep the position relative to the focused item.
      // Pinning the hint to the viewport top would cover the first links.
    }
    // The usage notice floats over the page and waits for an answer: a bubble that would lie on it goes elsewhere.
    const notice = document.querySelector('.usage-consent')?.getBoundingClientRect();
    const onNotice = (x, y) => notice && x < notice.right && x + width > notice.left && y < notice.bottom && y + height > notice.top;
    if (!menu && onNotice(left, top)) {
      const other = below ? rect.top - GAP - height : rect.bottom + GAP;
      if (other >= EDGE && other + height <= viewH - EDGE && !onNotice(left, other)) {
        top = other;
        side = below ? 'above' : 'below';
      } else if (notice.right + GAP <= rect.right && notice.right + GAP + width <= viewW - EDGE) left = notice.right + GAP;
      else if (notice.left - GAP - width >= minLeft && notice.left - GAP >= rect.left) left = notice.left - GAP - width;
    }
    bubble.style.top = `${Math.round(top)}px`;
    bubble.style.left = `${Math.round(left)}px`;
    bubble.style.setProperty('--hint-arrow', `${Math.round(Math.max(12, Math.min(center - left, width - 12)))}px`);
    bubble.dataset.side = side;
  }, [shown]);

  // Every way out of explain mode starts with a tap (which closes the bubble) or Escape.
  const onExplainTap = event => {
    const target = hintUnder(event.clientX, event.clientY);
    if (target?.hasAttribute('data-hint-help-toggle')) setHelpMode(false);
    else if (!target) setMissing(true);
    else if (target !== state.current.downShown) show(target);
  };

  return (
    <>
      {explaining && (
        <>
          <div className="hint-help-catch" data-hint-help-ui="" aria-hidden="true" onClick={onExplainTap} />
          <div className="hint-help-banner" data-hint-help-ui="" role="status">
            <span><b>{t('Explain mode.')}</b> {missing ? t('No explanation here. Try another item.') : t('Tap anything to see what it means.')}</span>
            <button type="button" className="btn btn-emphasized" onClick={() => setHelpMode(false)}>{t('Done')}</button>
          </div>
        </>
      )}
      {shown && (
        <div ref={bubbleRef} id={id} className="hint-layer" role="tooltip" popover={supportsPopover() ? 'manual' : undefined}>
          {shown.title && <b className="hint-layer-title">{shown.title}</b>}
          <span className="hint-layer-text">{shown.text}</span>
        </div>
      )}
    </>
  );
}

export default HintLayer;
