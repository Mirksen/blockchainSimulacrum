// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { travel } from '../components/workbench/motion';
import { WorkbenchTour } from '../components/workbench/WorkbenchTour';

// jsdom has no layout and no animations. Regions lie where `places` says (left, top, width, height),
// ring and card where their inline style puts them, unless `midway` holds them in the middle of a ride.
let places, midway, phone, reduced, frames, moves;
const box = ([left, top, width, height]) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top });
const px = (node, ...keys) => keys.map(key => parseFloat(node.style[key]) || 0);
// The page draws one picture after the other.
const draw = (times = 1) => act(() => {
  for (let i = 0; i < times; i++) {
    const due = [...frames.values()];
    frames.clear();
    for (const callback of due) callback();
  }
});

beforeEach(() => {
  places = { chain: [100, 60, 600, 200], block: [300, 300, 400, 300], next: [100, 80, 300, 400] };
  midway = {};
  phone = false;
  reduced = false;
  frames = new Map();
  moves = [];
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', callback => { frames.set(++id, callback); return id; });
  vi.stubGlobal('cancelAnimationFrame', frame => frames.delete(frame));
  vi.stubGlobal('matchMedia', query => ({ matches: query.includes('reduce') ? reduced : phone, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(5000);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
    if (this.dataset.tour) return box(places[this.dataset.tour]);
    if (this.matches('.workbench-tour-ring')) return box(this.hidden ? [0, 0, 0, 0] : midway.ring ?? px(this, 'left', 'top', 'width', 'height'));
    if (this.matches('.workbench-tour')) return box(midway.card ?? [...px(this, 'left', 'top'), 320, 180]);
    return box([0, 0, 0, 0]);
  });
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.animate = function (keyframes, timing) {
    const move = { target: this, keyframes, timing, playState: 'running', cancel() { move.playState = 'idle'; } };
    moves.push(move);
    return move;
  };
});
afterEach(() => {
  cleanup();
  delete Element.prototype.scrollIntoView;
  delete Element.prototype.animate;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Page({ onEnd }) {
  const [open, setOpen] = useState(true);
  return <>
    {Object.keys(places).map(id => <section key={id} data-tour={id} />)}
    {open && <WorkbenchTour onEnd={reason => { onEnd(reason); setOpen(false); }} />}
  </>;
}
const start = () => {
  const onEnd = vi.fn();
  render(<Page onEnd={onEnd} />);
  return onEnd;
};
const press = name => fireEvent.click(screen.getByRole('button', { name }));
const ring = () => document.querySelector('.workbench-tour-ring');
const card = () => screen.getByRole('dialog');
const placeOf = ({ style }) => [style.left, style.top, style.width, style.height];
const ridesOf = node => moves.filter(({ target, keyframes }) => target === node && 'left' in keyframes[0]);

describe('the way from stop to stop', () => {
  it('starts without a ride, and takes ring and card along with the next stop', () => {
    start();
    expect(moves).toEqual([]);
    expect(placeOf(ring())).toEqual(['96px', '56px', '608px', '208px']);
    const { left, top } = card().style;
    press('Next');
    // The place is the final one at once; only the picture starts at the old one, and goes to
    // wherever the place is by then.
    expect(placeOf(ring())).toEqual(['296px', '296px', '408px', '308px']);
    const [ride] = ridesOf(ring());
    expect(ride.keyframes).toEqual([{ left: '96px', top: '56px', width: '608px', height: '208px', boxShadow: expect.any(String) }, {}]);
    expect(ride.timing).toEqual({ duration: 430, easing: travel });
    expect(ridesOf(card()).map(({ keyframes }) => keyframes)).toEqual([[{ left, top }, {}]]);
    expect(document.activeElement).toBe(card());
  });

  it('brings the words in one after the other and lets the ring glow once', () => {
    start();
    press('Next');
    const words = moves.filter(({ target }) => target.parentElement === card());
    expect(words.map(({ target, timing }) => [target.className, timing.delay, timing.duration])).toEqual([
      ['workbench-tour-count', 30, 170], ['workbench-tour-title', 65, 170], ['workbench-tour-text', 100, 170]
    ]);
    expect(moves.filter(({ target, keyframes }) => target === ring() && keyframes[1].boxShadow)).toHaveLength(1);
  });

  it('goes on from where ring and card are when the next press comes early', () => {
    start();
    press('Next');
    const early = [...moves];
    midway = { ring: [150, 120, 550, 240], card: [210, 222, 320, 180] };
    press('Next');
    expect(early.every(({ playState }) => playState === 'idle')).toBe(true);
    expect(ridesOf(ring())).toHaveLength(2);
    expect(ridesOf(ring())[1].keyframes[0]).toMatchObject({ left: '150px', top: '120px', width: '550px', height: '240px' });
    expect(ridesOf(card())[1].keyframes[0]).toEqual({ left: '210px', top: '222px' });
    expect(placeOf(ring())).toEqual(['96px', '76px', '308px', '408px']);
  });

  it('aims at the place where the page brings the region', () => {
    places.block = [300, 1268, 400, 300];
    start();
    press('Next');
    // 800 px further down: the page aligns the lower edge with that of the window (768 px).
    const goal = ['296px', '464px', '408px', '302px'];
    expect(placeOf(ring())).toEqual(goal);
    const { left, top } = card().style;
    for (const y of [1200, 900, 500, 468]) {
      places.block[1] = y;
      fireEvent.scroll(window);
      draw();
      expect(placeOf(ring())).toEqual(goal);
      expect([card().style.left, card().style.top]).toEqual([left, top]);
    }
    expect(ridesOf(ring())).toHaveLength(1);
    // From now on they follow the region again.
    places.block[1] = 400;
    fireEvent.scroll(window);
    draw();
    expect(ring().style.top).toBe('396px');
  });

  it('lets the card start again from where it is when it changes to the other side on the way', () => {
    start();
    press('Next');
    expect(card().style.top).toBe('612px');
    midway = { card: [200, 450, 320, 180] };
    // The visitor scrolls: there is no more room below the region.
    places.block[1] = 480;
    fireEvent.scroll(window);
    draw();
    expect(card().style.top).toBe('468px');
    expect(ridesOf(card())).toHaveLength(2);
    expect(ridesOf(card())[1].keyframes).toEqual([{ left: '200px', top: '450px' }, {}]);
    expect(ridesOf(ring())).toHaveLength(1);
  });

  it('goes to where the region is when the page is stopped on the way', () => {
    places.block = [300, 1268, 400, 300];
    start();
    press('Next');
    places.block[1] = 600;
    midway = { ring: [280, 400, 420, 290], card: [300, 250, 320, 180] };
    draw(20);
    expect(placeOf(ring())).toEqual(['296px', '596px', '408px', '170px']);
    expect(ridesOf(ring()).at(-1).keyframes[0]).toMatchObject({ left: '280px', top: '400px' });
    expect(ridesOf(card()).at(-1).keyframes[0]).toEqual({ left: '300px', top: '250px' });
    expect(frames.size).toBe(0);
  });
});

describe('on a phone', () => {
  beforeEach(() => { phone = true; });

  it('the ring appears at its place once the page is there, and the card stays', () => {
    places.block = [8, 1500, 374, 700];
    start();
    press('Next');
    expect(ring().hidden).toBe(true);
    places.block[1] = 700;
    fireEvent.scroll(window);
    draw();
    expect(ring().hidden).toBe(true);
    expect(moves.some(({ target }) => target === ring())).toBe(false);
    places.block[1] = 0;
    draw();
    expect(ring().hidden).toBe(false);
    const [appears, glows] = moves.filter(({ target }) => target === ring());
    expect(appears.keyframes[0]).toEqual({ opacity: 0, transform: 'scale(1.025)' });
    expect(appears.timing).toMatchObject({ duration: 260, delay: 60, fill: 'backwards' });
    expect(glows.keyframes[1].boxShadow).toContain('var(--coach)');
    expect([...ridesOf(ring()), ...ridesOf(card())]).toEqual([]);
    expect(moves.filter(({ target }) => target === card())).toEqual([]);
    expect([card().style.left, card().style.top]).toEqual(['', '']);
  });

  it('the ring appears at once when the region is in the upper half already', () => {
    start();
    press('Next');
    expect(ring().hidden).toBe(false);
    expect(moves.filter(({ target }) => target === ring())).toHaveLength(2);
    expect(frames.size).toBe(0);
  });
});

describe('without a movement', () => {
  const walk = () => { press('Next'); press('Next'); press('Done'); };

  it('nothing starts without a size', () => {
    vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(() => box([0, 0, 0, 0]));
    const onEnd = start();
    walk();
    expect(moves).toEqual([]);
    expect(onEnd.mock.calls).toEqual([['done']]);
  });

  it('reduced motion keeps the places', () => {
    reduced = true;
    start();
    press('Next');
    expect(placeOf(ring())).toEqual(['296px', '296px', '408px', '308px']);
    press('Next');
    expect(moves).toEqual([]);
    expect(frames.size).toBe(0);
  });
});

describe('the end on the way', () => {
  for (const [name, end, reason] of [
    ['Done', () => { press('Next'); press('Done'); }, 'done'],
    ['Skip tour', () => press('Skip tour'), 'skip'],
    ['Escape', () => fireEvent.keyDown(document.body, { key: 'Escape' }), 'skip']
  ]) it(`${name} leaves nothing behind`, () => {
    places.block = [300, 1268, 400, 300];
    const onEnd = start();
    press('Next');
    expect(frames.size).toBe(1);
    end();
    expect(onEnd.mock.calls).toEqual([[reason]]);
    expect(moves.length).toBeGreaterThan(0);
    expect(moves.every(({ playState }) => playState === 'idle')).toBe(true);
    expect(frames.size).toBe(0);
    expect(document.querySelector('.workbench-tour, .workbench-tour-ring')).toBeNull();
  });
});
