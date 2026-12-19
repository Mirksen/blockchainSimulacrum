// Loaded only when a block, wallet or transaction dialog opens.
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
    text: t('The miner’s pay for finding the block: the block subsidy (new coins) plus transaction fees.')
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
  'details.validity': invalid => (invalid
    ? {
        title: t('Hash or link mismatch'),
        text: t('The current contents produce a different hash, or the previous-block link no longer matches. See the details below.')
      }
    : {
        title: t('Hash and link match'),
        text: t('The contents match the stored hash, and the previous-block link matches. These checks alone do not validate transactions or the whole chain.')
      }),
  get 'details.block-hash'() { return {
    title: t('Block hash'),
    text: t('The block’s fingerprint: double SHA-256 of its 80-byte header, displayed byte-reversed. A valid proof of work must meet the target; the highlighted zeros help you spot it.')
  }; },
  'details.previous-hash': isGenesis => (isGenesis
    ? {
        title: t('Previous hash'),
        text: t('The genesis block has no block before it. It stores the hash of a real Bitcoin block instead, which proves this chain was started after that block existed.')
      }
    : {
        title: t('Previous hash'),
        text: t('The hash of the block before this one. Storing it chains the blocks together: change an earlier block and this link no longer fits.')
      }),
  get 'details.merkle-root'() { return {
    title: t('Merkle root'),
    text: t('One hash that sums up all transactions in the block, built by hashing their IDs in pairs (a Merkle tree). It is part of the header, so changing any transaction changes the block’s hash.')
  }; },
  get 'details.nonce'() { return {
    title: t('Nonce'),
    text: t('A 32-bit counter in the header. Miners change it to try new hashes until one meets the target. Verification requires hashing the header twice with SHA-256.')
  }; },
  get 'details.tx-count'() { return {
    title: t('Transactions'),
    text: t('How many transactions this block confirms. The first is the coinbase, which pays the miner the subsidy and fees.')
  }; },
  get 'details.volume'() { return {
    title: t('Volume'),
    text: t('The main amount of every transaction added up: each payment plus the miner’s reward, which includes the fees. Change going back to senders is not counted.')
  }; },
  get 'details.mined-at'() { return {
    title: t('Mined at'),
    text: t('The time the miner wrote into the block header, in your local time. It is part of the hashed header, so changing it would break the hash.')
  }; },
  get 'details.header'() { return {
    title: t('80-byte header'),
    text: t('The block’s summary as raw bytes: version, previous hash, Merkle root, time, bits (the compact target the hash must not exceed) and nonce. Its double SHA-256 is the block hash. Numbers are stored back to front (little-endian), as in Bitcoin.')
  }; },
  get 'details.tamper'() { return {
    title: t('Tamper analysis'),
    text: t('What broke and where: a hash mismatch means the block’s contents changed after mining; a broken link means the block before it changed and got a new hash.')
  }; },
  get 'details.transactions'() { return {
    title: t('Transactions'),
    text: t('The transactions this block confirms, the coinbase first. Select one to see the coins it spends, what it pays, the change and the fee.')
  }; },
  'details.tx-row': coinbase => (coinbase
    ? {
        title: t('Mining reward'),
        text: t('The coinbase spends no earlier outputs. It pays the miner the block subsidy plus fees. Select it for details.')
      }
    : {
        title: t('Payment'),
        text: t('Click to see which coins it spends, who receives what, the change back to the sender and the fee.')
      }),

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
  'details.miner-enabled': enabled => (enabled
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
    text: t('Where others send coins to this wallet: a hash of its public key in Bitcoin’s Base58 format. It is safe to share; nobody can spend with it.')
  }; },
  get 'details.public-key'() { return {
    title: t('Demo public key'),
    text: t('Made from the wallet’s private key. With it anyone can check the wallet’s signatures, but nobody can make one. A demo key: created in this simulation, never for real money.')
  }; },
  get 'details.recovery-phrase'() { return {
    title: t('Recovery phrase (BIP39)'),
    text: t('Words that encode the wallet’s secret. The private key is derived from them again, so the words alone restore the wallet. In real life whoever knows them owns the coins: never show them to anyone.')
  }; },
  get 'details.verify-recovery'() { return {
    title: t('Verify recovery'),
    text: t('Rebuild the key from these words in your browser and check that it gives the same public key. Nothing is sent anywhere. Locked while a block is being mined.')
  }; },
  get 'details.history'() { return {
    title: t('Transaction history'),
    text: t('Every confirmed transaction in which this wallet paid or received coins, newest first.')
  }; },
  'details.history-row': kind => ({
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
  'details.output-kind': kind => (OUTPUT_KIND_TEXT[kind] ?? OUTPUT_KIND_TEXT.payment)(),
  get 'details.fee'() { return {
    title: t('Fee'),
    text: t('The fee is the input total minus the output total. The miner collects it in the coinbase. When space is limited, this simulator prioritizes transaction packages by fee per byte.')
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
  'details.script': kind => SCRIPT_TEXT[kind]?.(),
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
    text: t('The transaction’s size. Block space is limited, so miners compare fees per byte.')
  }; }
};

export const { hint, term } = createHints(DETAILS_HINTS);
