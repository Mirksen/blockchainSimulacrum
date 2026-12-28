// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { onResize } from '../lib/onResize';

let resized;
let frames;
const frame = () => { const due = frames; frames = []; due.forEach(go => go()); };
const point = type => document.body.dispatchEvent(new Event(type, { bubbles: true }));

beforeEach(() => {
  frames = [];
  vi.stubGlobal('ResizeObserver', class { constructor(report) { resized = () => report([]); } observe() {} disconnect() {} });
  vi.stubGlobal('requestAnimationFrame', go => frames.push(go));
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => { point('pointerup'); vi.unstubAllGlobals(); });

it('follows a new size in the next frame', () => {
  const follow = vi.fn();
  onResize([document.body], follow);
  resized();
  expect(follow).not.toHaveBeenCalled();
  frame();
  expect(follow).toHaveBeenCalledOnce();
});

it.each(['pointerup', 'pointercancel', 'contextmenu', 'dragstart'])('moves nothing under a pressed pointer, and catches up once after %s', end => {
  const follow = vi.fn();
  onResize([document.body], follow);
  point('pointerdown');
  resized(); frame();
  resized(); frame();
  expect(follow).not.toHaveBeenCalled();
  point(end);
  expect(follow).not.toHaveBeenCalled(); // the click of this press is still to come
  frame();
  expect(follow).toHaveBeenCalledOnce();
});

it('forgets a size that nobody waits for any more', () => {
  const follow = vi.fn();
  const stop = onResize([document.body], follow);
  point('pointerdown');
  resized(); frame();
  stop();
  point('pointerup'); frame();
  expect(follow).not.toHaveBeenCalled();
});
