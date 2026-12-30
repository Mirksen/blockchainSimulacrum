// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HintLayer } from '../components/HintLayer';
import { HINTS, hint } from '../lib/hints';
import { BASICS_HINTS, hint as basicsHint } from '../lib/hints/basics';
import { setHelpMode } from '../lib/hints/helpMode';
import { DETAILS_HINTS } from '../lib/hints/details';
import { LAB_HINTS, hint as labHint } from '../lib/hints/labs';
import { POOL_HINTS, hint as poolHint } from '../lib/hints/pool';
import { SETTINGS_HINTS } from '../lib/hints/settings';
import { START_HINTS } from '../lib/hints/start';
import { STEPPED_HINTS, term } from '../lib/hints/stepped';
import { WORKBENCH_HINTS } from '../lib/hints/workbench';

// Every catalog: the first page's (HINTS) and those that ship with a lazily loaded view.
const CATALOGS = { WORKBENCH_HINTS, DETAILS_HINTS, BASICS_HINTS, LAB_HINTS, POOL_HINTS, SETTINGS_HINTS, START_HINTS, STEPPED_HINTS };

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); cleanup(); });

function Page() {
  return (
    <>
      <HintLayer />
      <button type="button" {...hint('next.back', 'Hal', false)}>Back Hal</button>
      <span tabIndex={0} {...term('block.nonce')}>Nonce</span>
      <button type="button">Plain</button>
    </>
  );
}
const backHal = () => screen.getByRole('button', { name: 'Back Hal' });

describe('HintLayer', () => {
  it('opens on mouse hover after a short delay and describes the element', () => {
    render(<Page />);
    fireEvent.pointerOver(backHal(), { pointerType: 'mouse' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    act(() => { vi.advanceTimersByTime(400); });
    const bubble = screen.getByRole('tooltip');
    expect(bubble.textContent).toContain('Back Hal');
    expect(bubble.textContent).toContain('nothing is at stake');
    expect(backHal().getAttribute('aria-describedby')).toBe(bubble.id);
  });

  it('closes when the pointer leaves and removes the description', () => {
    render(<Page />);
    fireEvent.pointerOver(backHal(), { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(400); });
    fireEvent.pointerOut(backHal(), { pointerType: 'mouse', relatedTarget: document.body });
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(backHal().hasAttribute('aria-describedby')).toBe(false);
  });

  it('never opens on a touch tap', () => {
    render(<Page />);
    fireEvent.pointerOver(backHal(), { pointerType: 'touch' });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('opens at once on keyboard focus and closes on Escape', () => {
    render(<Page />);
    act(() => { backHal().focus(); });
    expect(screen.getByRole('tooltip').textContent).toContain('Back Hal');
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('clears the hint on input so it cannot cover the next control', () => {
    render(<><HintLayer /><textarea data-hint="Type here" /></>);
    const field = screen.getByRole('textbox');
    act(() => field.focus());
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.input(field, { target: { value: 'H' } });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('a click closes the bubble and keeps it closed until the pointer leaves', () => {
    render(<Page />);
    fireEvent.pointerOver(backHal(), { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(400); });
    fireEvent.pointerDown(backHal(), { pointerType: 'mouse' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.pointerOver(backHal(), { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(400); });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('closes only for a scroll that moves its control, and waits again while one is still reported', () => {
    render(<><Page /><div data-testid="chain" /><div data-testid="dialog"><button type="button" data-hint="Seconds per block">Time</button></div></>);
    const time = screen.getByRole('button', { name: 'Time' });
    fireEvent.pointerOver(time, { pointerType: 'mouse' });
    // The chain behind a dialog follows its newest block by itself.
    act(() => { vi.advanceTimersByTime(200); });
    fireEvent.scroll(screen.getByTestId('chain'));
    act(() => { vi.advanceTimersByTime(200); });
    expect(screen.getByRole('tooltip').textContent).toContain('Seconds per block');
    fireEvent.scroll(screen.getByTestId('chain'));
    expect(screen.getByRole('tooltip')).toBeTruthy();
    // Late event of a scroll that ended before the bubble opened, then one that moves the control.
    fireEvent.scroll(screen.getByTestId('dialog'));
    expect(screen.getByRole('tooltip')).toBeTruthy();
    time.getBoundingClientRect = () => new DOMRect(40, 0, 80, 30);
    fireEvent.scroll(screen.getByTestId('dialog'));
    expect(screen.queryByRole('tooltip')).toBeNull();

    // The mouse rests on the control while the scroll that brought it there is still reported.
    fireEvent.pointerOut(time, { pointerType: 'mouse', relatedTarget: document.body });
    act(() => { vi.advanceTimersByTime(1000); });
    fireEvent.pointerOver(time, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(200); });
    fireEvent.scroll(screen.getByTestId('dialog'));
    act(() => { vi.advanceTimersByTime(200); });
    expect(screen.queryByRole('tooltip')).toBeNull();
    act(() => { vi.advanceTimersByTime(200); });
    expect(screen.getByRole('tooltip').textContent).toContain('Seconds per block');
  });

  it.each([
    ['more room below', 40, 200, 152],
    ['more room above', 120, 280, 8],
    ['a gap that just fits', 156, 280, 8],
  ])('stays inside a low window between two edges: %s', (_, from, to, top) => {
    const height = window.innerHeight;
    const size = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(138);
    try {
      window.innerHeight = 298;
      render(<Page />);
      backHal().getBoundingClientRect = () => new DOMRect(200, from, 100, to - from);
      fireEvent.keyDown(document.body, { key: 'Tab' });
      act(() => backHal().focus());
      expect(screen.getByRole('tooltip').style.top).toBe(`${top}px`);
    } finally {
      window.innerHeight = height;
      size.mockRestore();
    }
  });

  it('waits for mouse movement when a click moves another hint under the pointer', () => {
    render(<Page />);
    const point = { pointerType: 'mouse', clientX: 216, clientY: 82 };
    const next = screen.getByText('Nonce');
    fireEvent.pointerOver(backHal(), point);
    act(() => { vi.advanceTimersByTime(400); });
    fireEvent.pointerDown(backHal(), point);
    fireEvent.pointerOut(backHal(), { ...point, relatedTarget: next });
    fireEvent.pointerOver(next, point);
    fireEvent.pointerMove(next, point);
    act(() => { vi.advanceTimersByTime(600); });
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.pointerMove(next, { ...point, clientX: 220 });
    act(() => { vi.advanceTimersByTime(400); });
    expect(next.getAttribute('aria-describedby')).toBe(screen.getByRole('tooltip').id);
  });

  it('terms carry the dotted-underline marker, controls do not', () => {
    render(<Page />);
    expect(screen.getByText('Nonce').hasAttribute('data-hint-term')).toBe(true);
    expect(backHal().hasAttribute('data-hint-term')).toBe(false);
    expect(screen.getByRole('button', { name: 'Plain' }).hasAttribute('data-hint')).toBe(false);
  });
});

describe('hints catalog', () => {
  it('keeps a menu hint when the pointer returns to its control during the crossing delay', () => {
    render(<div className="top-bar-menu"><Page /></div>);
    fireEvent.pointerOver(backHal(), { pointerType: 'mouse' });
    act(() => vi.advanceTimersByTime(400));
    const bubble = screen.getByRole('tooltip');
    fireEvent.pointerOut(backHal(), { pointerType: 'mouse', relatedTarget: document.body });
    act(() => vi.advanceTimersByTime(100));
    fireEvent.pointerOver(backHal(), { pointerType: 'mouse', relatedTarget: document.body });
    act(() => vi.advanceTimersByTime(250));
    expect(screen.getByRole('tooltip')).toBe(bubble);
  });
  it('lets the pointer cross into the explaining bubble and dismisses it with Escape', () => {
    render(<Page />);
    fireEvent.pointerOver(backHal(), { pointerType: 'mouse' });
    act(() => vi.advanceTimersByTime(400));
    const bubble = screen.getByRole('tooltip');
    fireEvent.pointerOut(backHal(), { pointerType: 'mouse', relatedTarget: bubble });
    fireEvent.pointerOver(bubble, { pointerType: 'mouse', relatedTarget: backHal() });
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByRole('tooltip')).toBe(bubble);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('explains nothing that comes under a resting pointer, until the pointer moves on', () => {
    render(<><Page /><button type="button" {...hint('next.lower')}>Under it</button></>);
    const at = { pointerType: 'mouse', clientX: 100.5, clientY: 40.25 }, under = screen.getByRole('button', { name: 'Under it' });
    fireEvent.pointerOver(backHal(), at);
    fireEvent.pointerMove(backHal(), at);
    act(() => vi.advanceTimersByTime(400));
    fireEvent.keyDown(document, { key: 'Escape' });
    // The bubble is gone, so the browser finds another control there. A zoomed page rounds the place.
    fireEvent.pointerOver(under, { ...at, clientX: 100, clientY: 40 });
    act(() => vi.advanceTimersByTime(600));
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.pointerMove(backHal(), { ...at, clientX: 103 });
    act(() => vi.advanceTimersByTime(600));
    expect(screen.queryByRole('tooltip'), 'the same control stays quiet until the pointer has left it').toBeNull();
    fireEvent.pointerOver(under, { ...at, clientX: 120 });
    act(() => vi.advanceTimersByTime(600));
    expect(under.getAttribute('aria-describedby')).toBe(screen.getByRole('tooltip').id);
  });
  it('throws on an unknown key, so a typo fails its component test', () => {
    for (const lookup of [hint, basicsHint, labHint, poolHint]) expect(() => lookup('no.such-hint')).toThrow(/Unknown hint/);
    // A lazily loaded catalog knows only its own keys.
    expect(() => labHint('next.mine')).toThrow(/Unknown hint/);
    expect(() => poolHint('details.close')).toThrow(/Unknown hint/);
    expect(() => hint('details.txid')).toThrow(/Unknown hint/);
    expect(() => hint('pool.join')).toThrow(/Unknown hint/);
  });

  it('keeps every key in exactly one catalog', () => {
    const keys = Object.values(CATALOGS).flatMap(catalog => Object.keys(catalog));
    expect(new Set(keys).size).toBe(keys.length);
    expect(Object.keys(HINTS).sort()).toEqual(Object.keys(WORKBENCH_HINTS).sort());
  });

  it('every static entry has a text of at most 320 characters', () => {
    for (const [name, catalog] of Object.entries(CATALOGS)) {
      for (const [key, entry] of Object.entries(catalog)) {
        if (typeof entry === 'function') continue;
        expect(entry.text, `${name} ${key}`).toBeTruthy();
        expect(entry.text.length, `${name} ${key}`).toBeLessThanOrEqual(320);
      }
    }
  });
});

describe('HintLayer on touch screens', () => {
  afterEach(() => { act(() => setHelpMode(false)); delete document.elementsFromPoint; });
  const tap = node => { fireEvent.pointerDown(node, { pointerType: 'touch' }); fireEvent.click(node); };

  it('a tap on a term opens its bubble and a second tap closes it', () => {
    render(<Page />);
    const nonce = document.querySelector('[data-hint-term]');
    tap(nonce);
    expect(screen.getByRole('tooltip').textContent).toMatch(/nonce/i);
    tap(nonce);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('stays closed when a tap moves the focus, and opens again for the keyboard', () => {
    render(<Page />);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Plain' }), { pointerType: 'touch' });
    act(() => backHal().focus());
    expect(screen.queryByRole('tooltip')).toBeNull();
    act(() => backHal().blur());
    fireEvent.keyDown(document.body, { key: 'Tab' });
    act(() => backHal().focus());
    expect(screen.getByRole('tooltip').textContent).toContain('nothing is at stake');
  });

  it('explains nothing for the mouse that Safari reports where the last tap was', () => {
    render(<Page />);
    const at = { clientX: 60, clientY: 80 };
    act(() => setHelpMode(true));
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Done' }), { ...at, pointerType: 'touch' });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.pointerOver(backHal(), { ...at, pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(600); });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('a tap on a term inside a control stays a plain click', () => {
    const onClick = vi.fn();
    render(<><HintLayer /><button type="button" onClick={onClick}><span {...term('block.nonce')}>Nonce</span></button></>);
    tap(screen.getByText('Nonce'));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('explain mode shows the hint under the finger instead of acting, until Done', () => {
    const onClick = vi.fn();
    render(<><HintLayer /><button type="button" onClick={onClick} {...hint('next.back', 'Hal', false)}>Back Hal</button></>);
    act(() => setHelpMode(true));
    const layer = document.querySelector('.hint-help-catch');
    document.elementsFromPoint = () => [layer, backHal(), document.body];
    tap(layer);
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getByRole('tooltip').textContent).toContain('nothing is at stake');
    tap(layer);
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(document.querySelector('.hint-help-catch')).toBeNull();
    fireEvent.click(backHal());
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('explains keyboard and assistive activation without invoking the control', () => {
    const run = vi.fn();
    render(<><HintLayer /><button {...hint('nav.workbench')} onClick={run} onKeyDown={run}>Go</button></>);
    const button = screen.getByText('Go');
    act(() => setHelpMode(true));
    for (const key of ['m', 'Enter', ' ']) expect(fireEvent.keyDown(button, { key })).toBe(false);
    fireEvent.click(button);
    expect(screen.getByRole('tooltip').textContent).toContain('Panorama');
    expect(run).not.toHaveBeenCalled();
    fireEvent.keyDown(button, { key: 'Escape' });
    fireEvent.click(button);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('keeps room for the banner as tall as it is, only while explain mode is on', () => {
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(94);
    render(<HintLayer />);
    const room = () => document.documentElement.style.getPropertyValue('--banner-height');
    expect(room()).toBe('');
    act(() => setHelpMode(true));
    expect(room()).toBe('94px');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(room()).toBe('');
    height.mockRestore();
  });

  it('gives the focus back to what was explained when the keyboard presses Done', () => {
    render(<Page />);
    act(() => setHelpMode(true));
    act(() => backHal().focus());
    fireEvent.keyDown(backHal(), { key: 'Enter' });
    const done = screen.getByRole('button', { name: 'Done' });
    act(() => done.focus());
    fireEvent.click(done);
    expect(document.activeElement).toBe(backHal());
    expect(screen.queryByRole('tooltip')).toBeNull();
    // A tap does not move the focus at all.
    act(() => setHelpMode(true));
    expect(fireEvent.mouseDown(screen.getByRole('button', { name: 'Done' }))).toBe(false);
    expect(fireEvent.mouseDown(document.querySelector('.hint-help-catch'))).toBe(false);
  });

  it('a tap on the explain toggle in explain mode ends it, and so does Escape', () => {
    render(<><HintLayer /><button type="button" data-hint-help-toggle="" {...hint('menu.explain', true)}>Explain</button></>);
    act(() => setHelpMode(true));
    const layer = document.querySelector('.hint-help-catch');
    document.elementsFromPoint = () => [layer, screen.getByRole('button', { name: 'Explain' })];
    tap(layer);
    expect(document.querySelector('.hint-help-catch')).toBeNull();
    act(() => setHelpMode(true));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(document.querySelector('.hint-help-catch')).toBeNull();
  });
});

describe('HintLayer beside the folded menu', () => {
  const size = [window.innerWidth, window.innerHeight];
  const resize = (width, height) => Object.assign(window, { innerWidth: width, innerHeight: height });
  const Menu = () => <><Page /><div className="top-bar-menu"><button type="button" {...hint('menu.tour')}>Tour</button></div></>;
  const tour = () => screen.getByRole('button', { name: 'Tour' });
  beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); });
  afterEach(() => { act(() => setHelpMode(false)); delete Element.prototype.scrollIntoView; resize(...size); });

  it('stands below the menu without an arrow and stays when the focus scrolls the menu', () => {
    resize(390, 760);
    render(<Menu />);
    fireEvent.keyDown(document.body, { key: 'Tab' });
    act(() => tour().focus());
    const bubble = screen.getByRole('tooltip'), menu = document.querySelector('.top-bar-menu');
    expect([bubble.dataset.side, bubble.hasAttribute('data-astray')]).toEqual(['below', true]);
    expect(menu.style.getPropertyValue('--hint-room')).toMatch(/px$/);
    expect(document.querySelectorAll('.hint-layer')).toHaveLength(1);
    // The late event of the scroll that brought the entry into view, then a scroll that moves it.
    fireEvent.scroll(menu);
    expect(screen.getByRole('tooltip')).toBe(bubble);
    tour().getBoundingClientRect = () => new DOMRect(0, 40, 100, 40);
    fireEvent.scroll(menu);
    expect(screen.queryByRole('tooltip')).toBeNull();
    backHal().getBoundingClientRect = () => new DOMRect(100, 100, 100, 40);
    act(() => backHal().focus());
    expect(screen.getByRole('tooltip').hasAttribute('data-astray')).toBe(false);
  });

  it('does not come for an entry the mouse has left while the menu scrolls', () => {
    resize(390, 760);
    render(<Menu />);
    fireEvent.pointerOver(tour(), { pointerType: 'mouse' });
    fireEvent.pointerOut(tour(), { pointerType: 'mouse', relatedTarget: document.body });
    fireEvent.scroll(document.querySelector('.top-bar-menu'));
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('opens in a low window only on request', () => {
    resize(568, 320);
    render(<Menu />);
    act(() => tour().focus());
    expect(screen.queryByRole('tooltip')).toBeNull();
    act(() => setHelpMode(true));
    fireEvent.keyDown(tour(), { key: 'Enter' });
    expect(screen.getByRole('tooltip').textContent).toContain('Tour of the simulator');
  });
});
