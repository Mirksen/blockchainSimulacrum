import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { t } from '../../i18n.js';
import { PHONE } from '../../hooks/media';
import { onResize } from '../../lib/onResize';
import { stopsFor } from '../../lib/tour';
import { canMove, scrollBehavior } from './motion';
import { tourMotion } from './tourMotion';
import './cardKit.css';
import './WorkbenchTour.css';

// The arrival tour of the workbench (lib/tour.js): one stop at a time, a ring around its
// region and a small card beside it that names the region once, then gets out of the way.
// Nothing is hidden or disabled meanwhile; the card is a non-modal dialog, so Tab keeps
// reaching the page. Regions are found by their `data-tour` attribute (Workbench.jsx); a
// missing region is skipped. Below 768 px the card docks to the bottom edge.
// `onEnd(reason)`: 'done' after the last stop, 'skip' for Skip tour or Escape, 'empty' when
// no region is left to show.

const EDGE = 8;
const GAP = 12;
const RING = 4;
// Frames in which the page comes no closer: somebody else moves it, or it was stopped.
const PATIENCE = 10;
const regionOf = id => document.querySelector(`[data-tour="${id}"]`);
const nextFrame = callback => (globalThis.requestAnimationFrame ? requestAnimationFrame(callback) : setTimeout(callback, 16));
const cancelFrame = frame => (globalThis.cancelAnimationFrame ? cancelAnimationFrame(frame) : clearTimeout(frame));
const clamp = (value, low, high) => Math.max(low, Math.min(value, high));

// Smoothly unless motion is reduced; on a phone to the top, above the docked card, unless the
// region already starts in the upper half. Returns whether that takes time.
function bring(region) {
  const phone = PHONE[1]();
  const { top } = region.getBoundingClientRect();
  if (phone && top >= 0 && top <= window.innerHeight / 2) return false;
  region.scrollIntoView?.({ block: phone ? 'start' : 'nearest', inline: 'nearest', behavior: scrollBehavior() });
  return canMove(region);
}

// How far the page still has to scroll until the region is where bring() takes it.
function wayTo(region) {
  const page = document.documentElement;
  const { scrollPaddingTop, scrollPaddingBottom } = getComputedStyle(page);
  const viewH = window.innerHeight;
  const box = region.getBoundingClientRect();
  const top = box.top - (parseFloat(scrollPaddingTop) || 0);
  const below = box.bottom - viewH + (parseFloat(scrollPaddingBottom) || 0);
  // `nearest`: the closer edge, and nothing while the region is in view or fills it.
  const way = PHONE[1]() ? top : Math.max(0, Math.min(top, below)) + Math.min(0, Math.max(top, below));
  return clamp(way, -window.scrollY, page.scrollHeight - viewH - window.scrollY);
}

// The card beside its region: below, above, right or left, whichever fits the viewport whole;
// otherwise over the visible part of the region, still inside the viewport. `side` tells which.
function cardPosition(region, width, height, viewW, viewH) {
  const left = clamp(region.left, EDGE, viewW - EDGE - width);
  const top = clamp(region.top, EDGE, viewH - EDGE - height);
  const candidates = [
    { top: region.bottom + GAP, left },
    { top: region.top - GAP - height, left },
    { top, left: region.right + GAP },
    { top, left: region.left - GAP - width }
  ];
  const fits = spot => spot.top >= EDGE && spot.top + height <= viewH - EDGE && spot.left >= EDGE && spot.left + width <= viewW - EDGE;
  const side = candidates.findIndex(fits);
  return { side, ...candidates[side] ?? {
    top: clamp(Math.max(region.top, 0) + GAP, EDGE, viewH - EDGE - height),
    left: clamp(region.right - GAP - width, EDGE, viewW - EDGE - width)
  } };
}

/** @param {{ tone?: import('../../lib/missions').Tone, onEnd: (reason: 'done' | 'skip' | 'empty') => void }} props */
export function WorkbenchTour({ tone = 'technical', onEnd }) {
  const stops = stopsFor(tone);
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [index, setIndex] = useState(0);
  const cardRef = useRef(null);
  const ringRef = useRef(null);
  // Whether bring() sent the page off, and where ring and card were at the stop before.
  const sent = useRef(false);
  const before = useRef(null);
  const end = useRef(onEnd);
  useLayoutEffect(() => { end.current = onEnd; });
  const docked = useSyncExternalStore(...PHONE);
  // The regions on the page right now, as their ids: the workbench renders them beside the tour.
  const subscribeRegions = useMemo(() => notify => {
    if (typeof MutationObserver !== 'function') return () => {};
    const observer = new MutationObserver(notify);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  const present = useSyncExternalStore(subscribeRegions, () => stops.filter(stop => regionOf(stop.id)).map(stop => stop.id).join(' '));
  const visible = stops.filter(stop => present.split(' ').includes(stop.id));
  const shown = stops.findIndex((stop, at) => at >= index && visible.includes(stop));
  const stop = stops[shown];
  const number = visible.indexOf(stop) + 1;
  const last = number === visible.length;

  // Nothing left to show from here on: the tour ends (checked on the page itself, which the
  // first render cannot see yet).
  useEffect(() => {
    if (shown >= 0) return;
    const remaining = stops.some((candidate, at) => at >= index && regionOf(candidate.id));
    if (!remaining) end.current?.(stops.some(candidate => regionOf(candidate.id)) ? 'done' : 'empty');
  }, [shown, index, stops]);

  // Each stop, and only a new stop: its region scrolled into view, focus on the card.
  const stopId = stop?.id;
  useLayoutEffect(() => {
    const region = stopId && regionOf(stopId);
    if (!region) return;
    sent.current = bring(region);
    cardRef.current?.focus({ preventScroll: true });
  }, [stopId]);

  // Ring and card follow their region through scrolling, resizing and layout changes. While the page
  // brings the region, they already stand where it will come to rest.
  useLayoutEffect(() => {
    const region = stopId && regionOf(stopId);
    const card = cardRef.current;
    const ring = ringRef.current;
    if (!region || !card || !ring) return undefined;
    const motion = tourMotion(ring, card);
    const from = before.current?.stop === stopId ? null : before.current;
    /** @type {ReturnType<typeof nextFrame>} */
    let frame = 0;
    /** @type {ReturnType<typeof nextFrame>} */
    let watching = 0;
    let coming = false;
    let side;
    const place = () => {
      const now = region.getBoundingClientRect();
      const way = coming ? wayTo(region) : 0;
      const rect = { top: now.top - way, bottom: now.bottom - way, left: now.left, right: now.right };
      const viewW = document.documentElement.clientWidth || window.innerWidth;
      const viewH = window.innerHeight;
      const top = Math.max(2, rect.top - RING);
      const left = Math.max(2, rect.left - RING);
      const width = Math.min(viewW - 2, rect.right + RING) - left;
      const height = Math.min(viewH - 2, rect.bottom + RING) - top;
      Object.assign(ring.style, { top: `${Math.round(top)}px`, left: `${Math.round(left)}px`,
        width: `${Math.max(0, Math.round(width))}px`, height: `${Math.max(0, Math.round(height))}px` });
      // A phone moves the page and not the ring, which waits until the region is there.
      ring.hidden = width <= 0 || height <= 0 || (docked && coming);
      if (docked) {
        Object.assign(card.style, { top: '', left: '' });
        return;
      }
      const spot = cardPosition(rect, card.offsetWidth, card.offsetHeight, viewW, viewH);
      // The other side of the region is a leap: on the way, the card starts again from where it is.
      const leap = spot.side !== side && motion.riding(card) && motion.spot(card);
      side = spot.side;
      Object.assign(card.style, { top: `${Math.round(spot.top)}px`, left: `${Math.round(spot.left)}px` });
      if (leap) motion.ride(card, leap);
    };
    const schedule = () => { cancelFrame(frame); frame = nextFrame(place); };
    let glows = Boolean(from);
    const appear = () => {
      motion.appear();
      if (glows) motion.glow();
      glows = false;
    };
    const watch = (last, idle) => {
      watching = nextFrame(() => {
        const way = Math.abs(wayTo(region));
        const waited = way < last ? 0 : idle + 1;
        if (way > 1 && waited < PATIENCE) { watch(way, waited); return; }
        const spots = [motion.spot(ring), motion.spot(card)];
        coming = false;
        place();
        if (docked) appear();
        // Stopped on the way: ring and card go to where the region is instead.
        else if (way > 1) { motion.ride(ring, spots[0]); motion.ride(card, spots[1]); }
      });
    };
    const follow = () => {
      if (sent.current && !coming && Math.abs(wayTo(region)) > 1) { coming = true; watch(Infinity, 0); }
      sent.current = false;
      place();
    };
    follow();
    if (from) {
      motion.read();
      if (!docked) { motion.ride(ring, from.ring); motion.ride(card, from.card); motion.glow(); }
      else if (!coming) appear();
    }
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    // Parts of the page that arrive late push the region: ring and card go along, and the region
    // comes back into view until the visitor moves the page.
    const own = new AbortController();
    for (const type of ['wheel', 'touchmove', 'keydown']) window.addEventListener(type, () => own.abort(), { signal: own.signal, passive: true });
    const stopSizes = onResize([region, card, document.body], () => { if (!own.signal.aborted) sent.current = bring(region); follow(); });
    return () => {
      before.current = { stop: stopId, ring: motion.spot(ring), card: motion.spot(card) };
      motion.stop();
      own.abort();
      cancelFrame(frame);
      cancelFrame(watching);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      stopSizes();
    };
  }, [stopId, docked]);

  // Escape skips the tour, unless it belongs to a dialog or the menu above it.
  useEffect(() => {
    const onKeyDown = event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (event.target instanceof Element && event.target.closest('dialog, [aria-modal="true"], .top-bar-menu')) return;
      end.current?.('skip');
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!stop) return null;
  const next = () => (last ? end.current?.('done') : setIndex(shown + 1));
  return (
    <>
      <div ref={ringRef} className="workbench-tour-ring" data-tour-ring={stop.id} aria-hidden="true" />
      <div ref={cardRef} className={`workbench-tour${docked ? ' is-docked' : ''}`} role="dialog" aria-modal="false"
        aria-labelledby={`${id}-title`} aria-describedby={`${id}-count ${id}-text`} tabIndex={-1} data-tour-stop={stop.id}>
        <p className="workbench-tour-count" id={`${id}-count`}>{t('Stop {number} of {total}', { number, total: visible.length })}</p>
        <h2 className="workbench-tour-title" id={`${id}-title`}>{stop.title}</h2>
        <p className="workbench-tour-text" id={`${id}-text`}>{stop.text}</p>
        <div className="workbench-tour-actions">
          <button type="button" className="card-kit-btn is-ghost" onClick={() => end.current?.('skip')}>{t('Skip tour')}</button>
          <button type="button" className="btn-primary" onClick={next}>{last ? t('Done') : t('Next')}</button>
        </div>
      </div>
    </>
  );
}
