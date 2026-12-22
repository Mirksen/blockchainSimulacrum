// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SealedPagesScene } from '../components/basics/scenes/SealedPagesScene';
import { createPages, repairPages } from '../lib/sealedPages';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const click = name => fireEvent.click(screen.getByRole('button', { name }));
const edit = (index, value) => fireEvent.change(screen.getByLabelText(`Page ${index} text`), { target: { value } });
const chain = () => within(screen.getByRole('region', { name: 'Page seals' }));
const stamps = () => chain().getAllByRole('listitem').map(item => item.dataset.seal);
const advance = () => act(() => vi.advanceTimersToNextTimer());

describe('seal picture', () => {
  it('shows the old seal while editing and replays only the affected suffix once', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', query => ({ matches: query.includes('no-preference') }));
    const events = vi.fn();
    render(<SealedPagesScene head={() => null} onEvent={events} />);
    const initial = stamps();
    edit(2, 'Edited middle');
    expect(stamps()).toEqual(initial);
    expect(chain().getAllByText('Seal no longer fits')).toHaveLength(1);
    expect(chain().getAllByText('Earlier page broken')).toHaveLength(1);
    click('Re-seal');
    expect(stamps()).toEqual(initial);
    advance();
    expect(stamps()[0]).toBe(initial[0]);
    expect(stamps()[1]).not.toBe(initial[1]);
    expect(stamps()[2]).toBe(initial[2]);
    expect(chain().getByText('Old link')).toBeTruthy();
    const rows = [...document.querySelectorAll('.basics-page .basics-seal:last-child code')];
    expect(rows.map(row => row.title)).toEqual(stamps());
    expect(screen.getByText('Does not match the seal of page 2')).toBeTruthy();
    click('Pause');
    act(() => vi.advanceTimersByTime(5000));
    expect(stamps()[2]).toBe(initial[2]);
    click('Slow motion');
    click('Resume');
    advance();
    expect(stamps()[2]).not.toBe(initial[2]);
    const final = stamps();
    click('Replay');
    expect(stamps()).toEqual(initial);
    fireEvent.change(screen.getByRole('slider'), { target: { value: '1' } });
    expect(stamps()).toEqual([initial[0], final[1], initial[2]]);
    expect(events).toHaveBeenCalledTimes(2);
    edit(3, 'Another edit');
    expect(stamps()).toEqual(final);
    expect(screen.queryByRole('slider')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps final seals with reduced motion and compares costs against the last committed texts', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const events = vi.fn();
    render(<SealedPagesScene head={() => null} onEvent={events} />);
    edit(1, 'First revision');
    click('Re-seal');
    edit(3, 'Last revision');
    click('Re-seal');
    const final = stamps();
    expect(chain().getAllByText('Re-sealed')).toHaveLength(1);
    expect(chain().getByRole('slider').value).toBe('1');
    const old = createPages(2);
    old[0].text = 'First revision';
    const rebuilt = repairPages(old, 2).pages;
    rebuilt[2].text = 'Last revision';
    const expected = repairPages(rebuilt, 2);
    click('2 zeros');
    const counts = Array.from(document.querySelectorAll('.seal-work-row b'), el => el.textContent);
    expect(counts).toEqual(expected.hashes.map(n => n.toLocaleString('en-US')));
    expect(stamps()).toEqual(final);
    expect(screen.getByRole('radio', { name: 'off' }).checked).toBe(true);
    expect(events).toHaveBeenCalledTimes(4);
    click('Replay');
    expect(chain().getByRole('slider').value).toBe('0');
    click('Next step');
    expect(chain().getByRole('slider').value).toBe('1');
    click('Re-seal');
    expect(screen.queryByRole('region', { name: 'Work to re-seal' })).toBeNull();
    expect(screen.queryByRole('slider')).toBeNull();
  });
});
