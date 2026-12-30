// Hints for what Step by step adds below the cards: the block details, and the activity of a tall window.
// The catalog ships with them. Format and tone: see ./index.js.
import { statusSentence } from '../../components/workbench/blockView';
import { t } from '../../i18n.js';
import { createHints } from './index';

export const STEPPED_HINTS = {
  // A block status by its name, explained (components/workbench/blockView.js).
  'block.status': (/** @type {string} */ kind) => statusSentence(kind),
  get 'block.hash'() { return {
    title: t('Hash'),
    text: t('The block’s fingerprint: its 80-byte header hashed twice with SHA-256. Change anything in the block and the hash changes, and with it the ring picture drawn from it. The highlighted zeros show the proof of work.')
  }; },
  get 'block.hash-now'() { return {
    title: t('Hash now'),
    text: t('The hash calculated from the block’s current contents. To pass, it must meet the mining target and match the stored hash.')
  }; },
  get 'block.as-mined'() { return {
    title: t('As mined'),
    text: t('The hash the block had when it was mined. If another block follows, it still stores this hash as its link.')
  }; },
  'block.previous': (/** @type {boolean} */ isGenesis) => ({
    title: t('Previous'),
    text: isGenesis
      ? t('The genesis block has no block before it. Here it stores the hash of a real Bitcoin block instead, which proves this chain was started after that block existed.')
      : t('This field copies the previous block’s stored hash. Editing that block changes its calculated hash. The link breaks only when the stored hash changes, for example after re-mining.')
  }),
  'block.link-intact': (/** @type {number} */ index) => ({
    title: t('Link intact'),
    text: t('This is exactly the hash of block #{index}, so the two blocks are correctly chained.', { index })
  }),
  get 'block.tx-count'() { return {
    title: t('Committed'),
    text: t('The Merkle root covers every transaction of this block. Change one and the root, and with it the block hash, changes.')
  }; },
  get 'block.nonce'() { return {
    title: t('Nonce'),
    text: t('“Number used once”. Miners try number after number until the block’s hash is small enough, so it starts with many zeros. Finding it is the work in proof of work. Checking it takes a single calculation.')
  }; },
  get 'block.volume'() { return {
    title: t('Volume incl. coinbase'),
    text: t('The main amount of every transaction added up: each payment plus the miner’s reward, which includes the fees. Change going back to senders is not counted.')
  }; },
  get 'block.fees'() { return {
    title: t('Total fees'),
    text: t('The fees from all payments in this block go to the miner. They are already included in the coinbase, so they do not add to the volume a second time. A dash means the fees could not be verified.')
  }; },
  get 'block.mined-at'() { return {
    title: t('Mined at'),
    text: t('The time in the block header, in your local time. Here the miner sets it when the search starts. It is part of the hashed header, so changing it would break the hash.')
  }; },
  get 'block.miner'() { return {
    title: t('Miner'),
    text: t('Who found this block. The miner is paid through the block’s first transaction, the coinbase: the block reward plus all fees.')
  }; },
  get 'block.merkle-root'() { return {
    title: t('Merkle root'),
    text: t('One hash that summarizes all transactions in the block, built by hashing them in pairs (a Merkle tree). It is part of the header, so changing any payment changes the block’s hash.')
  }; },
  get 'block.your-edit'() { return {
    title: t('Your edit'),
    text: t('The amount you changed after the block was mined. Undo edit puts the original back.')
  }; },
  get 'block.copy'() { return {
    title: t('Copy'),
    text: t('Copy the full 64-character hash to the clipboard.')
  }; },
  get 'block.chain-lab'() { return {
    title: t('Try a sample chain'),
    text: t('Opens the Chain lab: a separate toy chain of three blocks where you change data and re-mine by hand, step by step. This chain stays as it is.')
  }; },
  'block.tamper': (/** @type {boolean} */ canTamper) => ({
    title: t('Tamper with this block'),
    text: canTamper
      ? t('Play the attacker: change the amount of one payment in this block after it was mined, then watch the chain catch the change.')
      : t('The genesis block is fixed. Every chain on this site starts with it, so choose a later block to tamper with.')
  }),
  get 'block.undo'() { return {
    title: t('Undo edit'),
    text: t('Puts the original amount back. If you already re-mined this block, re-mine it once more afterwards.')
  }; },
  get 'block.change-amount'() { return {
    title: t('Change amount'),
    text: t('Saves your new amount into the already mined block. Its hash will no longer fit.')
  }; },
  get 'block.transactions'() { return {
    title: t('Transactions'),
    text: t('The payments this block confirms. The first one is always the coinbase: the new coins for the miner.')
  }; },
  'block.tx-row': (/** @type {boolean} */ coinbase) => (coinbase
    ? {
        title: t('Coinbase'),
        text: t('The first transaction of every block. It spends no earlier coins. It pays the miner newly created coins plus fees from the block’s other transactions. Click for its inputs and outputs.')
      }
    : {
        title: t('Payment'),
        text: t('Click to see which coins it spends, who receives what, the change back to the sender and the fee.')
      }),
  get 'block.tx-in'() { return {
    title: t('In (inputs)'),
    text: t('The earlier coins this payment spends, each used up completely, with their owner and the block they came from.')
  }; },
  get 'block.tx-out'() { return {
    title: t('Out (outputs)'),
    text: t('The new coins this payment creates: one for the recipient, usually one for change back to the sender. The difference between the total input and output values is the fee paid to the miner.')
  }; },
  get 'block.txid'() { return {
    title: t('TXID'),
    text: t('Transaction ID: the double SHA-256 hash of the transaction’s bytes. Later payments refer to a coin by this ID plus its output number.')
  }; },
  'block.tx-proof': { get title() { return t('Prove inclusion'); }, get text() { return t('Open a copy of this transaction and its mined block in Chain lab. Follow its Merkle path to the header, then edit a hash to see why the proof fails. Your simulation stays unchanged.'); } },
  get 'block.tx-raw'() { return {
    title: t('Scripts, signature and raw bytes'),
    text: t('The technical view: the scripts that lock and unlock the coins, the digital signature that proves the owner agreed, and the transaction as raw bytes.')
  }; },
  get 'activity.title'() { return {
    title: t('Activity'),
    text: t('Payments that are confirmed: they are in a mined block. Newest first.')
  }; },
  get 'activity.times'() { return {
    title: t('Block times'),
    text: t('How long each block took to find, with the average and the target. Every 10 blocks the difficulty adjusts to bring the average closer to the target.')
  }; }
};

export const { hint, term } = createHints(STEPPED_HINTS);
