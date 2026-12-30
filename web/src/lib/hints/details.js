// Loaded only when a block, wallet or transaction dialog or a miner's drawer opens.
import { createHints } from './index';
import { t } from '../../i18n.js';

const OUTPUT_KIND_TEXT = {
  payment: () => ({
    title: t('Payment'),
    text: t('The coins the recipient gets. They stay locked to the recipient’s address until a later payment of theirs spends them.')
  }),
  change: () => ({
    title: t('Change'),
    text: t('Inputs are always spent whole. What the payment does not use comes back to the sender as a new coin, like change for a banknote.')
  }),
  memo: () => ({
    title: t('Memo'),
    text: t('The payment’s reference text, stored in an OP_RETURN output. It holds no coins, can never be spent, and anyone can read it.')
  }),
  reward: () => ({
    title: t('Reward'),
    text: t('The miner’s pay for finding the block: new coins (the block subsidy) plus transaction fees. In Bitcoin it can be spent only about 100 blocks later, here right away.')
  }),
  commitment: () => ({
    title: t('Leaderboard'),
    text: t('A 0-coin output holding a fingerprint of the genesis, the round (a recent Bitcoin block) and the miner’s name. It ties this block’s work to that name on the leaderboard. It can never be spent.')
  })
};

const SCRIPT_TEXT = {
  coinbase: () => ({
    title: t('Coinbase scriptSig'),
    text: t('A coinbase spends no earlier coin, so this field holds free data instead: usually the block height, an extra nonce that gives the miner more headers to try, and a short tag. The genesis block’s holds a news headline.')
  }),
  sig: () => ({
    title: t('scriptSig'),
    text: t('The unlocking script of this input: the owner’s signature and public key. Together with the locking script of the coin it spends, it must check out, or the input is invalid.')
  }),
  lock: () => ({
    title: t('Locked by'),
    text: t('The locking script of the coin this input spends. It asks for a public key that hashes to the owner’s address and a valid signature made with that key.')
  }),
  pubkey: () => ({
    title: t('scriptPubKey'),
    text: t('The locking script of this output: the condition a later payment must meet to spend it, usually a signature from the key behind one address. An OP_RETURN output can never be spent.')
  })
};

export const DETAILS_HINTS = {
  // ---------- details dialogs ----------
  get 'details.close'() { return {
    title: t('Close'),
    text: t('Close this window. Nothing changes.')
  }; },
  'details.previous-hash': (/** @type {boolean} */ isGenesis) => (isGenesis
    ? {
        title: t('Previous hash'),
        text: t('The genesis block has no block before it. It stores the hash of a real Bitcoin block instead, which proves this chain was started after that block existed.')
      }
    : {
        title: t('Previous hash'),
        text: t('This field copies the previous block’s stored hash. Editing that block changes its calculated hash. The link breaks only when the stored hash changes, for example after re-mining.')
      }),
  get 'details.merkle-root'() { return {
    title: t('Merkle root'),
    text: t('One hash that sums up all transactions in the block, built by hashing their IDs in pairs (a Merkle tree). It is part of the header, so changing any transaction changes the block’s hash.')
  }; },
  get 'details.nonce'() { return {
    title: t('Nonce'),
    text: t('A 32-bit counter in the header. Miners change it to try new hashes until one meets the target. Verification requires hashing the header twice with SHA-256.')
  }; },
  get 'details.version'() { return {
    title: t('Version'),
    text: t('This number identifies the block format. Bitcoin miners can also use individual bits to signal support for new rules. The simulator uses version 1.')
  }; },
  get 'details.time'() { return {
    title: t('Time'),
    text: t('The miner records a timestamp in seconds since January 1, 1970 UTC. The date beside it shows that same moment in UTC, not your local time.')
  }; },
  get 'details.bits'() { return {
    title: t('Bits'),
    text: t('These four bytes encode the mining target. The block hash, read as a number, must be at most that target. A smaller target makes mining harder.')
  }; },
  get 'details.header'() { return {
    title: t('80-byte header'),
    text: t('The six fields add up to 80 bytes. The upper line shows the stored bytes, the lower line their value. Bitcoin stores the bytes back to front, so a hash reads reversed. Miners hash these 80 bytes twice with SHA-256.')
  }; },

  get 'details.balance'() { return {
    title: t('Balance'),
    text: t('The sum of this wallet’s unspent coins listed below, from confirmed blocks only. Payments still waiting in the mempool do not count yet.')
  }; },
  get 'details.received'() { return {
    title: t('Total received'),
    text: t('Everything paid to this wallet in confirmed blocks, mining rewards included. Change coming back from its own payments is not counted.')
  }; },
  get 'details.sent'() { return {
    title: t('Total sent'),
    text: t('What this wallet paid to others in confirmed blocks. Fees and change are not included.')
  }; },
  get 'details.rewards'() { return {
    title: t('Mining rewards'),
    text: t('This miner’s earnings from accepted blocks: the subsidy plus transaction fees.')
  }; },
  get 'details.tx-total'() { return {
    title: t('Transactions'),
    text: t('Confirmed transactions involving this wallet, including mining rewards.')
  }; },
  'details.miner-enabled': (/** @type {boolean} */ enabled) => (enabled
    ? {
        title: t('Miner enabled'),
        text: t('This miner takes part in the race for the next block. Click to switch it off; it keeps its coins. Locked while a block is being mined.')
      }
    : {
        title: t('Miner disabled'),
        text: t('This miner sits out the race for the next block. Click to let it mine again. Locked while a block is being mined.')
      }),
  get 'details.hashpower'() { return {
    title: t('Hashpower'),
    text: t('This miner’s share of the racing miners’ hashpower: its chance to find the next block. Change it, also during a race, in the miner details.')
  }; },
  get 'details.coins'() { return {
    title: t('Coins (unspent outputs)'),
    text: t('A wallet stores no balance. It owns separate coins: outputs of earlier transactions that nobody has spent yet (UTXOs). Each is named by the transaction that created it and its position, txid:number.')
  }; },
  get 'details.address'() { return {
    title: t('Address'),
    text: t('Where others send coins to this wallet: a hash of its public key. Sharing it is safe; nobody can spend with it. It has the format of a real Bitcoin address, so never send real bitcoin to it.')
  }; },
  get 'details.public-key'() { return {
    title: t('Demo public key'),
    text: t('Made from the wallet’s private key. With it anyone can check the wallet’s signatures, but nobody can make one. A demo key: created in this simulation, never for real money.')
  }; },
  get 'details.recovery-phrase'() { return {
    title: t('Recovery phrase (BIP39)'),
    text: t('Twelve words from a standard list (BIP39) that encode the wallet’s secret. The private key is calculated from them, so the words alone restore the wallet. In real life whoever knows them can take the coins: never show them to anyone.')
  }; },
  get 'details.verify-recovery'() { return {
    title: t('Verify recovery'),
    text: t('Rebuild the key from these words in your browser and check that it gives the same public key. Nothing is sent anywhere. Locked while a block is being mined.')
  }; },
  get 'details.history'() { return {
    title: t('Transaction history'),
    text: t('Every confirmed transaction in which this wallet paid or received coins, newest first.')
  }; },
  'details.history-row': (/** @type {'reward' | 'incoming' | 'outgoing'} */ kind) => ({
    reward: {
      title: t('Mining reward'),
      text: t('New coins this miner created for finding a block, plus the fees in it. Click for its details.')
    },
    incoming: {
      title: t('Received'),
      text: t('A payment to this wallet. Click to see which coins paid for it.')
    },
    outgoing: {
      title: t('Sent'),
      text: t('A payment from this wallet. Click to see the coins it spent, the change back and the fee.')
    }
  }[kind]),

  get 'details.inputs'() { return {
    title: t('Inputs'),
    text: t('The coins this transaction spends. Each input points at an output of an earlier transaction (its txid and position) and spends it whole. A coinbase has none: it creates new coins.')
  }; },
  get 'details.outputs'() { return {
    title: t('Outputs'),
    text: t('The new coins this transaction creates, each locked to a recipient. Unspent outputs are what wallets own; a later payment spends them as its inputs.')
  }; },
  'details.output-kind': (/** @type {keyof typeof OUTPUT_KIND_TEXT} */ kind) => (Object.hasOwn(OUTPUT_KIND_TEXT, kind) ? OUTPUT_KIND_TEXT[kind] : OUTPUT_KIND_TEXT.payment)(),
  get 'details.confirmations'() { return {
    title: t('Confirmations'),
    text: t('Count the block containing this payment and each block after it, stopping before the first invalid block. A valid signature alone does not confirm a payment.')
  }; },
  get 'details.fee'() { return {
    title: t('Fee'),
    text: t('The fee is what is left: inputs minus outputs. The miner collects it in the coinbase, the first transaction of the block. When space is short, higher fees per byte go first.')
  }; },
  get 'details.txid'() { return {
    title: t('Transaction ID (TXID)'),
    text: t('The transaction’s name: a double SHA-256 hash of its raw bytes. Later inputs refer to its coins by this ID. Change one byte and the ID changes, so those references point at nothing.')
  }; },
  get 'details.signature'() { return {
    title: t('Signature'),
    text: t('Proof that the owners of the coins agreed. Each input carries one, made with its owner’s private key over this transaction, outputs included, so changing an amount breaks it. Anyone can check it with the public key.')
  }; },
  get 'details.scripts'() { return {
    title: t('Scripts'),
    text: t('Show the small programs that lock and unlock coins: each output’s script says who may spend it, each input’s script provides the signature and public key that unlock the coin it spends.')
  }; },
  'details.script': (/** @type {keyof typeof SCRIPT_TEXT} */ kind) => (Object.hasOwn(SCRIPT_TEXT, kind) ? SCRIPT_TEXT[kind]() : undefined),
  get 'details.raw'() { return {
    title: t('Raw bytes'),
    text: t('Show the transaction exactly as it is stored and hashed: version, inputs, outputs and lock time as hexadecimal bytes. Its double SHA-256 is the TXID.')
  }; },
  get 'details.tx-block'() { return {
    title: t('Block'),
    text: t('The block that confirmed this transaction. Mempool means it is still waiting for a block.')
  }; },
  get 'details.size'() { return {
    title: t('Bytes'),
    text: t('The transaction’s size. Block space is limited, so miners compare fees per byte. This simulator uses Bitcoin’s original format. In the newer one (SegWit), signature data counts only a quarter.')
  }; },
  get 'next.hashpower'() { return {
    title: t('Hashpower'),
    text: t('This miner’s share of all hashpower: how many hashes it tries compared with the others, and so its chance to find the next block. The other miners’ shares adjust proportionally. Works during a race too. In Bitcoin, this is the miner’s share of the network’s total hash rate.')
  }; }
};

export const { hint, term } = createHints(DETAILS_HINTS);
