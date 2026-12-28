// Hints for the Leaderboard page (PoolPanel, MinerProfile, RoundHistory). Format and tone:
// see ./index.js. The catalog ships with the leaderboard, not with the first page: its
// components take `hint` and `term` from here. The ticker on the workbench and the details
// dialogs load with the first page (./details.js).
import { ROUND_WINDOW } from '../../../../shared/pool-proof.mjs';
import { t } from '../../i18n.js';
import { MAX_ROUNDS } from '../poolApi';
import { createHints } from './index';

export const POOL_HINTS = {
  'pool.inspect': { get text() { return t('Show the data behind this check: the block header, its hash and the fingerprint of name and round.'); } },
  // ---------- leaderboard page ----------
  'pool.more': { get title() { return t('Show the whole board'); }, get text() { return t('List the remaining names below the first ten.'); } },
  'pool.more-rounds': { get title() { return t('Show all finished rounds'); }, get text() { return t('List the older finished rounds as well.'); } },
  'pool.rules': { get title() { return t('How the leaderboard counts'); }, get text() { return t('What decides the order, what the genesis hash and the round are for, and what the server stores.'); } },
  get 'pool.recent'() { return {
    title: t('Last {n} Bitcoin blocks', { n: ROUND_WINDOW }),
    text: t('Each name ranks by its smallest hash in rounds tied to the latest {n} Bitcoin blocks (about a day). Older rounds still count toward the all-time ranking.', { n: ROUND_WINDOW })
  }; },
  get 'pool.all-time'() { return {
    title: t('All time · top 20'),
    text: t('The 20 names with the best single hash on this leaderboard, from any round.')
  }; },
  'pool.bitcoin-block': (/** @type {number} */ height) => ({
    title: t('Bitcoin block #{height}', { height }),
    text: t('Opens block #{height} of the real Bitcoin chain on mempool.space, in a new tab. Leaderboard rounds are tied to recent Bitcoin blocks like this one, so the work cannot be done before they existed.', { height })
  }),
  get 'pool.genesis'() { return {
    title: t('Genesis'),
    text: t('The first block of the simulator’s chain. Its hash ties leaderboard entries to this experiment. The Bitcoin block shown here anchors the genesis block.')
  }; },
  get 'pool.mine-title'() { return {
    title: t('Keep mining'),
    text: t('After your browser finds a match, it raises the goal by one leading zero. Each round starts with a fresh goal.')
  }; },
  get 'pool.name'() { return {
    title: t('Name on the leaderboard'),
    text: t('The name your blocks count for. It is written into every block you mine and shown publicly. 3–20 characters: A–Z, a–z, 0–9 or hyphens. Names are not unique and there is no account. Locked while mining.')
  }; },
  get 'pool.join'() { return {
    title: t('Start mining'),
    text: t('Start mining under this name. Your browser asks the leaderboard for a round and searches until you press Stop. The first goal is five leading zeros. Each block that meets the goal is sent and checked, then the goal rises by one zero.')
  }; },
  get 'pool.stop'() { return {
    title: t('Stop'),
    text: t('Stop the search in your browser. Blocks already accepted stay on the leaderboard.')
  }; },
  get 'pool.round'() { return {
    title: t('Round'),
    text: t('The recent Bitcoin block your blocks are tied to. Its hash goes into each block, so the work cannot be done ahead of time. When it is no longer one of the last {n} Bitcoin blocks, a new round starts.', { n: ROUND_WINDOW })
  }; },
  get 'pool.attempts'() { return {
    title: t('Attempts this round'),
    text: t('How many hashes your browser has tried in the current round. Almost all of them miss: each extra leading zero takes about 16 times more tries.')
  }; },
  get 'pool.rate'() { return {
    title: t('Hashes per second'),
    text: t('How many block headers your browser hashes each second during this search.')
  }; },
  get 'pool.accepted'() { return {
    title: t('Accepted blocks'),
    text: t('Blocks you sent from this page that the leaderboard checked and accepted. Within a round, each one has at least one more leading zero than the one before.')
  }; },
  get 'pool.best'() { return {
    title: t('Your best this round'),
    text: t('Leading zeros and rarity of your best hash accepted from this page in this round. The next block you send needs at least one more zero.')
  }; },
  get 'pool.rank'() { return {
    title: t('Rank'),
    text: t('The smallest hash ranks first. When two hashes have the same number of leading zeros, the remaining digits decide.')
  }; },
  get 'pool.miner-name'() { return {
    title: t('Name'),
    text: t('The public name recorded in the block. Blocks with the same name share one row.')
  }; },
  get 'pool.best-hash'() { return {
    title: t('Best hash'),
    text: t('The smallest block hash this name found. The highlighted leading zeros show how rare it is.')
  }; },
  get 'pool.zeros'() { return {
    title: t('Zeros'),
    text: t('How many zeros the hash starts with. Each extra zero is about 16 times rarer, so it takes about 16 times more tries on average.')
  }; },
  get 'pool.difficulty'() { return {
    title: t('Rarity'),
    text: t('How rare the hash is, compared with a hash with one leading zero. 256 means about 256 times rarer. It also ranks hashes with the same number of zeros. This is not Bitcoin’s difficulty, which sets how small a valid hash must be.')
  }; },
  get 'pool.blocks'() { return {
    title: t('Blocks'),
    text: t('How many accepted blocks this name sent in the span of this list, from this page or the simulator. Only the best one counts for the rank.')
  }; },
  get 'pool.round-total'() { return {
    title: t('Blocks in round'),
    text: t('All accepted blocks in this round, from every name still on the board, not only the winner. The number does not decide who wins: the smallest hash does.')
  }; },
  'pool.profile-link': (/** @type {string} */ name) => ({
    title: name,
    text: t('Open {name}’s profile: its ranks and its best block per round, each one checkable.', { name })
  }),
  get 'pool.verify'() { return {
    title: t('Verify'),
    text: t('Your browser hashes the block’s 80-byte header again and checks that it is tied to this name and round. That proves the work was done for this name. It does not prove who used the name, when it was found, or that the list is complete.')
  }; },
  get 'pool.header-check'() { return {
    title: t('80-byte block header'),
    text: t('The block’s header as stored: version, previous hash, Merkle root, time, bits (target) and nonce. Its double SHA-256, with the bytes in reverse order, is the block hash.')
  }; },
  get 'pool.commitment'() { return {
    title: t('Commits to'),
    text: t('The coinbase holds this fingerprint (SHA-256) of the site, the genesis hash, the round and the miner name. Through the Merkle root it is part of the header, so the work cannot be moved to another name.')
  }; },

  // ---------- miner profile ----------
  get 'pool.profile-back'() { return {
    title: t('Leaderboard'),
    text: t('Back to the two leaderboard lists.')
  }; },
  get 'pool.share-find'() { return {
    title: t('Share best find'),
    text: t('Share your name, best retained hash and profile link with another app. If sharing is unavailable, copy them instead. Nothing is posted until you choose where to send it.')
  }; },
  get 'pool.own-profile'() { return {
    title: t('Your personal bests'),
    text: t('Open the blocks kept under your current miner name, with its ranks and best hashes. Names are public, shared labels, not accounts.')
  }; },
  get 'pool.round-rank'() { return {
    title: t('Rank in this round'),
    text: t('This name’s place among all names still on the board in this round. The smallest hash leads.')
  }; },
  get 'pool.personal-window'() { return {
    title: t('Recent personal best'),
    text: t('The count and best hash kept for this name in the last {n} Bitcoin blocks. All-time figures also include finished rounds. Evicted weak entries no longer count.', { n: ROUND_WINDOW })
  }; },
  get 'pool.finished-rounds'() { return {
    title: t('Finished rounds'),
    text: t('Up to {max} recent rounds whose Bitcoin block has left the {n}-block window. The smallest retained hash wins. Counts cover retained visible entries, not every block ever mined.', { max: MAX_ROUNDS, n: ROUND_WINDOW })
  }; },
  get 'pool.copy-link'() { return {
    title: t('Copy link'),
    text: t('Copy this profile’s address to your clipboard.')
  }; },
  get 'pool.you'() { return {
    title: t('You'),
    text: t('This is the name you mine under. Others can mine under the same name too.')
  }; },
  get 'pool.rank-recent'() { return {
    title: t('Rank · last {n} Bitcoin blocks', { n: ROUND_WINDOW }),
    text: t('This name’s place among rounds whose Bitcoin block is one of the last {n} (about a day). A dash means no block in that window.', { n: ROUND_WINDOW })
  }; },
  get 'pool.rank-all-time'() { return {
    title: t('Rank · all time'),
    text: t('This name’s place by its best hash from any round.')
  }; },
  get 'pool.rounds'() { return {
    title: t('Rounds'),
    text: t('The rounds in which this name found a block. Each round is tied to one real Bitcoin block. The leaderboard keeps the best block per round and counts the others.')
  }; },
  'pool.blocks-sent': { get title() { return t('Blocks sent'); }, get text() { return t('All accepted blocks for this name across the rounds still on the board, including older rounds not shown below.'); } },
  'pool.profile-best': { get title() { return t('Best hash'); }, get text() { return t('The smallest hash this name found across all rounds still on the board. The highlighted leading zeros show how rare it is.'); } },
  get 'pool.round-block'() { return {
    title: t('Bitcoin block'),
    text: t('The round: a real Bitcoin block whose hash went into this name’s blocks, so the work cannot have been done before it existed. Click the number to look it up.')
  }; },
  get 'pool.round-blocks'() { return {
    title: t('Blocks'),
    text: t('How many blocks this name sent in this round that the leaderboard accepted. Only the best one is kept.')
  }; },
  get 'pool.found'() { return {
    title: t('Found'),
    text: t('When the leaderboard received this round’s best block, in your local time.')
  }; }
};

export const { hint, term } = createHints(POOL_HINTS);
