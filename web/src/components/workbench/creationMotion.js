import { useLayoutEffect, useRef, useState } from 'react';
import { late } from './lateMotion';

// Both name forms return focus after the rows commit. Creating the last
// allowed miner can disable the opener in that very render.
/** @returns {[creating: boolean, setCreating: import('react').Dispatch<import('react').SetStateAction<boolean>>, close: (play?: () => (() => void) | void) => void]} */
export function useCreation(opener) {
  const [creating, setCreating] = useState(false);
  const close = useRef(null);
  useLayoutEffect(() => {
    if (creating || !close.current) return;
    const { play } = close.current;
    close.current = null;
    opener.current?.focus({ preventScroll: !!play });
    return play?.();
  }, [creating, opener]);
  return [creating, setCreating, play => {
    close.current = { play };
    setCreating(false);
  }];
}

export function revealWallet(grid, name, scroll = true) {
  const wallet = [...grid.querySelectorAll('.wallets-card-row')].find(el => el.dataset.wallet === name);
  if (wallet && scroll) {
    // Reveal a newly added wallet inside a capped list, never scroll the page.
    const list = wallet.closest('.wallets-card-list');
    const room = list.getBoundingClientRect();
    const bounds = wallet.getBoundingClientRect();
    if (bounds.bottom > room.bottom) list.scrollTop += bounds.bottom - room.bottom;
    else if (bounds.top < room.top) list.scrollTop += bounds.top - room.top;
  }
  return wallet;
}

// What to do once the form is gone: show the new wallet, with a movement where there is one.
export function prepareCreation(form, name, noun) {
  const grid = form.closest('.wb-grid');
  if (!grid) return;
  return late(grid, moves => moves.moveCreation(form, grid, name, noun)) ?? (() => {
    if (noun === 'wallet') revealWallet(grid, name);
  });
}
