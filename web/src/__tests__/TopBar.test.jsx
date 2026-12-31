// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TopBar } from '../components/workbench/TopBar';
import { setHelpMode } from '../lib/hints/helpMode';

afterEach(cleanup);

const renderBar = (props = {}) => {
  const handlers = {
    onNavigate: vi.fn(), onTheme: vi.fn(), onMuted: vi.fn(), onReset: vi.fn(), onOpenSettings: vi.fn(), onOpenStart: vi.fn(), onWelcome: vi.fn(),
  };
  const utils = render(<TopBar view="workbench" coinName="testCoin" theme="dark" muted={false} {...handlers} {...props} />);
  return { ...utils, ...handlers };
};
const more = () => screen.getByRole('button', { name: 'More' });

describe('navigation', () => {
  it.each([true, false])('uses the brand as a native home link, compact=%s', compact => {
    const { onNavigate } = renderBar({ view: 'basics', compact });
    const home = screen.getByRole('link', { name: 'proofofwork.fyi home' });
    expect(home.getAttribute('href')).toBe('#/');
    expect(home.querySelector('img')).toBeTruthy();
    fireEvent.click(home.querySelector('img'));
    expect(onNavigate).toHaveBeenCalledWith('workbench');
    fireEvent.click(home, { metaKey: true });
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('marks the current view with aria-current and hands clicks to onNavigate', () => {
    const { onNavigate } = renderBar({ view: 'chain-lab' });
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const links = within(nav).getAllByRole('link');
    expect(links.map(link => link.textContent)).toEqual(['Basics', 'Panorama', 'Hash lab', 'Chain lab', 'Leaderboard']);
    expect(within(nav).getByRole('link', { name: 'Chain lab' }).getAttribute('aria-current')).toBe('page');
    expect(links.filter(link => link.hasAttribute('aria-current'))).toHaveLength(1);
    expect(within(nav).getByRole('link', { name: 'Leaderboard' }).getAttribute('href')).toBe('#/pool');

    fireEvent.click(within(nav).getByRole('link', { name: 'Hash lab' }));
    expect(onNavigate).toHaveBeenCalledWith('hash-lab');
    fireEvent.click(within(nav).getByRole('link', { name: 'Leaderboard' }));
    expect(onNavigate).toHaveBeenLastCalledWith('pool');
  });

  it('leads with the Basics course', () => {
    const { onNavigate } = renderBar({ view: 'basics' });
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const basics = within(nav).getAllByRole('link')[0];
    expect(basics.textContent).toBe('Basics');
    expect(basics.getAttribute('href')).toBe('#/basics');
    expect(basics.getAttribute('aria-current')).toBe('page');
    expect(basics.getAttribute('data-hint-title')).toBe('Basics');
    expect(basics.getAttribute('data-hint')).toContain('No prior knowledge needed.');
    fireEvent.click(within(nav).getByRole('link', { name: 'Panorama' }));
    expect(onNavigate).toHaveBeenLastCalledWith('workbench');
    fireEvent.click(basics);
    expect(onNavigate).toHaveBeenLastCalledWith('basics');
  });

  it('marks no tab on the start question', () => {
    renderBar({ view: 'start' });
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getAllByRole('link').filter(link => link.hasAttribute('aria-current'))).toHaveLength(0);
  });

  it('leaves modified clicks (new tab) to the browser', () => {
    const { onNavigate } = renderBar();
    fireEvent.click(screen.getByRole('link', { name: 'Hash lab' }), { metaKey: true });
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('shows no chain status and keeps the virtual coin label inside the menu', () => {
    const { container } = renderBar();
    expect(screen.queryByText(/^Chain (valid|invalid)$/)).toBeNull();
    expect(container.querySelector('.top-bar-chain')).toBeNull();
    expect(screen.queryByText('testCoin · virtual')).toBeNull();
    fireEvent.click(more());
    const menu = screen.getByRole('group', { name: 'More' });
    expect(within(menu).getByText('testCoin · virtual').className).toBe('top-bar-menu-coin');
    expect(screen.getAllByText('testCoin · virtual')).toHaveLength(1);
  });
});

describe('saved chain note', () => {
  it.each([
    ['saved', 'Chain saved in this browser'],
    ['too-large', 'No room for the longer chain; an earlier state is saved'],
    ['unavailable', 'This browser does not keep the chain']
  ])('names the save state %s under the coin', (saveState, text) => {
    renderBar({ saveState });
    expect(screen.queryByText(text)).toBeNull();
    fireEvent.click(more());
    const note = within(screen.getByRole('group', { name: 'More' })).getByText(text);
    expect(note.className).toBe('top-bar-menu-saved');
  });
  it('says nothing without a save state', () => {
    renderBar();
    fireEvent.click(more());
    expect(document.querySelector('.top-bar-menu-saved')).toBeNull();
  });
});

describe('overflow menu', () => {
  it('leaves room for its explanations before the first one opens', () => {
    renderBar({ compact: true });
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const room = () => screen.getByRole('group', { name: 'Menu' }).style.getPropertyValue('--hint-room');
    // Nothing hovers here, so a finger gets the longer list until it asks for explanations.
    expect(room()).toBe('');
    act(() => setHelpMode(true));
    expect(room()).toMatch(/px$/);
    act(() => setHelpMode(false));
    expect(room()).toBe('');
  });

  it('opens with focus on the first item, closes on Escape and returns focus to More', () => {
    renderBar();
    expect(more().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more());
    expect(more().getAttribute('aria-expanded')).toBe('true');
    const panorama = screen.getByRole('button', { name: 'Open the welcome' });
    expect(document.activeElement).toBe(panorama);
    expect(screen.getByRole('link', { name: 'Panorama' }).getAttribute('href')).toBe('#/');

    fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.keyDown(document.activeElement, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(panorama);
    fireEvent.keyDown(document.activeElement, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Restart chain' }));
    fireEvent.keyDown(document.activeElement, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(screen.getByText(/^Usage sharing:/));
    // Taken from the browser: it would scroll the menu away under the focus.
    expect(fireEvent.keyDown(document.activeElement, { key: 'End' })).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Restart chain' }));
    expect(fireEvent.keyDown(document.activeElement, { key: 'Home' })).toBe(false);
    expect(document.activeElement).toBe(panorama);

    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Restart chain' })).toBeNull();
    expect(more().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(more());
  });

  it('runs Restart chain and Settings, closing the menu and returning focus', () => {
    const { onReset, onOpenSettings } = renderBar();
    fireEvent.click(more());
    fireEvent.click(screen.getByRole('button', { name: 'Restart chain' }));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('group', { name: 'More' })).toBeNull();
    expect(document.activeElement).toBe(more());

    fireEvent.click(more());
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(more());
  });

  it('opens the start question from Choose a starting point, closing the menu and returning focus', () => {
    const { onOpenStart, onOpenSettings } = renderBar();
    fireEvent.click(more());
    const item = screen.getByRole('button', { name: 'Choose a starting point' });
    expect(item.getAttribute('data-hint-title')).toBe('Choose a starting point');
    fireEvent.click(item);
    expect(onOpenStart).toHaveBeenCalledTimes(1);
    expect(onOpenSettings).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'More' })).toBeNull();
    expect(document.activeElement).toBe(more());
  });

  it('starts the workbench tour from Find your way around, closing the menu and returning focus', () => {
    const onOpenTour = vi.fn();
    const { onOpenStart } = renderBar({ onOpenTour });
    fireEvent.click(more());
    const item = screen.getByRole('button', { name: 'Find your way around' });
    expect(item.getAttribute('data-hint-title')).toBe('Find your way around');
    expect(item.getAttribute('data-hint')).toContain('five-stop tour');
    fireEvent.click(item);
    expect(onOpenTour).toHaveBeenCalledTimes(1);
    expect(onOpenStart).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'More' })).toBeNull();
    expect(document.activeElement).toBe(more());
  });

  it('reaches Find your way around with the arrow keys right after Choose a starting point', () => {
    renderBar();
    fireEvent.click(more());
    for (let step = 0; step < 3; step++) fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Find your way around' }));
  });

  it('reaches Choose a starting point with the arrow keys after Settings', () => {
    renderBar();
    fireEvent.click(more());
    fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' });
    fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Choose a starting point' }));
  });

  it('toggles sound and theme and holds the usage-sharing control', () => {
    const { onMuted, onTheme, rerender } = renderBar();
    fireEvent.click(more());
    const sound = screen.getByRole('button', { name: /^Sound/ });
    expect(sound.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(sound);
    expect(onMuted).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Light theme' }));
    expect(onTheme).toHaveBeenCalledWith('light');
    const menu = screen.getByRole('group', { name: 'More' });
    expect(within(menu).getByText(/^Usage sharing:/)).toBeTruthy();

    rerender(<TopBar view="workbench" theme="light" muted onMuted={onMuted} onTheme={onTheme} />);
    expect(screen.getByRole('button', { name: /^Sound/ }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: /^Sound/ }));
    expect(onMuted).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole('button', { name: 'Dark theme' }));
    expect(onTheme).toHaveBeenLastCalledWith('dark');
  });

  it('closes when the pointer goes down outside', () => {
    renderBar();
    fireEvent.click(more());
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('button', { name: 'Restart chain' })).toBeNull();
  });
});

describe('compact (below 768 px)', () => {
  it('moves the tabs into the menu', () => {
    const { onNavigate } = renderBar({ compact: true, view: 'pool' });
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByText('testCoin · virtual')).toBeNull();
    const menuButton = screen.getByRole('button', { name: 'Menu' });
    fireEvent.click(menuButton);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getAllByRole('link').map(link => link.textContent)).toEqual(['Basics', 'Panorama', 'Hash lab', 'Chain lab', 'Leaderboard']);
    expect(within(nav).getByRole('link', { name: 'Leaderboard' }).getAttribute('aria-current')).toBe('page');
    expect(document.activeElement).toBe(within(nav).getByRole('link', { name: 'Basics' }));
    fireEvent.click(within(nav).getByRole('link', { name: 'Hash lab' }));
    expect(onNavigate).toHaveBeenCalledWith('hash-lab');
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(document.activeElement).toBe(menuButton);
  });

  it('names the virtual coin only inside the menu', () => {
    renderBar({ compact: true });
    expect(screen.queryByText('testCoin · virtual')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const menu = screen.getByRole('group', { name: 'Menu' });
    expect(within(menu).getByText('testCoin · virtual')).toBeTruthy();
  });
});
