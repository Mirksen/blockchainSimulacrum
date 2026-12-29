import { ROUND_WINDOW } from '../../../../shared/pool-proof.mjs';
// Hints for the top bar, the missions and the workbench cards. Format and tone: see ./index.js.
import { statusSentence } from '../../components/workbench/blockView';
import { t } from '../../i18n.js';
import { EXPERIMENT_COUNT, PREDICTION_COUNT } from '../../lessons/topics.js';
import { MAX_MINERS } from '../blockchain';

export const WORKBENCH_HINTS = {
  // ---------- ticker ----------
  get 'pool.ticker'() { return {
    title: t('Leaderboard'),
    text: t('The best miners on this site’s shared leaderboard. The smallest hash leads. The number after the zeros is its score: the smaller the hash, the higher. “Best today” covers the last {n} Bitcoin blocks, about a day. Click to open the leaderboard.', { n: ROUND_WINDOW })
  }; },

  get 'pool.toggle-ticker'() { return {
    text: t('Hide or show the leaderboard rows. Your own finds still appear here.')
  }; },

  // ---------- usage sharing ----------
  get 'usage.toggle'() { return {
    title: t('Usage sharing'),
    text: t('Whether this site may send usage counts and error reports. It is on unless you opt out. Open to read what is shared and to change it.')
  }; },
  get 'usage.share'() { return {
    title: t('Share usage and technical errors'),
    text: t('When checked, counts such as “block mined”, mining timings and cleaned-up error reports go to PostHog in the EU. Keys, seed words, payment text and names are not sent. Uncheck to stop at once.')
  }; },

  'lesson.copy': { get text() { return t('Share the starting example. Answers and simulator data stay in this browser.'); } },
  'lesson.resume': { get text() { return t('Open your next Basics scene with guidance and keep the starting point you chose.'); } },
  'lesson.labs': { get text() { return t('Open {n} short experiments in English or German. The challenge asks for {q} predictions; share it with a class, without an account.', { n: EXPERIMENT_COUNT, q: PREDICTION_COUNT }); } },
  'lesson.questions': { get text() { return t('Open an experiment directly. The links keep your starting choice and completed missions.'); } },
  'menu.steps': { get title() { return t('Step by step'); }, get text() { return t('Pause automatic mining and payments and keep block details below the race. Missions use this setting.'); } },
  get 'mission.fee-market'() { return {
    title: t('Child pays for parent'),
    text: t('A miner compares fees per byte for a payment and its pending ancestors together. Spend a waiting low-fee payment with a higher-fee child, then mine both. Creating a child alone does not complete the mission.')
  }; },
  get 'mission.merkle'() { return {
    title: t('Merkle proof'),
    text: t('Check that one payment is included using its hash and one sibling per tree level. Then change one sibling hash and see where the computed path first differs. This lab uses toy payment texts.')
  }; },
  get 'mission.signature'() { return {
    title: t('A signature protects a payment'),
    text: t('A signed payment needs its sender’s key. Changing its amount breaks that signature. This mission re-mines the newest block to show that valid proof of work cannot make the edited payment valid.')
  }; },
  get 'mission.recap'() { return {
    title: t('What you learned'),
    text: t('Open the explanation of the result you observed. Completed missions and rewards stay in this browser after reload.')
  }; },
  get 'next.signature-test'() { return {
    title: t('Work cannot fix a signature'),
    text: t('Re-mine this newest block to fix its hash. Its edited payment still has the old signature, so the chain stays invalid. No later blocks are affected; Undo restores the payment.')
  }; },

  // ---------- top bar ----------
  get 'nav.basics'() { return {
    title: t('Basics'),
    text: t('A short course in six scenes for anyone new to this: why digital money needs one shared list, what a hash is and how mining finds a valid hash. No prior knowledge needed.')
  }; },
  'nav.workbench': { get title() { return t('Panorama'); }, get text() { return t('The main simulator: a small blockchain that runs entirely in your browser. Mine blocks, send coins and try to cheat, and watch the chain catch it.'); } },
  get 'nav.hash-lab'() { return {
    title: t('Hash lab'),
    text: t('The hash function on its own. Type any text and see its fingerprint change completely, then search for a number (nonce) that makes the fingerprint start with zeros.')
  }; },
  get 'nav.chain-lab'() { return {
    title: t('Chain lab'),
    text: t('Three toy blocks you edit by hand. Change old data, watch the links break and re-mine block after block. Also: competing branches, two nodes, double spends, payment proofs and signatures.')
  }; },
  get 'nav.pool'() { return {
    title: t('Leaderboard'),
    text: t('A shared scoreboard for everyone on this site. Blocks you mine under your name are sent there. The smallest hash ranks first. When two hashes have the same number of leading zeros, the remaining digits decide.')
  }; },
  'menu.explain': (/** @type {boolean} */ on) => ({
    title: t('Explain mode'),
    text: on
      ? t('Explain mode is on: tap any button, number or word to see what it means. Tap here or Done to use the simulator again.')
      : t('For touch screens. Turn it on, then tap any button, number or word to see what it means. Nothing you tap acts until you tap Done.')
  }),
  'menu.more': { get title() { return t('More'); }, get text() { return t('Settings, tour, short experiments, starting point, usage sharing and restart.'); } },
  'menu.reset': { get title() { return t('Restart chain'); }, get text() { return t('Start over: a new chain with only the genesis block and an empty mempool; wallets and miners you added are removed. Difficulty, coin name, halving interval and block time stay as set; unfinished simulator steps restart, but an open question stays.'); } },
  get 'menu.start'() { return {
    title: t('Starting point'),
    text: t('Answer the first question again: start with the Basics course, skip its fingerprint scenes, or just play with the simulator. Completed missions stay completed.')
  }; },
  'menu.introduction': { get title() { return t('Watch the introduction'); }, get text() { return t('Two blocks from the search to the payout, one step at a time. The blocks are real and join your chain. You can leave at any point.'); } },
  'menu.tour': { get title() { return t('Tour of the simulator'); }, get text() { return t('A five-stop tour of Panorama: the chain, the selected block, the next block, the mempool and the wallets. It uses the step-by-step view and pauses automatic mining. Your chain stays as it is.'); } },
  get 'menu.settings'() { return {
    title: t('Settings'),
    text: t('Coin name, target block time, halving interval, language and the M key. In the step-by-step view also the difficulty.')
  }; },
  'menu.sound': (/** @type {boolean} */ muted) => ({
    title: t('Sound'),
    text: muted
      ? t('Sound is off. Turn it on to hear a short chime whenever a block is found.')
      : t('Plays a short chime whenever a block is found. Click to mute it.')
  }),
  'menu.theme': (/** @type {'light' | 'dark'} */ next) => (next === 'light'
    ? { title: t('Light theme'), text: t('Switch to light colors. Nothing else changes.') }
    : { title: t('Dark theme'), text: t('Switch to dark colors. Nothing else changes.') }),

  // ---------- missions ----------
  get 'mission.open'() { return {
    title: t('Missions'),
    text: t('Short guided experiments, one step at a time: mine a block, send coins, cheat and get caught.')
  }; },
  get 'mission.collapse'() { return {
    title: t('Hide missions'),
    text: t('Fold the missions away and play freely. Your progress is kept.')
  }; },
  get 'mission.show-me'() { return {
    title: t('Show me'),
    text: t('Jumps to the place where this step happens and marks the button you need.')
  }; },

  // ---------- chain band ----------
  get 'chain.edit-name'() { return {
    title: t('Edit your miner name'),
    text: t('Change your name on the leaderboard here. Opening the dialog pauses mining.')
  }; },
  get 'chain.title'() { return {
    title: t('Chain'),
    text: t('The blockchain: a row of blocks, oldest on the left. Each block stores the previous block’s hash. Changing an old block invalidates it and the chain built on it. Click a block to see its details below.')
  }; },
  get 'chain.network'() { return {
    title: t('Network'), text: t('Explore a local network · pauses mining')
  }; },
  get 'next.target'() { return {
    title: t('Target'), text: t('The block hash must be at most this value. After Done, tap the target to compare all the digits.')
  }; },
  get 'chain.details'() { return {
    text: t('Show the target time, average attempts, reward and the gaps between blocks. During mining, also the round rule, attempts, elapsed time and all miners’ streams.')
  }; },
  'chain.health': (/** @type {boolean} */ valid, /** @type {boolean} */ open) => (valid
    ? {
        title: t('Chain valid'),
        text: t('Every block passes the checks for contents, target, link and transactions. Select a link to compare the hashes.') + ' ' + (open
          ? t('Click to hide the checks.')
          : t('Click to see the checks per block.'))
      }
    : {
        title: t('Chain invalid'),
        text: t('At least one block fails a check, usually because its data was changed after mining.') + ' ' + (open
          ? t('Click to hide the checks.')
          : t('Click to see which block fails and why.'))
      }),
  'chain.view': (/** @type {boolean} */ list) => (list
    ? { title: t('Row'), text: t('Show the blocks in a row you can swipe sideways.') }
    : { title: t('List'), text: t('Show the blocks as a list, newest on top. Tap a block for its full hash, Copy and “Try a sample chain”.') }),
  // The key figures carry their rule and its forecast (web/DESIGN.md, "Key figures").
  get 'chain.block-time'() { return {
    title: t('Block time'),
    text: t('The average time between blocks this chain aims for. Single blocks come much faster or slower, that is luck. Bitcoin aims at 10 minutes.')
  }; },
  get 'chain.attempts'() { return {
    title: t('Average attempts'),
    text: t('How many hashes all miners together need on average to find one block. A smaller target means more attempts.')
  }; },
  get 'chain.check'() { return {
    title: t('Difficulty check'),
    text: t('After this block the target changes to fit the miners’ speed: smaller if blocks came too fast, larger if too slow, by at most 16 times. Bitcoin does this every 2,016 blocks, by at most 4 times.')
  }; },
  'chain.reward': (/** @type {{ every: number, at: number, reward: string } | null} */ halving) => ({
    title: t('Block reward'),
    text: t('New coins created for the miner that finds the next block. The miner also receives fees from the payments it includes. This is how new coins come into existence.')
      // eslint-disable-next-line pow/plural-by-count -- never fewer than MIN_HALVING_INTERVAL blocks
      + (halving ? ' ' + t('It halves every {every} blocks: #{at} pays {reward}, like Bitcoin’s halving every 210,000 blocks.', { every: halving.every, at: halving.at, reward: halving.reward }) : '')
  }),
  'chain.change': (/** @type {{ kind: string, title: string }} */ mark) => ({
    title: { halving: t('Halving'), check: t('Difficulty check') }[mark.kind] ?? t('Difficulty change'),
    text: mark.title
  }),
  get 'chain.candidate'() { return {
    title: t('Next block'),
    text: t('The block being built now. It does not belong to the chain until a miner finds a valid hash for it. Its controls are in the Next block card below.')
  }; },

  // ---------- block card ----------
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

  // ---------- next block card ----------
  get 'next.title'() { return {
    title: t('Next block'),
    text: t('The block being built right now from the waiting payments. It joins the chain as soon as one miner finds a hash with enough leading zeros.')
  }; },
  'next.difficulty': (/** @type {'mining' | 'repair' | null} */ lock) => ({
    title: t('Difficulty'),
    text: t('How many zeros the block hash must start with. Each extra zero makes mining about 16 times slower.')
      + (lock === 'mining' ? ' ' + t('Locked while a block is being mined.')
        : lock === 'repair' ? ' ' + t('Locked until the chain is valid again.') : '')
  }),
  get 'next.mine-locked'() { return {
    title: t('Chain invalid'),
    text: t('New blocks wait while the chain is invalid: a block on a broken chain would be worthless. Re-mine the affected blocks or undo the edit below first.')
  }; },
  'next.lower': (/** @type {boolean} */ startsNewChain) => ({
    title: t('Lower difficulty'),
    text: startsNewChain
      ? t('One zero fewer starts a new chain (you are asked first). Otherwise easy blocks could make a chain longer without more work, and in Bitcoin the chain with the most work counts.')
      : t('One zero fewer: blocks are found about 16 times faster.')
  }),
  get 'next.raise'() { return {
    title: t('Raise difficulty'),
    text: t('One zero more. A full step takes about 16 times longer, after an automatic adjustment it can be less. High settings can take very long; Pause stops the search.')
  }; },
  get 'next.start-demo'() { return {
    title: t('Start demo'),
    text: t('Mines the first block and shares its reward with the other wallets, so everyone has coins to send. A good first click.')
  }; },
  'next.mine': (shortcut = true) => ({
    title: t('Mine block'),
    text: t('Start the race: every miner tries nonce after nonce until one finds a hash with enough leading zeros. The winner adds the block and earns the reward.')
      + (shortcut ? ' ' + t('Shortcut: M.') : '')
  }),
  get 'next.pause'() { return {
    title: t('Pause'),
    text: t('Stop the search. The unfinished block is dropped; nothing is added to the chain. You can change the difficulty and start again.')
  }; },
  'next.auto-mine': (/** @type {boolean} */ on) => (on
    ? {
        title: t('Auto-mine is on'),
        text: t('After each block is found, the next race starts automatically. Click to stop after the current block.')
      }
    : {
        title: t('Auto-mine'),
        text: t('Keep mining block after block after you select Mine block. Turn on Auto in the Mempool too for a continuous flow of sample payments.')
      }),
  'next.your-name': (locked = false) => ({
    title: t('Your name'),
    text: t('Your miner name on the shared leaderboard. It is written into every block you mine here, and each block is sent to the leaderboard under it. 3–20 characters: A–Z, a–z, 0–9 or hyphens.')
      + (locked ? ' ' + t('Locked while a block is being mined.') : '')
  }),
  'next.miner': (/** @type {string} */ name) => ({
    title: name,
    text: t('Click for {name}’s share of the hashpower, which is its chance to win the next block, and its newest guesses. Between races you can also rename it.', { name })
  }),
  get 'next.progress'() { return {
    title: t('Leading zeros'),
    text: t('How many leading zeros this miner’s last hash had when the race ended. Only the winner’s last hash was valid.')
  }; },
  get 'next.live-progress'() { return {
    title: t('Live search'),
    text: t('The hash changes with each attempt; every attempt has the same chance. Peak and the bar show the most leading zeros of the last second. A full bar is not yet a win: the hash must also not be above the target.')
  }; },
  'next.back': (/** @type {string} */ name, /** @type {boolean} */ backed) => (backed
    ? {
        title: t('You back {name}', { name }),
        text: t('Your pick for the race. Click again to withdraw.')
      }
    : {
        title: t('Back {name}', { name }),
        text: t('Bet on {name} to win the next race, just for fun: nothing is at stake. More hashpower means better odds, never a sure win.', { name })
      }),
  'next.create-miner': (/** @type {boolean} */ full) => (full
    ? { title: t('Create miner'), text: t('At most {max} miners race in this simulation.', { max: MAX_MINERS }) }
    : { title: t('Create miner'), text: t('Add another simulated miner to the race, up to {max} in total. It joins with the next block, with an equal share of the hashpower and with no coins.', { max: MAX_MINERS }) }),
  get 'next.hashpower'() { return {
    title: t('Hashpower'),
    text: t('This miner’s share of all hashpower: how many hashes it tries compared with the others, and so its chance to find the next block. The other miners’ shares adjust proportionally. Works during a race too. In Bitcoin, this is the miner’s share of the network’s total hash rate.')
  }; },
  get 'next.normal-speed'() { return {
    title: t('Normal speed'),
    text: t('End slow motion: the race runs at full speed again. Slow motion also ends when you close the miner details or the block is found.')
  }; },
  'next.all-streams': (/** @type {boolean} */ on) => (on
    ? { title: t('Hide streams'), text: t('Fold the miners’ attempt lists away again.') }
    : { title: t('All streams'), text: t('Every miner’s newest guesses side by side. More hashpower makes a list run faster.') }),
  'next.remine': (/** @type {number} */ index, /** @type {number} */ target, shortcut = true) => ({
    title: t('Re-mine block #{index}', { index }),
    text: t('Link this block to the one before it and find a nonce whose hash starts with {target}. That gives it a new hash, so the block after it must be re-mined too. This is why rewriting history costs so much work.', { target })
      + (shortcut ? ' ' + t('Shortcut: M.') : '')
  }),
  get 'next.undo-edit'() { return {
    title: t('Undo edit'),
    text: t('Put the original payment back. A broken signature or rule cannot be fixed by re-mining, only by undoing the change.')
  }; },
  get 'next.repair-order'() { return {
    title: t('Re-mine order'),
    text: t('The blocks that need a new nonce, in order. Each re-mine changes a hash that the next block stores, so the work walks forward one block at a time.')
  }; },

  // ---------- mempool ----------
  get 'mempool.title'() { return {
    title: t('Mempool'),
    text: t('The waiting room (memory pool) for payments that are signed but not yet in a block. The next block’s miner picks from here.')
  }; },
  get 'mempool.new'() { return {
    title: t('New transaction'),
    text: t('Send coins from one wallet to another. The payment waits here until a mined block includes it.')
  }; },
  'mempool.auto': (/** @type {boolean} */ on) => (on
    ? {
        title: t('Auto-transact is on'),
        text: t('Sample payments between wallets with coins keep the mempool filled. Click to stop; payments already waiting stay.')
      }
    : {
        title: t('Auto-transact'),
        text: t('Fill an empty mempool with random sample payments between wallets that have coins. It waits while a block is mined.')
      }),
  'mempool.space': { get title() { return t('Block space'); }, get text() { return t('A block has limited room: here 1,300 bytes for payments, in Bitcoin about a million. The miner takes the highest fees per byte first and counts payments that depend on each other together. The rest waits.'); } },
  get 'mempool.from'() { return {
    title: t('From'),
    text: t('The wallet that pays. It signs the payment with its private key and needs enough coins.')
  }; },
  get 'mempool.to'() { return {
    title: t('To'),
    text: t('The wallet that receives the coins.')
  }; },
  get 'mempool.amount'() { return {
    title: t('Amount'),
    text: t('How much to send. The coin is virtual: no real money moves.')
  }; },
  get 'mempool.reference'() { return {
    title: t('Reference'),
    text: t('An optional note, like a payment reference. It is stored in the transaction and can be read by anyone.')
  }; },
  'mempool.fee-rate': { get title() { return t('Fee rate'); }, get text() { return t('What you pay per byte of the payment’s size, in satoshis (sat/B). One satoshi is 0.00000001 coin. A higher rate can help, but does not guarantee a place. The miner gets the fee if the payment is included.'); } },
  get 'mempool.add'() { return {
    title: t('Add to mempool'),
    text: t('Sign the payment and put it in the mempool. It is confirmed once a mined block includes it.')
  }; },
  'mempool.wait': (/** @type {import('../blockTemplate').WaitReason} */ reason) => ({ title: { full: t('Block full'), parent: t('Waits for another payment'), invalid: t('Invalid after an edit') }[reason], text: {
    full: t('No room left for this payment. The miner takes higher fees per byte first. If a payment depends on another waiting one, both count together.'),
    parent: t('This payment spends coins from another payment that is still waiting (its parent). The parent must be included first.'),
    invalid: t('Your edit changed a coin this payment depends on. Undo the edit to make the payment valid again.')
  }[reason] }),
  'next.start-mission': (/** @type {string} */ title) => ({
    title: t('Start mission'),
    text: t('Opens the missions beside the simulator and marks where the next step of “{title}” happens. Missions are short guided experiments; you can hide them again any time and keep your progress.', { title })
  }),
  get 'next.payment'() { return {
    title: t('View transaction'),
    text: t('Open the payment recorded in this block to see the recipient, amount and transaction ID.')
  }; },
  get 'mempool.tx'() { return {
    title: t('Pending payment'),
    text: t('Select this payment to follow it. See which coins it spends, what it pays in fees and whether the next block includes it.')
  }; },
  get 'mempool.receipt'() { return {
    text: t('Click for its details: which coins it spends, the change back to the sender and the fee.')
  }; },
  get 'mempool.coinbase'() { return {
    title: t('Coinbase → winner'),
    text: t('When the next block is found, its coinbase pays the winning miner the new block reward plus fees from included payments.')
  }; },

  // ---------- wallets ----------
  get 'wallets.title'() { return {
    title: t('Wallets'),
    text: t('Everyone in the simulation. A wallet holds a private key that signs payments. Its balance is the sum of its unspent coins in mined blocks; waiting payments do not count yet. Miners are wallets too.')
  }; },
  get 'wallets.create'() { return {
    title: t('Create wallet'),
    text: t('Add an empty wallet, then send it coins from another wallet.')
  }; },
  'wallets.row': (/** @type {string} */ name) => ({
    title: name,
    text: t('Open {name}’s wallet: its balance, the coins it owns, its address and keys, and every payment it made or received.', { name })
  }),

  // ---------- activity ----------
  get 'activity.title'() { return {
    title: t('Activity'),
    text: t('Payments that are confirmed: they are in a mined block. Newest first.')
  }; },
  get 'activity.times'() { return {
    title: t('Block times'),
    text: t('How long each block took to find, with the average and the target. Every 10 blocks the difficulty adjusts to bring the average closer to the target.')
  }; },

  // ---------- settings ----------
  get 'settings.coin'() { return {
    title: t('Coin name'),
    text: t('Just a label for the virtual coin. It changes nothing in the rules.')
  }; },
  get 'settings.difficulty'() { return {
    title: t('Mining difficulty'),
    text: t('How many zeros a block hash must start with. Each step makes mining about 16 times slower on average. Raising difficulty keeps the chain. Lowering it manually starts a new one.')
  }; },
  'settings.halving': { get title() { return t('Halving interval'); }, get text() { return t('At each multiple of this interval the new coins per block halve, not the fees. Bitcoin’s interval is 210,000 blocks.'); } },
  get 'settings.block-time'() { return {
    title: t('Target block time'),
    text: t('Choose a preset or enter 1–600 seconds. Every 10 blocks mining gets harder or easier, so that blocks take about this long on average.')
  }; },
  get 'settings.challenge'() { return {
    title: t('Leading zeros'),
    text: t('Mine with a fixed number of leading zeros. The target then no longer adjusts to the block time. Auto turns the adjustment back on.')
  }; },
  get 'settings.bitcoin-time'() { return {
    title: t('10 min'),
    text: t('Bitcoin targets an average of 10 minutes per block. Individual blocks can take more or less time.')
  }; },
  get 'settings.shortcut'() { return {
    title: t('Mining shortcut'),
    text: t('M starts mining or re-mining between races. Turn this off if single-letter shortcuts interfere with speech input or assistive technology. The mining button always works.')
  }; }
};
