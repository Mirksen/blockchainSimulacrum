import { t } from '../i18n.js';
// One mission track in four chapters (CHAPTERS): the six-scene Basics course
// (view 'basics'), the guided lab experiments and the workbench missions
// (web/DESIGN.md, "Existing features in the workbench" and "Mission rail").
// Pure module: no React, no DOM. Storage is only touched through the object passed
// to load() and save().
//
// Completion is a set of mission ids, not an in-order prefix. A learner may skip
// missions (skip(), setSkipped()); the active mission is the first one in track order
// that is neither completed nor skipped. Text fields may be a string or { plain, technical }
// (textOf()).
//
// Events are plain objects with a `type` (LessonEvent). Only the active mission's current step
// can advance. Everything else is free play and leaves progress untouched.

/**
 * @import { ForkScenario, BranchId } from './forkLab'
 * @import { WaitReason } from './blockTemplate'
 * Text for both tones, or one per tone (textOf).
 * @typedef {string | { readonly plain: string, readonly technical: string }} Text
 * @typedef {typeof CHAPTERS[number]['id']} ChapterId
 * @typedef {keyof typeof SOLUTIONS} MissionId
 * @typedef {'basics' | 'hash-lab' | 'chain-lab' | 'workbench'} MissionView
 * @typedef {'repair' | 'fork' | 'merkle' | 'nodes' | 'confirmations' | 'keys'} ChainExperiment  A tab of the Chain lab.
 * @typedef {'plain' | 'technical'} Tone
 * `target` names the element the step needs (components/workbench/CoachMark.jsx), `coach` the words at its mark.
 * @typedef {{ readonly id: string, readonly coach?: string, readonly text: Text, readonly target: string }} Step
 * @typedef {{ readonly id: MissionId, readonly title: string, readonly chapter: ('basics' | 'proof-of-work' | 'simulator' | 'deeper'),
 *   readonly view: MissionView, readonly hintKey?: string, readonly steps: readonly Step[], readonly hint: Text, readonly result: Text,
 *   readonly reward: { readonly xp: number, readonly badge?: string } }} Mission
 * What a view reports: an action of the learner, or a result.
 * @typedef {{ type: 'copy_tried', kind: 'photo' | 'double-spend' | 'rejected' }
 *   | { type: 'fingerprint_made', hash: string, baseline?: boolean }
 *   | { type: 'fingerprints_compared', changed: number, left: string, right: string }
 *   | { type: 'manual_hash_found', hash: string }
 *   | { type: 'draw_finished', winner: string, rolls: number }
 *   | { type: 'seals_checked', valid: boolean, edited: boolean, page: number, zeros: number, pageOneBroken: boolean }
 *   | { type: 'seals_repaired', valid: boolean, hashes: number, zeros: number, pageOneWasBroken: boolean }
 *   | { type: 'lesson_reset' }} BasicsEvent
 * `fork_reset`: the Chain lab switched to another experiment.
 * @typedef {{ type: 'work_found', difficulty: number, attempts: number }
 *   | { type: 'chain_checked', consistent: boolean, changedFirstBlock: boolean }
 *   | { type: 'fork_round', scenario: ForkScenario, rounds: number, originalWork: number, alternativeWork: number,
 *     selected: BranchId | null, reorganized: boolean }
 *   | { type: 'fork_reset' }
 *   | { type: 'merkle_checked', root: string, txid: string, valid: boolean, malformed: boolean, editedSibling: boolean, failedAt: number | null }
 *   | { type: 'nodes_revealed', stage: 'tie' | 'extend' | 'switch', prediction: string, correct: boolean }
 *   | { type: 'double_spend_run', share: number, confirmations: number, attempts: number, reversed: number }
 *   | { type: 'signature_checked', valid: boolean, signer: string, checkedWith: string, messageChanged: boolean, signatureChanged: boolean }} LabEvent
 * Of the simulator. `reset` starts a new chain; a difficulty change with `manual` is the learner's own and counts for nothing.
 * @typedef {{ type: 'transaction_created' | 'edit_undone' | 'reset' }
 *   | { type: 'miner_backed', name: string }
 *   | { type: 'block_mined', backedWon: boolean | null, epoch: number }
 *   | { type: 'block_tampered', blockIndex: number, signed: boolean, newest: boolean }
 *   | { type: 'block_remined', blockIndex: number, chainValid: boolean, hashesAndLinksValid: boolean, signatureInvalid: boolean, editPresent: boolean }
 *   | { type: 'fee_market_checked', chainValid: boolean, waiting: { txid: string, reason: WaitReason | undefined, rate: number | null }[],
 *     packages: { parent: string, child: string, higherFee: boolean, selected: boolean }[], acceptedBlock: string | null, confirmed: string[] }
 *   | { type: 'difficulty_changed', direction: 'up' | 'down', manual?: boolean }} WorkbenchEvent
 * The learner's answer before a mission (`predict`) and after it (`explain`).
 * @typedef {{ type: 'predict' | 'explain', id: MissionId, choice: number }} AnswerEvent
 * @typedef {BasicsEvent | LabEvent | WorkbenchEvent | AnswerEvent} LessonEvent
 * What a rule remembers between its steps. Every rule keeps other facts, so their types are open.
 * @typedef {Record<string, any>} Facts
 * @typedef {{ step: number, data: Facts } | null} Advance
 */

export const STORAGE_KEY = 'proofofwork-missions';
export const PROGRESS_VERSION = 2;

/** @type {<Value>(value: Value) => Value} */
const freeze = value => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};

export const CHAPTERS = freeze([
  { id: 'basics', get title() { return t('Basics'); } },
  { id: 'proof-of-work', get title() { return t('Proof of work'); } },
  { id: 'simulator', get title() { return t('The simulator'); } },
  { id: 'deeper', get title() { return t('Going deeper'); } }
]);

/** @type {readonly Mission[]} */
export const MISSIONS = freeze([
  {
    id: 'copy-problem', get title() { return t('The copy problem'); }, chapter: 'basics', view: 'basics',
    steps: [
      { id: 'send-photo', get coach() { return t('send photo'); }, get text() { return t('Send the photo to Bob.'); }, target: 'basics.copy-photo' },
      { id: 'double-spend', get coach() { return t('double spend'); }, get text() { return t('Send the coin to Bob, then the same coin to Carol.'); }, target: 'basics.copy-coin' },
      { id: 'use-list', get coach() { return t('use list'); }, get text() { return t('Turn on the shared list and try again.'); }, target: 'basics.copy-list' }
    ],
    hint: {
      get plain() { return t('Sending a photo makes a copy. Look at what Alice still has.'); },
      get technical() { return t('Sending data creates a copy. Without rules for ownership, a digital coin could be spent twice.'); }
    },
    result: {
      get plain() { return t('Digital files are easy to copy. A shared list stops the same coin being spent twice, but only if nobody can quietly change it. Next, meet the tool that reveals every change: the fingerprint.'); },
      get technical() { return t('Without a shared, ordered ledger the same coin can be spent twice. The remaining question is who may append to that ledger when nobody is in charge.'); }
    },
    reward: { xp: 10 }
  },
  {
    id: 'see-a-fingerprint', get title() { return t('Take a fingerprint'); }, chapter: 'basics', view: 'basics',
    steps: [
      { id: 'type-text', get coach() { return t('type text'); }, get text() { return t('Type a message, then choose “Use this text”.'); }, target: 'basics.text' },
      { id: 'repeat-text', get coach() { return t('repeat text'); }, get text() { return t('Change it, then type your first text again. The same fingerprint returns.'); }, target: 'basics.text' }
    ],
    get hint() { return t('A hash is a fingerprint of data: a short code calculated from every character.'); },
    result: {
      get plain() { return t('The same text always gives the same fingerprint, on every computer. Its technical name is hash. Bitcoin uses this kind, called SHA-256: always 64 characters, 0–9 and a–f.'); },
      get technical() { return t('The same bytes always give the same hash. Here we turn text into UTF-8 bytes and show the 256 bits as 64 digits (0–9 and a–f).'); }
    },
    reward: { xp: 10 }
  },
  {
    id: 'change-one-letter', get title() { return t('One letter, everything changes'); }, chapter: 'basics', view: 'basics',
    steps: [
      { id: 'change-one', get coach() { return t('change one'); }, get text() { return t('Change one character in your copy.'); }, target: 'basics.compare' },
      { id: 'keep-small', get coach() { return t('keep small'); }, get text() { return t('Try three more versions, each one character away from the original.'); }, target: 'basics.compare' }
    ],
    get hint() { return t('Add a zero, swap a letter, add a space. Watch the counter.'); },
    result: {
      get plain() { return t('One changed letter gives a completely new fingerprint. About 60 of 64 characters differ. The rest match by chance, because there are only 16 different characters.'); },
      get technical() { return t('A tiny edit typically changes about half the bits. Each digit shows four bits, so even one flipped bit changes that digit. Expect about 60 of 64 digits to differ, not 32.'); }
    },
    reward: { xp: 10 }
  },
  {
    id: 'change-fingerprint', get title() { return t('Guess a fingerprint'); }, chapter: 'basics', view: 'basics',
    steps: [
      {
        id: 'change-message', get coach() { return t('change message'); },
        text: {
          get plain() { return t('Roll until the fingerprint starts with 0: add a number to your text and keep changing it.'); },
          get technical() { return t('Find a text whose SHA-256 hash starts with 0: append a number and increment it.'); }
        },
        target: 'basics.guess'
      }
    ],
    get hint() { return t('Each new text is a fresh roll of a 16-sided die. The same text always lands the same way.'); },
    result: {
      get plain() { return t('Finding a match takes trial and error. Checking it takes one hash of the text. A valid result shows that the text meets the rule; it does not reveal how many tries it took.'); },
      get technical() { return t('Finding a matching input takes trial and error; verifying it costs one hash. A valid result does not reveal the exact number of attempts.'); }
    },
    reward: { xp: 20 }
  },
  {
    id: 'why-guess', get title() { return t('Why would anyone guess?'); }, chapter: 'basics', view: 'basics',
    steps: [
      { id: 'run-draw', get coach() { return t('run draw'); }, get text() { return t('Run the draw for the next page.'); }, target: 'basics.draw' },
      { id: 'run-again', get coach() { return t('run again'); }, get text() { return t('Run two more draws. Does the same writer always win?'); }, target: 'basics.draw' }
    ],
    hint: {
      get plain() { return t('Three writers want to add the next page. Nobody is in charge, so the dice decide.'); },
      get technical() { return t('Leader election without a leader: every hash is a lottery ticket, so influence follows work, not the number of identities.'); }
    },
    result: {
      get plain() { return t('The work is like postage for a page: the first writer to find a match writes it and earns the reward. Everyone else checks the match, and that no coin on the page was already spent.'); },
      get technical() { return t('Proof of work picks the next writer by lottery and prices every page: writing costs work, verifying costs one hash. The same idea was first proposed as postage against e-mail spam.'); }
    },
    reward: { xp: 20 }
  },
  {
    id: 'sealed-pages', get title() { return t('Sealed pages'); }, chapter: 'basics', view: 'basics',
    steps: [
      { id: 'break-seal', get coach() { return t('break seal'); }, get text() { return t('With Guessing off, change the text on page 1. Which seal stops fitting?'); }, target: 'basics.page-1' },
      { id: 'repair-free', get coach() { return t('re-seal free'); }, get text() { return t('Re-seal with Guessing still off. Count the tries.'); }, target: 'basics.repair' },
      { id: 'repair-work', get coach() { return t('re-seal work'); }, get text() { return t('Set Guessing to 3 zeros, change page 1, then choose Re-seal.'); }, target: 'basics.repair' }
    ],
    get hint() { return t('Every seal includes the seal of the page before it, so a change travels forward.'); },
    result: {
      get plain() { return t('Nobody repairs pages in Bitcoin. Only a forger would re-seal them, and guessing (proof of work) makes that expensive: the changed page and all later ones. Everyone checks for themselves and stays with the valid chain that holds the most work.'); },
      get technical() { return t('A hash chain alone is cheap to recompute. Proof of work makes rewriting cost the work of every later block again. Nodes check for themselves and stay with the valid chain that holds the most work.'); }
    },
    reward: { xp: 30, get badge() { return t('Basics'); } }
  },
  {
    id: 'earn-proof-of-work', get title() { return t('Earn a proof of work'); }, chapter: 'proof-of-work', view: 'hash-lab',
    steps: [
      {
        id: 'one-zero', get coach() { return t('One zero'); },
        text: {
          get plain() { return t('Let the computer roll for you: find a lucky number (nonce) for one leading zero.'); },
          get technical() { return t('Find a nonce for one leading zero.'); }
        },
        target: 'hash-lab.search'
      },
      {
        id: 'two-zeros', get coach() { return t('Two zeros'); },
        text: { get plain() { return t('Ask for two zeros and roll again.'); }, get technical() { return t('Choose two zeros and search again.'); } },
        target: 'hash-lab.search'
      }
    ],
    hint: {
      get plain() { return t('Both searches use the same message and start at lucky number 0, so only the difficulty differs.'); },
      get technical() { return t('Both searches use the same message and start at nonce 0.'); }
    },
    result: {
      get plain() { return t('One more zero means about 16 times as many tries on average. Repeat the exact same search and you get the same answer: the computer tries the same numbers in order.'); },
      get technical() { return t('Both searches start at nonce 0. The target is part of the header, so changing it changes the hashes too. One more hex zero multiplies expected attempts by about 16, not the length of any one search.'); }
    },
    reward: { xp: 40, get badge() { return t('First proof'); } }
  },
  {
    id: 'change-the-past', get title() { return t('Change the past'); }, chapter: 'proof-of-work', view: 'chain-lab',
    steps: [
      {
        id: 'edit-block', get coach() { return t('edit block'); },
        text: { get plain() { return t('Change Block 1’s data. A block is the page from the course.'); }, get technical() { return t('Edit Block 1’s data.'); } },
        target: 'chain-lab.block-1'
      },
      {
        id: 'repair-chain', get coach() { return t('re-mine blocks'); },
        text: {
          get plain() { return t('Keep the change, then re-mine Blocks 1, 2 and 3 in order: each needs a new lucky number.'); },
          get technical() { return t('Keep your edit, then re-mine Blocks 1, 2 and 3 in order.'); }
        },
        target: 'chain-lab.remine'
      }
    ],
    hint: {
      get plain() { return t('This is Sealed pages with real blocks: re-mining a block changes its hash (its seal), so the next block’s link breaks until you re-mine that one too.'); },
      get technical() { return t('Each re-mine changes a hash, so the next block’s link breaks until you re-mine that block too.'); }
    },
    result: {
      get plain() { return t('The same lesson as Sealed pages, now with real block headers: a change breaks the chain, and hiding it has to be paid block by block. This toy chain shows links and work, not signatures or a network.'); },
      get technical() { return t('Changing an earlier block invalidates the chain. Re-mining it changes what the next block must link to, so the work travels forward. This toy chain shows links and work, not signatures or network consensus.'); }
    },
    reward: { xp: 60, get badge() { return t('Chain mender'); } }
  },
  {
    id: 'send-first-coin', get title() { return t('Send your first coin'); }, chapter: 'simulator', view: 'workbench',
    steps: [
      {
        id: 'new-transaction',
        text: {
          get plain() { return t('Use + Transaction to send coins from one wallet to another.'); },
          get technical() { return t('Use + Transaction to queue a payment.'); }
        },
        target: 'workbench.new-transaction'
      }
    ],
    hint: {
      get plain() { return t('Think of paying with a banknote. You spend it whole and get change. The wallet keeps the keys to spend; the list records the coins.'); },
      get technical() { return t('The form shows which coins it spends. What the payment does not use comes back as change, and a small fee goes to the miner.'); }
    },
    result: {
      get plain() { return t('The mempool is a waiting room. Your payment can wait through several blocks. Its first confirmation comes when a block on the chosen chain includes it. The coin is virtual.'); },
      get technical() { return t('Your transaction spends whole coins, pays the recipient, returns the change to the sender and leaves a fee for the miner. It waits in the mempool until a mined block includes it. The coin is virtual: no real money moves.'); }
    },
    reward: { xp: 40 }
  },
  {
    id: 'win-mining-race', get title() { return t('Compare two mining races'); }, chapter: 'simulator', view: 'workbench',
    steps: [
      {
        id: 'back-miner', get coach() { return t('back miner'); },
        text: { get plain() { return t('Pick a miner to cheer for with Back.'); }, get technical() { return t('Back a miner.'); } },
        target: 'workbench.back-miner'
      },
      {
        id: 'watch-race', get coach() { return t('watch race'); },
        text: { get plain() { return t('Press Mine block and watch one full draw.'); }, get technical() { return t('Watch one full race.'); } },
        target: 'workbench.mine'
      },
      {
        id: 'compare-winners', get coach() { return t('compare winners'); },
        text: { get plain() { return t('Mine once more. Did the same miner win?'); }, get technical() { return t('Compare the winners of two consecutive races.'); } },
        target: 'workbench.mine'
      }
    ],
    hint: {
      get plain() { return t('This is the draw from the course, with real blocks. A stronger miner rolls more often, but every roll is a fresh chance.'); },
      get technical() { return t('Hash power only shifts the odds. Every try is a fresh chance.'); }
    },
    result: {
      get plain() { return t('Backing a miner only marks your choice. More hash power means more rolls per second, not a sure win. All miners run in your browser.'); },
      get technical() { return t('A miner’s share of attempts affects its odds, not the outcome of a particular race. Backing a miner changes no odds.'); }
    },
    reward: { xp: 60, get badge() { return t('Backer'); } }
  },
  {
    id: 'forge-a-block', get title() { return t('Change a miner’s payout'); }, chapter: 'simulator', view: 'workbench',
    steps: [
      {
        id: 'tamper', get coach() { return t('tamper'); },
        text: {
          get plain() { return t('Open a mined block and lower the reward its miner received (the coinbase), in a block whose coin nobody has spent.'); },
          get technical() { return t('Lower a coinbase amount in a mined block whose coin nobody spent.'); }
        },
        target: 'workbench.selected-block.tamper'
      },
      { id: 'remine-changed', get coach() { return t('remine changed'); }, get text() { return t('Re-mine the changed block.'); }, target: 'workbench.remine' },
      { id: 'remine-later', get coach() { return t('remine later'); }, get text() { return t('Re-mine every later block in order until the chain is valid.'); }, target: 'workbench.remine' }
    ],
    hint: {
      get plain() { return t('Like Sealed pages, in the real simulator. A signature is the owner’s consent to a payment; editing the payment breaks it. Editing a spent coin also invalidates the payment that spends it. The miner’s payout cannot exceed the new coins plus fees. Undo starts over.'); },
      get technical() { return t('Editing a signed transfer invalidates its signature. Editing a spent output also invalidates the transaction that spends it. A coinbase cannot claim more than the new coins plus fees. Undo starts over.'); }
    },
    get result() { return t('The chain is valid again, but only because you redid the work for the changed block and every block after it, and only because a coinbase has no signature and nobody had spent it. On a real network, other miners would have kept adding blocks meanwhile. This simulation has no network.'); },
    reward: { xp: 80, get badge() { return t('Forger'); } }
  },
  {
    id: 'survive-halving', get title() { return t('Watch a halving'); }, chapter: 'simulator', view: 'workbench',
    steps: [
      { id: 'mine-block', get coach() { return t('mine block'); }, get text() { return t('Mine a block and note the new coins, before fees.'); }, target: 'workbench.mine' },
      { id: 'reach-halving', get coach() { return t('reach halving'); }, get text() { return t('Keep mining until the new coins per block halve.'); }, target: 'workbench.mine' }
    ],
    hint: {
      get plain() { return t('Watch the new coins separately from fees. To see the change sooner, set Halving interval to 2 in Settings before your first block here. Set it back to 21 afterwards, or rewards shrink fast.'); },
      get technical() { return t('The subsidy halves at multiples of the interval. Set Halving interval to 2 in Settings to compare sooner, then back to 21. Fees are separate.'); }
    },
    result: {
      get plain() { return t('A halving cuts the new coins per block, called the subsidy, in half. Fees, existing balances and the difficulty stay.'); },
      get technical() { return t('Only the subsidy halves. The maximum payout is subsidy plus fees. Difficulty follows an independent rule.'); }
    },
    reward: { xp: 60, get badge() { return t('Halving survivor'); } }
  },
  {
    id: 'beat-difficulty-adjustment', get title() { return t('Explain a difficulty adjustment'); }, chapter: 'simulator', view: 'workbench',
    steps: [
      {
        id: 'change-pace', get coach() { return t('change pace'); },
        text: {
          get plain() { return t('Watch the pace. Mine until a check makes the search harder or easier.'); },
          get technical() { return t('Mine to an automatic retarget that changes difficulty.'); }
        },
        target: 'workbench.mine'
      }
    ],
    hint: {
      get plain() { return t('In Settings choose 2 s and use Auto. Every 10 blocks the simulator checks the pace and makes the search harder or easier. A note then shows how many attempts a block takes.'); },
      get technical() { return t('Every tenth block the measured mining rate sets a finer target. Its count of leading zeros may stay the same. In Settings choose 2 s and mine to the next check.'); }
    },
    result: {
      get plain() { return t('The simulator adjusted difficulty to bring block times toward the target. Real mining networks can use different rules and much longer intervals.'); },
      get technical() { return t('The difficulty adjusted to bring block times toward the target. Real mining networks can use different adjustment rules and much longer intervals.'); }
    },
    reward: { xp: 100, get badge() { return t('Pace setter'); } }
  },
  {
    id: 'follow-stronger-chain', get title() { return t('Follow the stronger chain'); }, chapter: 'deeper', view: 'chain-lab',
    steps: [
      { id: 'start-rewrite', get coach() { return t('start rewrite'); }, get text() { return t('Choose Rewrite history and mine a block.'); }, target: 'chain-lab.fork-scenario' },
      { id: 'overtake-history', get coach() { return t('overtake history'); }, get text() { return t('Let the rewritten branch overtake the original.'); }, target: 'chain-lab.fork-mine' }
    ],
    hint: {
      get plain() { return t('Work is the average number of tries a block’s target demands. Compare it, not the luckiest hash. Give the alternative 100% of the attempts and mine one block at a time. At a tie, which stays selected? No switch after 12 blocks? Reset the experiment.'); },
      get technical() { return t('Change the alternative branch’s hash power. Equal work keeps the current branch; only strictly more work switches it. No switch after 12 blocks? Reset the experiment.'); }
    },
    get result() { return t('The rewritten branch became the selected history because its valid blocks accumulated more work. This local text model does not forge signatures or move money. While both sides mine, more hash power improves the odds but guarantees no win within twelve blocks.'); },
    reward: { xp: 80, get badge() { return t('Fork watcher'); } }
  },
  {
    id: 'predict-two-nodes', get title() { return t('Predict what two nodes choose'); }, chapter: 'deeper', view: 'chain-lab',
    steps: [
      { id: 'predict-tie', get coach() { return t('predict tie'); }, get text() { return t('Predict which last block (tip) Node 2 selects when both competing blocks arrive, then deliver them.'); }, target: 'chain-lab.nodes-predict' },
      { id: 'predict-switch', get coach() { return t('predict switch'); }, get text() { return t('First predict and deliver block 4A to Node 1. Then do the same for Node 2.'); }, target: 'chain-lab.nodes-predict' }
    ],
    hint: {
      get plain() { return t('Two computers each keep their own copy of the notebook and hear about new pages in a different order. Make your guess before every delivery, then compare it with what each computer does.'); },
      get technical() { return t('Each node selects a tip only from the blocks it has received. Predict before every delivery: equal work keeps the tip a node saw first, strictly more work switches it.'); }
    },
    get result() { return t('With equal work each node kept the block it received first, so the two copies disagreed for a while. When block 4A gave branch A more work, Node 2 switched and both nodes agreed again. Both nodes run in this browser; no network is involved.'); },
    reward: { xp: 60, get badge() { return t('Network watcher'); } }
  },
  {
    id: 'wait-for-confirmations', get title() { return t('Wait for confirmations'); }, chapter: 'deeper', view: 'chain-lab',
    steps: [
      { id: 'accept-unconfirmed', get coach() { return t('accept unconfirmed'); }, get text() { return t('With 0 confirmations, run 100 attempts. Note how many payments reverse.'); }, target: 'chain-lab.confirmations-batch' },
      { id: 'wait-six', get coach() { return t('wait six'); }, get text() { return t('Now wait for 6 confirmations and run 100 attempts at the same attacker share.'); }, target: 'chain-lab.confirmations-batch' }
    ],
    hint: {
      get plain() { return t('A shop hands over the goods after a number of new pages. Meanwhile a cheat secretly writes pages in which the payment never happened. Waiting usually helps against a smaller miner, but a lucky streak can still reverse a payment.'); },
      get technical() { return t('The merchant ships after z confirmations while the attacker mines a private branch without the payment. The attacker wins only if that branch gets strictly more work after shipping. Keep the attacker share between both steps.'); }
    },
    get result() { return t('Compare the model estimates at the same share. Six confirmations reduce the risk here, but even zero reversals in a sample cannot prove safety. The race draws blocks by hash share, not actual mining.'); },
    reward: { xp: 80, get badge() { return t('Patient merchant'); } }
  },
  {
    id: 'get-payment-in', get title() { return t('Get your payment in'); }, chapter: 'deeper', view: 'workbench', hintKey: 'mission.fee-market',
    steps: [
      { id: 'wait-for-space', get coach() { return t('wait for space'); }, get text() { return t('Fill the mempool until a low-fee payment waits because the block is full.'); }, target: 'workbench.new-transaction' },
      { id: 'pay-for-parent', get coach() { return t('pay for parent'); }, get text() { return t('Spend that pending payment in a new transfer with a higher fee rate.'); }, target: 'workbench.new-transaction' },
      { id: 'confirm-package', get coach() { return t('confirm package'); }, get text() { return t('Mine a block that includes both payments.'); }, target: 'workbench.mine' }
    ],
    hint: {
      get plain() { return t('Send a payment at 1 sat/B to a new wallet (sat: the smallest coin unit, B: byte). Add payments at 5 sat/B until it waits. Spend a smaller amount from that wallet at 20 sat/B. The miner compares the pair’s fees per byte.'); },
      get technical() { return t('Send a payment at 1 sat/B to a new wallet, then add transfers at 5 sat/B until it waits. From that wallet send a smaller amount at 20 sat/B. Its child fee can pull both into the block.'); }
    },
    get result() { return t('Your waiting payment and its higher-fee child were mined together. Miners choose packages by fee per byte within 1,300 bytes of payment space here. This is child pays for parent: the child helps pay for its pending ancestor.'); },
    reward: { xp: 80, get badge() { return t('Fee planner'); } }
  },
  {
    id: 'prove-a-payment', get title() { return t('Prove a payment'); }, chapter: 'deeper', view: 'chain-lab', hintKey: 'mission.merkle',
    steps: [
      { id: 'check-path', get coach() { return t('check path'); }, get text() { return t('Choose a payment and follow its proof up to the top hash of the tree (Merkle root) in the header.'); }, target: 'chain-lab.merkle-payment' },
      { id: 'change-sibling', get coach() { return t('change sibling'); }, get text() { return t('Change one character of a neighbor (sibling) hash. Find the first level that differs.'); }, target: 'chain-lab.merkle-sibling' }
    ],
    hint: {
      get plain() { return t('A block’s fingerprint covers its payments through a tree of hashes. A short path through that tree can prove that one payment is included. Choose a transaction, then change one hex character (0–9 or a–f) in a neighbor (sibling) hash, keeping all 64 characters. Reset example starts over.'); },
      get technical() { return t('Choose a transaction to check its real proof. Then replace one hex character (0–9 or a–f) in a sibling, keeping all 64 characters. Reset example starts over.'); }
    },
    get result() { return t('The original path matched the header’s Merkle root. Changing one sibling changed the computed root, with the first diverging level marked. These toy payment texts prove inclusion only; they are not signed transfers.'); },
    reward: { xp: 60, get badge() { return t('Proof reader'); } }
  },
  {
    id: 'sign-a-payment', get title() { return t('Sign a payment'); }, chapter: 'deeper', view: 'chain-lab',
    steps: [
      { id: 'sign-and-check', get coach() { return t('sign and check'); }, get text() { return t('Sign the payment as Alice and check it with Alice’s public key.'); }, target: 'chain-lab.keys-sign' },
      { id: 'change-amount', get coach() { return t('change amount'); }, get text() { return t('Change the amount in the checked payment. Watch the signature stop fitting.'); }, target: 'chain-lab.keys-check' },
      { id: 'sign-as-bob', get coach() { return t('sign as bob'); }, get text() { return t('Sign the same payment as Bob and check it with Alice’s public key.'); }, target: 'chain-lab.keys-sign' }
    ],
    hint: {
      get plain() { return t('A private key signs. Its public partner lets anyone check the signed text. Change the payment after signing it: the old signature no longer fits.'); },
      get technical() { return t('ECDSA on secp256k1 over the payment text’s SHA-256. The private key signs; the matching public key verifies. Any change to the text, or a signature from another key, fails the check.'); }
    },
    get result() { return t('Only Alice’s private key made a signature that her public key accepted, and only for exactly the signed text. Bob could sign, but not as Alice. The keys were created in this browser for this experiment and never leave it.'); },
    reward: { xp: 60, get badge() { return t('Key holder'); } }
  },
  {
    id: 'test-a-signature', get title() { return t('Can work replace a signature?'); }, chapter: 'deeper', view: 'workbench', hintKey: 'mission.signature',
    steps: [
      { id: 'edit-signed-payment', get coach() { return t('edit signed payment'); }, get text() { return t('Mine a payment, then change a signed transfer’s amount in the newest block.'); }, target: 'workbench.selected-block.tamper' },
      { id: 'redo-work', get coach() { return t('redo work'); }, get text() { return t('Choose Test proof of work anyway. See the signature stay invalid after re-mining.'); }, target: 'workbench.signature-test' }
    ],
    hint: {
      get plain() { return t('Work protects the order of the pages; a signature protects each payment. Use the newest block and a transfer, not the coinbase. Re-mining fixes the hash, but only the sender’s key can sign the changed payment. Undo starts over.'); },
      get technical() { return t('Use the newest block, so there are no later blocks to re-mine. Choose a transfer, not the coinbase. Re-mining can fix its hash, but only the sender’s key can sign the changed payment. Undo starts over.'); }
    },
    get result() { return t('Every stored hash meets its target and every link matches, yet the signed payment is invalid. Proof of work can be redone; the sender’s signature cannot be reused for a changed amount. This is a local experiment with virtual coins, not a network attack.'); },
    reward: { xp: 80, get badge() { return t('Signature checker'); } }
  }
]);

/** @type {Map<string, number>} */
const BY_ID = new Map(MISSIONS.map((mission, index) => [mission.id, index]));
/** @param {unknown} value @returns {value is object} */
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
/** @typedef {number | null | undefined} Reading  Of an event: the checks below hold for a malformed one too. */
const isIndex = (/** @type {Reading} */ value) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const isCount = (/** @type {Reading} */ value) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
/** @param {string | null | undefined} value @returns {value is string} */
const isHash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
// Settings of the Chain lab experiments the mission rules accept (doubleSpendLab.js, signatureLab.js).
/** @type {readonly number[]} */
export const CONFIRMATION_SHARES = Object.freeze([10, 25, 40]);
/** @type {readonly number[]} */
export const CONFIRMATION_COUNTS = Object.freeze([0, 1, 2, 3, 6]);
/** @type {readonly string[]} */
const SIGNERS = Object.freeze(['alice', 'bob']);

// Per mission: advance(stepIndex, data, event) returns the next {step, data} or null to
// ignore the event. step === steps.length completes the mission.
/** @type {Record<MissionId, { advance(step: number, data: Facts, event: LessonEvent): Advance }>} */
const RULES = {
  'copy-problem': {
    advance(step, data, event) {
      if (event.type !== 'copy_tried') return null;
      const expected = ['photo', 'double-spend', 'rejected'][step];
      return event.kind === expected ? { step: step + 1, data } : null;
    }
  },
  'see-a-fingerprint': {
    advance(step, data, event) {
      if (event.type !== 'fingerprint_made' || !isHash(event.hash)) return null;
      // A scene re-opened after navigation can pin a new example. Never compare
      // against a baseline whose input is no longer visible.
      if (event.baseline) return { step: 1, data: { first: event.hash } };
      if (step === 0) return null;
      if (event.hash !== data.first) return data.changed ? null : { step: 1, data: { ...data, changed: true } };
      return data.changed ? { step: 2, data } : null;
    }
  },
  'change-one-letter': {
    advance(step, data, event) {
      if (event.type !== 'fingerprints_compared' || !Number.isInteger(event.changed) || event.changed < 0 ||
        event.changed > 64 || !isHash(event.right) || event.changed === 0) return null;
      if (step === 0) return { step: 1, data: { seen: [event.right] } };
      if (data.seen.includes(event.right)) return null;
      const seen = [...data.seen, event.right];
      return { step: seen.length >= 4 ? 2 : 1, data: { seen } };
    }
  },
  'why-guess': {
    advance(step, data, event) {
      if (event.type !== 'draw_finished' || typeof event.winner !== 'string' || event.winner.length === 0 ||
        !isCount(event.rolls)) return null;
      if (step === 0) return { step: 1, data: { draws: 1 } };
      const draws = data.draws + 1;
      return { step: draws >= 3 ? 2 : 1, data: { draws } };
    }
  },
  'sealed-pages': {
    advance(step, data, event) {
      if (!('zeros' in event) || ![0, 2, 3].includes(event.zeros)) return null;
      if (event.type === 'seals_checked') {
        if (event.edited !== true || event.page !== 1 || typeof event.valid !== 'boolean' ||
          typeof event.pageOneBroken !== 'boolean' || (event.valid && event.pageOneBroken)) return null;
        if (step === 0 && event.zeros === 0 && event.pageOneBroken) return { step: 1, data };
        if (step !== 2) return null;
        const editedAtThreeZeros = event.zeros === 3 && event.pageOneBroken;
        if (Boolean(data.editedAtThreeZeros) === editedAtThreeZeros) return null;
        return { step, data: editedAtThreeZeros ? { editedAtThreeZeros: true } : {} };
      }
      if (event.type !== 'seals_repaired' || !isCount(event.hashes) || event.valid !== true ||
        typeof event.pageOneWasBroken !== 'boolean') return null;
      if (step === 1 && event.zeros === 0 && event.pageOneWasBroken) return { step: 2, data: {} };
      if (step === 2 && data.editedAtThreeZeros) {
        if (event.zeros === 3 && event.pageOneWasBroken) return { step: 3, data };
        return { step, data: {} };
      }
      return null;
    }
  },
  'get-payment-in': {
    advance(step, data, event) {
      if (event.type !== 'fee_market_checked' || event.chainValid !== true) return null;
      if (step === 0) {
        const waiting = Array.isArray(event.waiting) && event.waiting.find(entry => isObject(entry) && isHash(entry.txid) && entry.reason === 'full' && entry.rate !== null && entry.rate > 0 && entry.rate < 2);
        return waiting ? { step: 1, data: { parent: waiting.txid } } : null;
      }
      if (step === 1) {
        if (isHash(event.acceptedBlock) && Array.isArray(event.confirmed) && event.confirmed.includes(data.parent)) return { step: 0, data: {} };
        const child = Array.isArray(event.packages) && event.packages.find(entry => isObject(entry) && entry.parent === data.parent && isHash(entry.child) && entry.higherFee === true && entry.selected === true);
        return child ? { step: 2, data: { ...data, child: child.child } } : null;
      }
      if (!isHash(event.acceptedBlock) || !Array.isArray(event.confirmed)) return null;
      if (event.confirmed.includes(data.parent) && event.confirmed.includes(data.child)) return { step: 3, data };
      return event.confirmed.includes(data.parent) ? { step: 0, data: {} } : null;
    }
  },
  'prove-a-payment': {
    advance(step, data, event) {
      if (event.type !== 'merkle_checked' || !isHash(event.root) || !isHash(event.txid)) return null;
      if (step === 0) return event.valid === true && event.editedSibling === false
        ? { step: 1, data: { root: event.root, txid: event.txid } } : null;
      return event.root === data.root && event.txid === data.txid && event.valid === false && event.malformed === false &&
        event.editedSibling === true && isCount(event.failedAt) ? { step: 2, data } : null;
    }
  },
  'test-a-signature': {
    advance(step, data, event) {
      if (event.type === 'edit_undone') return step > 0 ? { step: 0, data: {} } : null;
      if (event.type === 'block_tampered') return event.signed === true && event.newest === true && isCount(event.blockIndex)
        ? { step: 1, data: { tampered: event.blockIndex } } : step > 0 ? { step: 0, data: {} } : null;
      return step === 1 && event.type === 'block_remined' && event.blockIndex === data.tampered && event.chainValid === false &&
        event.hashesAndLinksValid === true && event.signatureInvalid === true && event.editPresent === true ? { step: 2, data } : null;
    }
  },
  'change-fingerprint': {
    advance: (step, data, event) => event.type === 'manual_hash_found' && /^0[0-9a-f]{63}$/.test(event.hash) ? { step: 1, data } : null
  },
  'earn-proof-of-work': {
    advance(step, data, event) {
      const difficulty = step + 1;
      if (event.type !== 'work_found' || event.difficulty !== difficulty || !isCount(event.attempts)) return null;
      return { step: step + 1, data: { attempts: { ...data.attempts, [difficulty]: event.attempts } } };
    }
  },
  'send-first-coin': {
    advance: (step, data, event) => event.type === 'transaction_created' ? { step: 1, data } : null
  },
  'win-mining-race': {
    advance(step, data, event) {
      if (event.type === 'miner_backed' && typeof event.name === 'string' && event.name.trim()) {
        // Re-backing is free play: remember the latest choice, advance only from step 0.
        if (step > 0 && data.backed === event.name) return null;
        return { step: step === 0 ? 1 : step, data: { ...data, backed: event.name } };
      }
      if (event.type !== 'block_mined' || typeof event.backedWon !== 'boolean') return null;
      if (step === 1) return { step: 2, data };
      if (step === 2) return { step: 3, data }; // A loss is evidence too.
      return null;
    }
  },
  'change-the-past': {
    advance(step, data, event) {
      if (event.type !== 'chain_checked' || event.changedFirstBlock !== true) return null;
      if (step === 0 && event.consistent === false) return { step: 1, data };
      if (step === 1 && event.consistent === true) return { step: 2, data };
      return null;
    }
  },
  'forge-a-block': {
    advance(step, data, event) {
      // Undoing every edit leaves nothing to forge: start the mission over.
      if (event.type === 'edit_undone') return step > 0 ? { step: 0, data: {} } : null;
      if (event.type === 'block_tampered' && isIndex(event.blockIndex)) {
        if (step === 0) return { step: 1, data: { tampered: event.blockIndex } };
        // A new edit before the first broken block moves the repair back to that block.
        const firstBroken = step === 1 ? data.tampered : data.next;
        return event.blockIndex < firstBroken ? { step: 1, data: { tampered: event.blockIndex } } : null;
      }
      if (event.type !== 'block_remined' || !isIndex(event.blockIndex) || typeof event.chainValid !== 'boolean') return null;
      const expected = step === 1 ? data.tampered : step === 2 ? data.next : -1;
      if (event.blockIndex !== expected) return null;
      // The changed block was the newest one: re-mining it already repairs the chain.
      if (event.chainValid) return { step: 3, data };
      return { step: 2, data: { tampered: data.tampered, next: event.blockIndex + 1 } };
    }
  },
  'survive-halving': {
    advance(step, data, event) {
      if (event.type !== 'block_mined' || !isIndex(event.epoch)) return null;
      if (step === 0) return { step: 1, data: { epoch: event.epoch } };
      return event.epoch > data.epoch ? { step: 2, data } : null;
    }
  },
  'follow-stronger-chain': {
    advance(step, data, event) {
      if (event.type !== 'fork_round' || event.scenario !== 'rewrite' || !isCount(event.rounds) || event.rounds > 12 ||
        !isCount(event.originalWork) || event.originalWork < 48 || event.originalWork % 16 !== 0 ||
        !isCount(event.alternativeWork) || event.alternativeWork < 16 || event.alternativeWork % 16 !== 0 ||
        event.originalWork + event.alternativeWork !== (4 + event.rounds) * 16 ||
        (event.selected !== 'original' && event.selected !== 'alternative') || typeof event.reorganized !== 'boolean') return null;
      if (step === 0) return { step: 1, data: { rounds: event.rounds } };
      return event.rounds > data.rounds && event.reorganized && event.selected === 'alternative' &&
        event.alternativeWork > event.originalWork ? { step: 2, data } : null;
    }
  },
  'predict-two-nodes': {
    advance(step, data, event) {
      if (event.type !== 'nodes_revealed' || !['tie', 'extend', 'switch'].includes(event.stage) ||
        typeof event.prediction !== 'string' || typeof event.correct !== 'boolean') return null;
      if (step === 0) return event.stage === 'tie' ? { step: 1, data } : null;
      return event.stage === 'switch' ? { step: 2, data } : null;
    }
  },
  'wait-for-confirmations': {
    advance(step, data, event) {
      if (event.type !== 'double_spend_run' || !CONFIRMATION_SHARES.includes(event.share) ||
        !CONFIRMATION_COUNTS.includes(event.confirmations) || !isCount(event.attempts) ||
        !Number.isSafeInteger(event.reversed) || event.reversed < 0 || event.reversed > event.attempts) return null;
      if (event.attempts !== 100) return null;
      if (event.confirmations === 0) return { step: 1, data: { share: event.share, reversed: event.reversed } };
      return step === 1 && event.confirmations === 6 && event.share === data.share ? { step: 2, data } : null;
    }
  },
  'sign-a-payment': {
    advance(step, data, event) {
      if (event.type !== 'signature_checked' || typeof event.valid !== 'boolean' || !SIGNERS.includes(event.signer) ||
        !SIGNERS.includes(event.checkedWith) || typeof event.messageChanged !== 'boolean' ||
        typeof event.signatureChanged !== 'boolean' || event.signatureChanged) return null;
      const original = !event.messageChanged;
      if (step === 0) return event.valid && original && event.signer === 'alice' && event.checkedWith === 'alice' ? { step: 1, data } : null;
      if (step === 1) return !event.valid && !original && event.signer === 'alice' && event.checkedWith === 'alice' ? { step: 2, data } : null;
      return !event.valid && original && event.signer === 'bob' && event.checkedWith === 'alice' ? { step: 3, data } : null;
    }
  },
  'beat-difficulty-adjustment': {
    advance: (step, data, event) => event.type === 'difficulty_changed' && event.manual !== true
      && (event.direction === 'up' || event.direction === 'down') ? { step: 1, data: { direction: event.direction } } : null
  }
};

// Mission order before the Basics course (progress version 1). Version 1 stored an
// in-order prefix of exactly this list.
/** @type {readonly string[]} */
const V1_ORDER = Object.freeze(['change-fingerprint', 'earn-proof-of-work', 'send-first-coin', 'win-mining-race',
  'change-the-past', 'forge-a-block', 'survive-halving', 'beat-difficulty-adjustment', 'follow-stronger-chain',
  'get-payment-in', 'prove-a-payment', 'test-a-signature']);

const skippedOf = (/** @type {Progress} */ progress) => progress.skipped ?? [];
// Known, unique ids in track order.
const inTrackOrder = (/** @type {readonly string[]} */ ids) => MISSIONS.filter(mission => ids.includes(mission.id)).map(mission => mission.id);

/**
 * A text field (title, step text, hint, result) is a string or { plain, technical }.
 * Returns the variant for the tone ('plain' | 'technical'); a missing variant falls
 * back to the other one, a string is returned as is.
 */
export function textOf(/** @type {Text} */ value, /** @type {Tone} */ tone = 'technical') {
  if (typeof value === 'string') return value;
  return tone === 'plain' ? value.plain ?? value.technical : value.technical ?? value.plain;
}

/**
 * The learner's track: `step` and `data` belong to the active mission. The rest is there only in
 * guided work: the prediction, the mission in review with what was observed and a wrong answer to
 * it (`retry`), and the mission just finished (`recap`).
 * @typedef {{ version: number, step: number, data: Facts, completed: MissionId[], skipped: MissionId[],
 *   prediction?: number, review?: MissionId, observation?: ReturnType<typeof observationOf>, retry?: number, recap?: MissionId }} Progress
 * Where the coach points: the current step of the active mission.
 * @typedef {{ mission: Mission, step: Step, view: MissionView, target: string, instruction?: string }} Guide
 */

/**
 * Fresh progress: mission 1 active at its first step, nothing completed or skipped.
 * @returns {Progress}
 */
export function initialProgress() {
  return { version: PROGRESS_VERSION, completed: [], skipped: [], step: 0, data: {} };
}

/**
 * The mission that events can advance: the first in track order that is neither
 * completed nor skipped, or null when none is left.
 */
export function activeMission(/** @type {Progress} */ progress) {
  const skipped = skippedOf(progress);
  return MISSIONS.find(mission => !progress.completed.includes(mission.id) && !skipped.includes(mission.id)) ?? null;
}

/** 'done' | 'skipped' | 'active' | 'locked' for a mission id. */
export function missionStatus(/** @type {Progress} */ progress, /** @type {MissionId} */ id) {
  if (!BY_ID.has(id)) return 'locked';
  if (progress.completed.includes(id)) return 'done';
  if (skippedOf(progress).includes(id)) return 'skipped';
  return activeMission(progress)?.id === id ? 'active' : 'locked';
}

/** Coach ring position: the active mission's current step, or null when all are done. */
export function activeStep(/** @type {Progress} */ progress) {
  const mission = activeMission(progress);
  if (!mission) return null;
  const step = mission.steps[progress.step];
  /** @type {Guide} */
  const guide = { mission, step, view: mission.view, target: step.target };
  if (step.id === 'wait-six' && progress.data.share) {
    guide.instruction = t('Choose 6 confirmations. Keep the attacker at {p0}% and run 100 attempts. Compare both rows.', { p0: progress.data.share });
  }
  return guide;
}

// What a step needs first is not a saved mission step of its own: coins for the first payment, and
// on a new chain a first block. There the button that mines it says Start demo.
/** @type {(active: Guide, chain: { needsFunds: boolean, canStartDemo: boolean, busy: boolean }) => Guide} */
export function guideNewChain(active, { needsFunds, canStartDemo, busy }) {
  const waits = canStartDemo && !busy && ['workbench.mine', 'workbench.selected-block.tamper'].includes(active?.target);
  if (!needsFunds && !waits) return active;
  return canStartDemo
    ? { ...active, target: 'workbench.start-demo', instruction: t('Press Start demo to mine the first block and give the wallets coins to spend.') }
    : { ...active, target: 'workbench.mine', instruction: t('Press Mine block to earn coins that a wallet can spend.') };
}

// The Chain lab experiment each mission runs in; every other mission opens the repair.
/** @type {Partial<Record<MissionId, ChainExperiment>>} */
const EXPERIMENTS = Object.freeze({
  'follow-stronger-chain': 'fork', 'predict-two-nodes': 'nodes', 'wait-for-confirmations': 'confirmations',
  'prove-a-payment': 'merkle', 'sign-a-payment': 'keys'
});
/** @type {{ readonly id: ChainExperiment, readonly name: string }[]} */
export const CHAIN_TABS = [
  { id: 'repair', get name() { return t('Change the past'); } },
  { id: 'fork', get name() { return t('Competing branches'); } },
  { id: 'merkle', get name() { return t('Prove a payment'); } },
  { id: 'nodes', get name() { return t('Two nodes'); } },
  { id: 'confirmations', get name() { return t('Double spend'); } },
  { id: 'keys', get name() { return t('Sign a payment'); } },
];
/** @type {readonly ChainExperiment[]} */
export const CHAIN_EXPERIMENTS = Object.freeze(['repair', ...Object.values(EXPERIMENTS)]);
// Missions whose experiment state is lost when Chain lab switches to another experiment.
/** @type {readonly MissionId[]} */
const RESTART_ON_SWITCH = Object.freeze(['follow-stronger-chain', 'predict-two-nodes', 'wait-for-confirmations', 'sign-a-payment']);

// The Hash lab lesson each mission runs in; every other mission opens the Hash lab in free play.
/** @type {Partial<Record<MissionId, 'work'>>} */
const LESSONS = Object.freeze({ 'earn-proof-of-work': 'work' });

// A mission id can come from an old save: only the table's own names count.
/** @type {<Value>(table: Partial<Record<MissionId, Value>>, id: MissionId | null | undefined) => Value | undefined} */
const own = (table, id) => (id && Object.hasOwn(table, id) ? table[id] : undefined);

/** The Chain lab experiment ('repair' | 'fork' | 'nodes' | 'confirmations' | 'merkle' | 'keys') for a mission id (or none). */
export function experimentOf(/** @type {MissionId | null | undefined} */ missionId) {
  return own(EXPERIMENTS, missionId) ?? 'repair';
}

/**
 * Where a mission (by id) runs: its view (null for an unknown id or none), the Chain lab
 * experiment it opens (experimentOf) and its Hash lab lesson ('work', or undefined for free
 * play). App and the labs ask here instead of listing mission ids (issue #111).
 */
export function screenOf(/** @type {MissionId | null | undefined} */ missionId) {
  const view = MISSIONS.find(mission => mission.id === missionId)?.view ?? null;
  return { view, experiment: experimentOf(missionId), lesson: own(LESSONS, missionId) };
}

const completedMissions = (/** @type {Progress} */ progress) => MISSIONS.filter(mission => progress.completed.includes(mission.id));

export function totalXp(/** @type {Progress} */ progress) {
  return completedMissions(progress).reduce((sum, mission) => sum + mission.reward.xp, 0);
}

export function earnedBadges(/** @type {Progress} */ progress) {
  return completedMissions(progress).map(mission => mission.reward.badge).filter(Boolean);
}

/**
 * Marks the known, not completed mission ids as skipped. When that changes the active
 * mission, its step and data restart. Returns the same object when nothing changes.
 */
export function skip(/** @type {Progress} */ progress, /** @type {readonly string[]} */ ids) {
  return Array.isArray(ids) ? setSkipped(progress, [...skippedOf(progress), ...ids]) : progress;
}

/**
 * Replaces the skipped missions with the known, not completed ids (a new starting point:
 * missions skipped before become open again). Completed missions stay completed. When that
 * changes the active mission, its step and data restart. Returns the same object when
 * nothing changes.
 * @type {(progress: Progress, ids: readonly string[]) => Progress}
 */
export function setSkipped(progress, ids) {
  if (!Array.isArray(ids)) return progress;
  const before = skippedOf(progress);
  const skipped = inTrackOrder(ids).filter(id => !progress.completed.includes(id));
  if (skipped.length === before.length && skipped.every((id, index) => id === before[index])) return progress;
  const next = { ...progress, skipped };
  return activeMission(next) === activeMission(progress) ? next : { ...initialProgress(), completed: next.completed, skipped };
}

/**
 * Applies one event. Returns the same object when nothing changes, so callers can
 * skip re-renders and saves. Never throws on unknown or malformed events.
 * @type {(progress: Progress, event: LessonEvent, mode?: 'practice' | 'guided') => Progress}
 */
export function reduce(progress, event, mode = 'practice') {
  const mission = activeMission(progress);
  if (!mission || !isObject(event) || typeof event.type !== 'string') return progress;
  const id = mission.id;
  /** @type {Progress} */
  const restart = { ...initialProgress(), completed: progress.completed, skipped: skippedOf(progress) };
  const finish = () => ({ ...restart, completed: inTrackOrder([...progress.completed, id]) });
  // Practice ends at the observation. Guided work keeps the result until the
  // learner applies the idea. No later lab, auto-mine or unmount event can answer it.
  if (progress.review) {
    if (event.type !== 'explain' || event.id !== id || progress.review !== id || ![0, 1, 2].includes(event.choice)) return progress;
    return event.choice === SOLUTIONS[id] ? { ...finish(), recap: id } : { ...progress, retry: event.choice };
  }
  if (mode === 'guided' && event.type === 'predict' && event.id === id && !progress.step && [0, 1].includes(event.choice)) {
    return { ...progress, prediction: event.choice, recap: undefined };
  }
  const lab = mission.view !== 'workbench';
  if (event.type === 'fork_reset' && RESTART_ON_SWITCH.includes(mission.id)) return progress.step > 0 ? restart : progress;
  // A lab reset restarts any non-workbench mission (labs and Basics); a simulator reset only a workbench mission.
  if (event.type === 'lesson_reset') return lab && (progress.step !== 0 || progress.prediction != null || Object.keys(progress.data).length) ? restart : progress;
  if (event.type === 'reset') return !lab && (progress.step !== 0 || progress.prediction != null || Object.keys(progress.data).length) ? restart : progress;
  const next = RULES[mission.id].advance(progress.step, progress.data, event);
  if (!next) return progress;
  if (next.step >= mission.steps.length) {
    return mode === 'guided'
      ? { ...restart, review: id, prediction: progress.prediction, observation: observationOf(event, progress.data) }
      : finish();
  }
  if (next.step === progress.step && next.data === progress.data) return progress;
  return { ...progress, step: next.step, data: next.data, ...(progress.recap ? { recap: undefined } : {}) };
}

// Only the key is eager. The prompts and option-specific reasoning load with guidance.
export const SOLUTIONS = Object.freeze({
  'copy-problem': 1, 'see-a-fingerprint': 2, 'change-one-letter': 0, 'change-fingerprint': 1,
  'why-guess': 2, 'sealed-pages': 0, 'earn-proof-of-work': 2, 'change-the-past': 1,
  'send-first-coin': 0, 'win-mining-race': 2, 'forge-a-block': 1, 'survive-halving': 0,
  'beat-difficulty-adjustment': 1, 'follow-stronger-chain': 2, 'predict-two-nodes': 0,
  'wait-for-confirmations': 2, 'get-payment-in': 1, 'prove-a-payment': 0,
  'sign-a-payment': 2, 'test-a-signature': 1
});

// Local figures only, never the learner's input, wallet, hash or signed data.
/** @type {(event: LessonEvent, data: Facts) => string | number | (number | null)[] | null | undefined} */
function observationOf(event, data) {
  switch (event.type) {
    case 'work_found': return [data.attempts[1], event.attempts];
    case 'fingerprints_compared': return event.changed;
    case 'double_spend_run': return [data.share, data.reversed, event.reversed];
    case 'merkle_checked': return event.failedAt;
    case 'difficulty_changed': return event.direction;
    case 'seals_repaired': return event.hashes;
    default: return undefined;
  }
}

function normalize(/** @type {any} from storage, checked here */ stored) {
  const fresh = initialProgress();
  if (!stored || (stored.version !== 1 && stored.version !== 2) || !Array.isArray(stored.completed)) return fresh;
  /** @type {MissionId[]} */
  let completed;
  /** @type {MissionId[]} */
  let skipped = [];
  if (stored.version === 1) {
    // Version 1 counted only an in-order prefix of the old track as completed.
    let count = 0;
    while (count < V1_ORDER.length && stored.completed[count] === V1_ORDER[count]) count += 1;
    completed = inTrackOrder(V1_ORDER.slice(0, count));
  } else {
    completed = inTrackOrder(stored.completed);
    skipped = Array.isArray(stored.skipped) ? inTrackOrder(stored.skipped).filter(id => !completed.includes(id)) : [];
  }
  // A returning learner is never thrown back into the course: every Basics mission
  // before a completed mission that is not completed itself counts as skipped.
  const last = Math.max(-1, ...completed.map(id => BY_ID.get(id) ?? -1));
  const passed = MISSIONS.filter((mission, index) => mission.chapter === 'basics' && index < last &&
    !completed.includes(mission.id)).map(mission => mission.id);
  // Reload creates fresh labs. A restored ledger alone is not evidence that
  // the learner saw an edit or a halving. A pending transfer case is independent
  // of those prerequisites. Restore it, but never invent readings for the new lab.
  const progress = { ...fresh, completed, skipped: inTrackOrder([...skipped, ...passed]) };
  if (stored.version === 2 && stored.review && stored.review === activeMission(progress)?.id) {
    progress.review = stored.review;
    if ([0, 1].includes(stored.prediction)) progress.prediction = stored.prediction;
  }
  return progress;
}

/**
 * `progress` with what another tab has `saved` since: what was completed there is completed, and its
 * later starting point counts. The step stays unless the active mission is a different one now.
 * @type {(progress: Progress, saved: Progress) => Progress}
 */
export function joinProgress(progress, saved) {
  const completed = inTrackOrder([...progress.completed, ...saved.completed]);
  const skipped = skippedOf(saved).filter(id => !completed.includes(id));
  if (completed.length === progress.completed.length && skipped.join() === skippedOf(progress).join()) return progress;
  const next = { ...progress, completed, skipped };
  return activeMission(next) === activeMission(progress) ? next : { ...initialProgress(), completed, skipped };
}

/** Reads progress from a Storage-like object; missing, blocked or corrupt storage starts fresh. */
export function load(/** @type {Pick<Storage, 'getItem'> | null | undefined} */ storage) {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    return typeof raw === 'string' ? normalize(JSON.parse(raw)) : initialProgress();
  } catch {
    return initialProgress();
  }
}

/** Writes progress; returns false when storage is missing or refuses the write. */
export function save(/** @type {Pick<Storage, 'setItem'> | null | undefined} */ storage, /** @type {Progress} */ progress) {
  try {
    if (!storage) return false;
    const { completed, step, data } = progress;
    const skipped = skippedOf(progress);
    const { review, prediction } = progress;
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: PROGRESS_VERSION, completed, skipped, step, data,
      review, prediction: review ? prediction : undefined }));
    return true;
  } catch {
    return false;
  }
}
