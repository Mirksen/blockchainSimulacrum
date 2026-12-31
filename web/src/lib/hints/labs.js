import { locale, t } from '../../i18n.js';
import { BLOCK_WORK, ROUND_LIMIT } from '../forkLab';
import { SEARCH_LIMIT } from '../hashLab';
import { createHints } from './index';

// Hints for the Hash lab and the Chain lab (HashLab, TextHashLab, ChainLab, ForkExperiment,
// MerkleProof). Format and tone: see ./index.js. The catalog ships with the labs, not with
// the first page: the labs take `hint` and `term` from here.

const formatNumber = (/** @type {number} */ value) => value.toLocaleString(locale());
function zerosText(/** @type {number} */ n) {
  if (n === 1) return t('one zero');
  if (n === 2) return t('two zeros');
  if (n === 3) return t('three zeros');
  return t('{n} zeros', { n });
}

export const LAB_HINTS = {
  'shipping.question': { get text() { return t('Choose when to send the goods, then compare how often the payment disappears at two different waiting times.'); } },
  'shipping.choice': (/** @type {number} */ index) => ({ text: index === 0
    ? t('Send the goods as soon as the payment is announced, before it appears in a block.')
    : t('Wait for the block containing your payment and five more blocks built on it.') }),
  'shipping.reason': { get text() { return t('Write down what you expect and why. This text stays in the open exercise.'); } },
  'shipping.compare': (/** @type {boolean} */ ready) => ({ text: ready
    ? t('Run two new samples of 100 orders with the same 25% share. Your manual results stay separate.')
    : t('Choose a shipping time first. Both simulations use the same 25% share.') }),
  'shipping.reset': { get text() { return t('Clear the shipping decision, explanation and comparison so you can try again.'); } },
  'lab.fork.compare': { get text() { return t('Test block count against work in a separate example. The race above keeps its fixed target.'); } },
  'lab.fork.weight': { get text() { return t('Try a harder required target for B. Work is the expected cost of meeting that target, not a count of actual guesses.'); } },
  'lab.fork.invalid': { get text() { return t('Make a payment in B fail its spending rules. See whether more work can rescue that branch.'); } },
  'lab.chain.confirmations': { get title() { return t('Double spend'); }, get text() { return t('Race an attacker who secretly mines a history without your payment. Choose how many confirmations the merchant waits and see how often the payment is reversed.'); } },
  'lab.chain.keys': { get title() { return t('Sign a payment'); }, get text() { return t('Sign a payment with a private key and check it with a public key. See why a changed amount or another person’s key fails the check.'); } },
  get 'lab.text.next'() { return {
    text: t('Try one new number at the end of your text. Each different text counts once, even if you only add one letter.')
  }; },
  get 'lab.text.input'() { return {
    title: t('Your text'),
    text: t('Exactly this text goes into SHA-256. Letters, spaces and numbers all count. Try adding or changing a number until the hash begins with 0.')
  }; },
  get 'lab.text.hash'() { return {
    title: t('SHA-256 hash'),
    text: t('A 64-character fingerprint using 0–9 and a–f. The same text gives the same hash; changing the text changes the hash. Hashing is one-way, not encryption.')
  }; },
  get 'lab.text.nonce'() { return {
    title: t('Nonce'),
    text: t('A number miners change to get another hash. In this text experiment you append it to your text: Hello 1, Hello 2, Hello 3. In a Bitcoin block it has its own field in the header.')
  }; },
  get 'lab.text.difficulty'() { return {
    title: t('Difficulty'),
    text: t('How hard a matching hash is to find. Here you set it with the number of zeros. Each extra zero makes a match about 16 times rarer per attempt.')
  }; },
  get 'lab.text.proof'() { return {
    title: t('Your first proof'),
    text: t('The exact text and hash of your first match found by hand. You can check them with any SHA-256 text tool. Reset clears this proof.')
  }; },
  'lab.text.automate': (/** @type {number} */ limit) => ({
    title: t('Try automatically'),
    // eslint-disable-next-line pow/plural-by-count -- the search stops after thousands of tries
    text: t('The computer tries 1, 2, 3… after a space at the end of your text. It replaces any number already there and stops at the first match or after {limit} tries.', { limit: formatNumber(limit) })
  }),
  get 'lab.text.stop'() { return {
    title: t('Stop trying'),
    text: t('Stop the automated search. The last text tried stays visible, so you can check or edit it by hand.')
  }; },
  get 'lab.text.harder'() { return {
    title: t('Target'),
    text: t('Choose how many zeros the hash must start with. The text and hash stay the same. Each extra zero takes about 16 times as many tries on average.')
  }; },
  get 'lab.text.headers'() { return {
    title: t('Continue to block mining'),
    text: t('Explore the same search idea with a Bitcoin block header: fixed fields plus a changing nonce, hashed twice with SHA-256. This isolated experiment does not mine real coins.')
  }; },
  get 'lab.text.reset'() { return {
    title: t('Reset text experiment'),
    text: t('Clear your text and first proof, stop the search and return to a one-zero target. Nothing changes in the simulator.')
  }; },
  get 'lab.text.back'() { return {
    title: t('Back to text hashing'),
    text: t('Return to the simple text experiment. A running block-header search stops. The simulator stays unchanged.')
  }; },
  // ---------- shared ----------
  get 'lab.back'() { return {
    title: t('Back to Panorama'),
    text: t('Leave the lab and return to Panorama. A running search stops. Nothing you did in the lab changed the simulator’s chain or wallets.')
  }; },

  // ---------- hash lab ----------
  get 'lab.hash.reset'() { return {
    title: t('Reset lab'),
    text: t('Start over with the original message “Hello, block.”, nonce 0 and the starting target. A running search stops, and recorded search results are cleared.')
  }; },
  'lab.hash.message': (/** @type {boolean} */ fixed) => ({
    title: t('Message'),
    text: fixed
      ? t('This message stays fixed for both searches. Its double SHA-256 fills the header’s Merkle root; only the target and nonce differ.')
      : t('This message represents the transactions. Its double SHA-256 fills the header’s Merkle root. Change a character to get a new block hash; undo the edit to restore it.')
  }),
  'lab.hash.nonce': (/** @type {boolean} */ fixed) => ({
    title: t('Nonce'),
    text: fixed
      ? t('The header’s 32-bit counter. The search starts at 0 and increases it once per attempt until a hash meets the target.')
      : t('The header’s 32-bit counter. Change it to try a new hash. Mining repeats these attempts until a hash meets the target.')
  }),
  get 'lab.hash.next-nonce'() { return {
    title: t('Increase the nonce by one'),
    text: t('Add 1 to the nonce and hash again. Each nonce gives an unrelated fingerprint, so you cannot aim for zeros, only try. This is mining by hand; a search does the same much faster.')
  }; },
  get 'lab.hash.fingerprint'() { return {
    title: t('Double SHA-256 fingerprint'),
    text: t('The hash: SHA-256 applied twice, as in Bitcoin. The same input always gives the same 64 characters; any change gives a different result. There is no known way to work backwards from a wanted hash to an input.')
  }; },
  'lab.hash.target': (/** @type {boolean} */ met, /** @type {number} */ zeros, /** @type {boolean} */ error) => {
    if (error) return {
      title: t('Waiting for valid input'),
      text: t('The nonce field holds no whole number from 0 to 4,294,967,295, so nothing new is hashed. The fingerprint shows the last valid input.')
    };
    const start = zerosText(zeros);
    return met ? {
      title: t('Target met'),
      text: t('This fingerprint starts with {start}, as the target asks. This header passes the proof-of-work check: anyone can verify it by hashing the header twice with SHA-256.', { start })
    } : {
      title: t('Target not met'),
      text: t('The target asks for a fingerprint that starts with {start}. This one does not, so as a block it would be rejected. Try other nonces until one fits.', { start })
    };
  },
  get 'lab.hash.target-select'() { return {
    title: t('Target'),
    text: t('How many zeros the fingerprint must start with. Each extra zero makes a match about 16 times rarer, so a search needs about 16 times more attempts on average. The target is hashed too, so changing it changes the fingerprint.')
  }; },
  'lab.hash.find': (/** @type {boolean} */ fromZero) => {
    const start = fromZero ? '0' : t('the nonce shown');
    return {
      title: t('Find a nonce'),
      text: t('Let the computer try nonce after nonce, starting at {start}, until the fingerprint meets the target. It checks at most {limit} candidates and stops at the first match.', { start, limit: formatNumber(SEARCH_LIMIT) })
    };
  },
  get 'lab.hash.stop'() { return {
    title: t('Stop search'),
    text: t('Stop the search now. The nonce field keeps the last candidate tried, so you can go on by hand.')
  }; },
  get 'lab.hash.previous'() { return {
    title: t('Previous hash'),
    text: t('Show the full fingerprint from before your last change, to compare it character by character.')
  }; },
  get 'lab.hash.result-hash'() { return {
    title: t('Hash'),
    text: t('Show the full fingerprint this search found. It meets the target of its row.')
  }; },
  get 'lab.hash.searches'() { return {
    title: t('Proof of work'),
    text: t('Finding a hash below the target takes trial and error. A successful hash does not reveal how many attempts it took. Each search below starts at nonce 0 with the same message.')
  }; },
  get 'lab.hash.preimage'() { return {
    title: t('What exactly are we hashing?'),
    text: t('Show the exact 80 bytes that get hashed, in Bitcoin’s block header format. The Merkle root represents your message; bits encodes the target. Changing either field or the nonce changes the hash.')
  }; },

  // ---------- chain lab: tabs ----------
  get 'lab.chain.repair'() { return {
    title: t('Change the past'),
    text: t('Three linked toy blocks. Change old data, watch the checks fail, then re-mine block after block until the chain is consistent again.')
  }; },
  get 'lab.chain.nodes'() { return {
    title: t('Two nodes'),
    text: t('Deliver blocks to two simulated computers. Each chooses a tip using only the blocks it has received.')
  }; },
  get 'lab.chain.fork'() { return {
    title: t('Competing branches'),
    text: t('Two valid histories compete for new blocks. See which one is followed: only a branch with strictly more proof of work replaces the current one. Also try rewriting history.')
  }; },
  get 'lab.chain.merkle'() { return {
    title: t('Prove a payment'),
    text: t('Check that one payment is inside a block with only the block header and a few hashes, the way a light wallet does, without downloading the other payments.')
  }; },

  // ---------- chain lab: repair ----------
  'lab.chain.status': (/** @type {boolean} */ consistent) => (consistent ? {
    title: t('Chain valid'),
    text: t('Every block passes every check: its stored hash fits its input and starts with a zero, and it stores the hash of the block before it (Block 1: the starting anchor).')
  } : {
    title: t('Chain invalid'),
    text: t('At least one block fails a check, and so does every block after it. Re-mine in order, starting with the first invalid block.')
  }),
  get 'lab.chain.reset'() { return {
    title: t('Reset chain lab'),
    text: t('Put the three example blocks back: original data, nonces, stored hashes and links. A running re-mine stops.')
  }; },
  'lab.chain.open': (/** @type {number} */ number) => ({
    title: t('Look inside Block {number}', { number }),
    text: t('Open this block to see its checks, nonce, stored hash and the hash of the block before it.')
  }),
  'lab.chain.data': (/** @type {number} */ number) => ({
    title: t('Block {number} data', { number }),
    text: t('What this block records; it stands in for payments. Editing it changes the block’s input, but the stored hash stays as it was, so the block fails its checks until you re-mine it.')
  }),
  get 'lab.chain.nonce'() { return {
    title: t('Nonce'),
    text: t('A counter in the block header. Mining found a nonce whose hash meets the target. Changing it breaks the stored hash match. Re-mining searches again from 0.')
  }; },
  'lab.chain.previous': (/** @type {boolean} */ first) => (first ? {
    title: t('Starting anchor'),
    text: t('Block 1 has no block before it, so it stores 64 zeros as its starting point. Its link check compares against that.')
  } : {
    title: t('Previous stored hash'),
    text: t('This header stores the previous block’s hash. Re-mining that block changes its hash and breaks this link.')
  }),
  get 'lab.chain.stored'() { return {
    title: t('Stored hash'),
    text: t('The hash written down when this block was last mined. Editing data or nonce does not update it, so the checks notice a change. A real Bitcoin block does not contain its own hash: every node computes it and compares it with the next block.')
  }; },
  'lab.chain.check-hash': (/** @type {boolean} */ ok) => (ok ? {
    title: t('Hash matches input'),
    text: t('Hashing this block’s current input (data, nonce, previous stored hash and the other header fields) gives exactly the stored hash.')
  } : {
    title: t('Hash does not match input'),
    text: t('Hashing the current input gives a different hash than the stored one: something changed after mining. Re-mining finds a new nonce and stores the new hash.')
  }),
  'lab.chain.check-target': (/** @type {boolean} */ ok) => (ok ? {
    title: t('Stored hash meets target'),
    text: t('The stored hash starts with a zero, the target for every toy block. That is its proof of work.')
  } : {
    title: t('Stored hash misses target'),
    text: t('The stored hash misses the target, so it fails the proof-of-work check.')
  }),
  'lab.chain.check-link': (/** @type {boolean} */ ok) => (ok ? {
    title: t('Previous link matches'),
    text: t('The previous stored hash equals the stored hash of the block before (for Block 1: the starting anchor). The link holds.')
  } : {
    title: t('Previous link does not match'),
    text: t('This block still stores the old hash of the block before it, which was re-mined and got a new one. Re-mine this block to take in the new link.')
  }),
  'lab.chain.check-ancestors': (/** @type {boolean} */ ok) => (ok ? {
    title: t('Earlier blocks valid'),
    text: t('Every block before this one passes its checks.')
  } : {
    title: t('Earlier block invalid'),
    text: t('A block before this one fails a check. A block is only valid on top of valid blocks, so re-mine the earlier one first.')
  }),
  'lab.chain.remine': (/** @type {number} */ number) => ({
    title: t('Re-mine Block {number}', { number }),
    text: t('Search nonces from 0 until Block {number}’s hash starts with a zero (at most {limit} tries), then store that hash and the current link to the block before. A new hash breaks the next block’s link.', { number, limit: formatNumber(SEARCH_LIMIT) })
  }),
  get 'lab.chain.stop'() { return {
    title: t('Stop search'),
    text: t('Stop this re-mine. No block changes: a new hash is stored only when a search succeeds.')
  }; },
  'lab.chain.inspect': (/** @type {number} */ number) => ({
    title: t('Inspect Block {number} input', { number }),
    text: t('Show the exact 80 bytes hashed for Block {number}: version, previous stored hash, Merkle root (a hash of the data), time, target and nonce.', { number })
  }),

  // ---------- chain lab: competing branches ----------
  get 'lab.fork.rounds'() { return {
    title: t('New blocks'),
    text: t('The experiment mines at most {limit} new blocks in total, on either branch.', { limit: ROUND_LIMIT })
  }; },
  get 'lab.fork.competition'() { return {
    title: t('Competition'),
    text: t('Both branches share two blocks, then each has its own third block: equal work. Mining decides which pulls ahead. Choosing a scenario restarts the experiment.')
  }; },
  get 'lab.fork.rewrite'() { return {
    title: t('Rewrite history'),
    text: t('The attacker’s case: the alternative changes the first payment, so it starts over with 1 block against 3. It must catch up and then get ahead. Choosing a scenario restarts the experiment.')
  }; },
  get 'lab.fork.power'() { return {
    title: t('Alternative hash power'),
    text: t('The alternative’s share of mining attempts; the original gets the rest. This sets the odds of finding the next block, not a guarantee. Changing it stops the search and keeps finished blocks.')
  }; },
  'lab.fork.run': (/** @type {'run' | 'stop' | 'done' | 'retry'} */ state) => ({
    run: {
      title: t('Run experiment'),
      text: t('Mine block after block until {limit} new blocks exist. Each block goes to whichever branch finds a valid hash first; watch which history stays selected.', { limit: ROUND_LIMIT })
    },
    stop: {
      title: t('Stop experiment'),
      text: t('Stop mining. Finished blocks stay; the block being searched is dropped.')
    },
    retry: {
      title: t('Retry experiment'),
      text: t('The last search failed. Finished blocks are safe; this mines on from where it stopped.')
    },
    done: {
      title: t('Experiment complete'),
      text: t('All {limit} new blocks are mined. Reset the fork experiment to start again.', { limit: ROUND_LIMIT })
    }
  }[state]),
  'lab.fork.mine-one': (/** @type {boolean} */ done) => ({
    title: t('Mine one block'),
    text: done
      ? t('All {limit} new blocks are mined. Reset the fork experiment to start again.', { limit: ROUND_LIMIT })
      : t('Mine a single block, then stop. Whichever branch finds a valid hash first gets it.')
  }),
  get 'lab.fork.reset'() { return {
    title: t('Reset fork experiment'),
    text: t('Start this scenario over with its starting blocks. A running search stops; the hash power setting stays.')
  }; },
  get 'lab.fork.attempts'() { return {
    title: t('Attempts and switches'),
    text: t('Attempts: how many hashes the last search needed to find a block, which is luck. A selection switch happens when the other branch gets more work and is followed instead. In Bitcoin this is called a reorganization (reorg).')
  }; },
  'lab.fork.selected': (/** @type {boolean} */ selected) => (selected ? {
    title: t('Selected history'),
    text: t('The history this local network model follows now: the fully valid branch with the most accumulated work. On a tie the current one stays.')
  } : {
    title: t('Competing history'),
    text: t('A valid history that is not followed now. It replaces the selected one only with strictly more accumulated work.')
  }),
  get 'lab.fork.work'() { return {
    title: t('Work units'),
    text: t('Work is the expected effort. One leading zero takes {work} tries on average, so each valid block adds {work} units, even if it was found on the first try or has extra zeros. The shared blocks count too.', { work: BLOCK_WORK })
  }; },
  // ---------- chain lab: prove a payment ----------
  'lab.merkle.reset-proof': { get title() { return t('Reset proof'); }, get text() { return t('Restore the transaction you opened and its original sibling hashes from this copy. The copied header stays fixed; this does not undo an edit made in Panorama.'); } },
  get 'lab.merkle.txid'() { return {
    title: t('Transaction ID'),
    text: t('This hash comes from the copied raw transaction bytes. Edit one hexadecimal character to try a different transaction ID against the same header and sibling hashes. Reset proof restores it.')
  }; },
  get 'lab.merkle.reset'() { return {
    title: t('Reset example'),
    text: t('Back to the 16-payment block with transaction 5 chosen. Undoes every edit to the payment text and the sibling hashes.')
  }; },
  'lab.merkle.size': (/** @type {number} */ size) => {
    const count = formatNumber(size);
    return {
      // eslint-disable-next-line pow/plural-by-count -- the smallest of BLOCK_SIZES is 4
      title: t('{count} transactions', { count }),
      // eslint-disable-next-line pow/plural-by-count -- the smallest of BLOCK_SIZES is 4
      text: t('A block with {count} payments. The proof needs one sibling hash per tree level: {levels} here. Doubling the payments adds only one hash.', { count, levels: Math.ceil(Math.log2(size)) })
    };
  },
  get 'lab.merkle.saving'() { return {
    title: t('Proof size'),
    text: t('What a light wallet needs to check this one payment: the payment, a few sibling hashes and the 80-byte header, instead of every payment in the block.')
  }; },
  'lab.merkle.tx': (/** @type {number} */ position) => ({
    title: t('Tx {position}', { position }),
    text: t('Prove transaction {position}: its proof path appears below. Choosing a payment undoes your edits.', { position })
  }),
  get 'lab.merkle.pick'() { return {
    title: t('Transaction number'),
    text: t('Which payment to prove, counted from 0. The proof does not need the text of the other payments. A new number undoes your edits.')
  }; },
  get 'lab.merkle.header'() { return {
    title: t('Block header'),
    text: t('A light wallet can check inclusion using the transaction ID, its sibling hashes and the Merkle root in an 80-byte header. This alone does not validate the transaction or chain.')
  }; },
  get 'lab.merkle.root'() { return {
    title: t('Merkle root'),
    text: t('One hash that sums up every payment in the block: hash each payment, then hash those hashes in pairs, level by level, until one is left. Change any payment and the root changes.')
  }; },
  get 'lab.merkle.block-hash'() { return {
    title: t('Block hash'),
    text: t('The double SHA-256 of the 80 header bytes. A mined header must meet its proof-of-work target. The Merkle root is in the header, so the block hash depends on every payment too.')
  }; },
  get 'lab.merkle.inspect'() { return {
    title: t('Inspect the 80 header bytes'),
    text: t('Show the header field by field as raw bytes. The Merkle root above is one of the fields.')
  }; },
  get 'lab.merkle.text'() { return {
    title: t('Payment text'),
    text: t('The payment to prove. Its txid (transaction ID) is the double SHA-256 of this text. Change one character and the proof no longer reaches the header’s Merkle root.')
  }; },
  get 'lab.merkle.path'() { return {
    title: t('Proof path'),
    text: t('The way from the payment up to the root. At each level the current hash is paired with one sibling hash from the proof and hashed again; the last result must equal the Merkle root.')
  }; },
  'lab.merkle.sibling': (/** @type {'left' | 'right'} */ side) => {
    const order = side === 'left' ? t('left, so it goes before') : t('right, so it goes after');
    return {
      title: t('Sibling hash'),
      text: t('The neighbor hash at this tree level, part of the proof. It sits on the {order} the current hash when the two are hashed together. Edit it to see the proof fail above.', { order })
    };
  },
  get 'lab.merkle.computed'() { return {
    title: t('Computed root'),
    text: t('The root calculated from the transaction ID and sibling hashes. Matching the header’s Merkle root proves inclusion, not transaction validity.')
  }; }
};

export const { hint, term } = createHints(LAB_HINTS);
