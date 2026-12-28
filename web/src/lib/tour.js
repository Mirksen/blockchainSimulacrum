import { t } from '../i18n.js';
// The arrival tour of the workbench (components/workbench/WorkbenchTour.jsx): five stops that
// name each region once, in the words of the Basics course. Pure module: no React, no DOM.
// Storage is only touched through the object passed to seen() and markSeen().
// With its extension: the browser acceptance (scripts/tour.acceptance.mjs) loads it in Node.
import { textOf } from './missions.js';

export const TOUR_KEY = 'proofofwork-tour-seen';

// `id` is the region's `data-tour` attribute on the workbench (components/workbench/Workbench.jsx).
// Title and text are a string or { plain, technical } (lib/missions.js, textOf).
export const STOPS = Object.freeze([
  {
    id: 'chain',
    title: { get plain() { return t('The notebook'); }, get technical() { return t('The chain'); } },
    text: {
      get plain() { return t('Each tile is a page linked to the previous page by its seal. Bitcoin calls these pages blocks. The first, Genesis, is already written.'); },
      get technical() { return t('Every tile is a block that commits to its predecessor’s hash. Genesis is already mined.'); }
    }
  },
  {
    id: 'block',
    title: { get plain() { return t('One page, opened'); }, get technical() { return t('The selected block'); } },
    text: {
      get plain() { return t('Hash is this block’s seal. Previous is the previous block’s seal. Nonce is the lucky number that made the seal start with zeros.'); },
      get technical() { return t('The selected block’s hash and header fields, including the previous hash, nonce and Merkle root.'); }
    }
  },
  {
    id: 'next',
    title: { get plain() { return t('The draw'); }, get technical() { return t('The next block'); } },
    text: {
      get plain() { return t('Miners compete to write the next block. The first to find a match earns the reward. The large button starts a draw.'); },
      get technical() { return t('The candidate block and its mining race. The large button starts the race.'); }
    }
  },
  {
    id: 'mempool',
    title: { get plain() { return t('The waiting room'); }, get technical() { return t('The mempool'); } },
    text: {
      get plain() { return t('Payments wait here until a miner writes them into a block.'); },
      get technical() { return t('Pending transactions, in the order the next block would take them.'); }
    }
  },
  {
    id: 'wallets',
    title: { get plain() { return t('Who owns what'); }, get technical() { return t('Wallets'); } },
    text: {
      get plain() { return t('Each wallet’s coins, counted from the chain itself. Miners earn theirs block by block.'); },
      get technical() { return t('Balances derived from the chain’s unspent outputs.'); }
    }
  }
].map(stop => Object.freeze({ ...stop, title: Object.freeze(stop.title), text: Object.freeze(stop.text) })));

/** The stops with title and text in one tone ('plain' | 'technical'). */
export function stopsFor(/** @type {'plain' | 'technical'} */ tone) {
  return STOPS.map(stop => ({ id: stop.id, title: textOf(stop.title, tone), text: textOf(stop.text, tone) }));
}

/** Whether this browser has seen the tour; missing or blocked storage has not. */
export function seen(/** @type {Pick<Storage, 'getItem'> | null | undefined} */ storage) {
  try {
    return storage?.getItem(TOUR_KEY) === '1';
  } catch {
    return false;
  }
}

/** Remembers that the tour was seen; returns false when storage is missing or refuses. */
export function markSeen(/** @type {Pick<Storage, 'setItem'> | null | undefined} */ storage) {
  try {
    if (!storage) return false;
    storage.setItem(TOUR_KEY, '1');
    return true;
  } catch {
    return false;
  }
}
