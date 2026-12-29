// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeButton } from '../components/ThemeButton';
import { loadMoves } from '../components/workbench/lateMotion';

let animate;
/** Every View Transition: `take()` is the browser that asks for the new page. */
let transitions = [];
let reduced = false;
const page = document.documentElement;
const button = () => screen.getByRole('button');

beforeEach(() => {
  transitions = [];
  reduced = false;
  animate = vi.fn();
  Element.prototype.animate = animate;
  vi.stubGlobal('matchMedia', query => ({ matches: reduced && query.includes('reduce') }));
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(100, 10, 44, 44));
  document.startViewTransition = update => {
    let ready, finished, skipped;
    const transition = {
      ready: new Promise((resolve, reject) => { ready = resolve; skipped = reject; }),
      finished: new Promise(resolve => { finished = resolve; }),
      take: async () => { await act(async () => { update(); transition.theme = page.dataset.theme; ready(); }); },
      end: async () => { await act(async () => finished()); },
      // As in the browser: a circle that never stood rejects.
      skipTransition: vi.fn(() => { skipped(new DOMException('skipped', 'AbortError')); finished(); })
    };
    transitions.push(transition);
    return transition;
  };
});
afterEach(async () => {
  for (const transition of transitions) await transition.end();
  cleanup();
  delete Element.prototype.animate;
  delete document.startViewTransition;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Page() {
  const [theme, setTheme] = useState('dark');
  useEffect(() => { page.dataset.theme = theme; }, [theme]);
  return <ThemeButton theme={theme} onTheme={setTheme} />;
}
async function open() {
  loadMoves();
  await vi.dynamicImportSettled();
  render(<Page />);
}

describe('light and dark', () => {
  it('change at once while the movement is not there yet', () => {
    render(<Page />);
    fireEvent.click(button());
    expect(page.dataset.theme).toBe('light');
    expect(transitions).toHaveLength(0);
  });

  it.each([
    ['without View Transitions', () => { delete document.startViewTransition; }],
    ['with reduced motion', () => { reduced = true; }],
    ['in a hidden tab', () => { vi.spyOn(document, 'hidden', 'get').mockReturnValue(true); }]
  ])('change at once %s', async (_, set) => {
    await open();
    set();
    fireEvent.click(button());
    expect(page.dataset.theme).toBe('light');
    expect(button().getAttribute('aria-label')).toBe('Switch to dark');
    expect(transitions).toHaveLength(0);
    expect(animate).not.toHaveBeenCalled();
  });

  it('spread from the button, with the new page complete before its picture is taken', async () => {
    await open();
    fireEvent.click(button());
    await transitions[0].take();
    expect(transitions[0].theme).toBe('light');
    const [old, circle] = animate.mock.calls;
    expect(old[1]).toEqual({ duration: 460, pseudoElement: '::view-transition-old(root)' });
    expect(circle[1]).toMatchObject({ duration: 460, pseudoElement: '::view-transition-new(root)' });
    expect(circle[0].clipPath[0]).toBe('circle(0px at 122px 32px)');
  });

  it.each([['pointer', () => fireEvent.pointerDown(page)], ['key', () => fireEvent.keyDown(page, { key: 'Tab' })]])(
    'stop spreading with a %s, before and after the picture', async (_, press) => {
      await open();
      fireEvent.click(button());
      await act(async () => press());
      expect(transitions[0].skipTransition).toHaveBeenCalledOnce();
      expect(page.dataset.theme).toBe('light');

      fireEvent.click(button());
      await transitions[1].take();
      press();
      expect(transitions[1].skipTransition).toHaveBeenCalledOnce();

      fireEvent.click(button());
      await transitions[2].take();
      await transitions[2].end();
      press();
      expect(transitions[2].skipTransition).not.toHaveBeenCalled();
      expect(page.dataset.theme).toBe('light');
    });

  it('do not tell the hints that the pointer left the button', async () => {
    await open();
    const left = vi.fn();
    document.addEventListener('pointerout', left);
    fireEvent.click(button());
    await transitions[0].take();
    fireEvent.pointerOut(button().firstElementChild);
    expect(left).not.toHaveBeenCalled();
    await transitions[0].end();
    fireEvent.pointerOut(button().firstElementChild);
    expect(left).toHaveBeenCalledOnce();
    document.removeEventListener('pointerout', left);
  });

  it('go there and back with two quick presses', async () => {
    await open();
    // Both before the browser asks for the new page.
    await act(async () => { button().click(); button().click(); });
    await transitions[1].take();
    expect(page.dataset.theme).toBe('dark');
    await transitions[1].end();

    // The second one during the circle: the browser gives it to the page and not to the button under it.
    fireEvent.click(button());
    await transitions[2].take();
    document.elementFromPoint = () => button().firstElementChild;
    fireEvent.pointerDown(page);
    fireEvent.click(page, { clientX: 122, clientY: 32 });
    delete document.elementFromPoint;
    await transitions[3].take();
    expect(page.dataset.theme).toBe('dark');
  });
});
