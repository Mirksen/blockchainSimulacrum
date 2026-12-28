import { locale, t } from '../i18n.js';
// Prediction, observation and transfer are different questions. Predictions are
// optional and ungraded. Each transfer choice explains its own consequence.
// Keys are zero-based in missions.js. Source notes: docs/learning-path.md.
export const questions = {
  get 'copy-problem'() { return {
    predict: t('With the shared list on, can Alice pay Bob and Carol with the same coin?'),
    options: [t('Both get paid'), t('Only the first')], expected: 1,
    reason: t('The list marks the coin spent. Copying a message cannot restore it.'),
    ask: t('Imagine Carol got paid first instead. Why would Alice’s payment to Bob fail?'),
    choices: [
      [t('Bob already has the photo'), t('A photo can be copied freely. Check the coin entry instead.')],
      [t('The coin is already spent'), t('The order matters, not the names. The second payment spends a coin Alice no longer owns.')],
      [t('Carol deleted the file'), t('Even keeping every file would not give Alice a second spend. Look at the shared list.')]
    ]
  }; },
  get 'see-a-fingerprint'() { return {
    predict: t('Add a space, then remove it. Which fingerprint comes back?'),
    options: [t('The original'), t('A fresh one')], expected: 0,
    reason: t('The fingerprint is calculated from the input, not assigned at random.'),
    ask: t('Two computers take the fingerprint of “Bob” and get different results. What should you compare first?'),
    choices: [
      [t('Their clocks'), t('Time is not added to this text. Try the same input tomorrow.')],
      [t('Their speeds'), t('Speed affects the wait, not the answer.')],
      [t('The exact text, spaces included'), t('A space at the end is invisible but changes the fingerprint. So can the way a computer stores letters.')]
    ]
  }; },
  get 'change-one-letter'() { return {
    predict: t('If you change one letter, how much of the fingerprint will change?'),
    options: [t('One character'), t('Usually most characters')], expected: 1,
    reason: t('The new fingerprint is like a fresh draw. With 16 possible characters, only about 1 in 16 matches by chance.'),
    observed: (/** @type {number} */ count) => t('Last edit: {p0} of 64 digits changed.', { p0: count }),
    ask: t('Two edits change 58 and 62 digits. Which edit changed more text?'),
    choices: [
      [t('The counts cannot tell us'), t('A hash detects a mismatch. Its distance is not a ruler for the size of an edit.')],
      [t('The one with 62'), t('Try adding a single space. That tiny change can affect nearly every digit.')],
      [t('Both edits were equally big'), t('They might have been. But you measured output digits, not input letters.')]
    ]
  }; },
  get 'change-fingerprint'() { return {
    predict: t('After 15 different misses, must the next new text start its hash with 0?'),
    options: [t('It can miss'), t('It must hit')], expected: 0,
    reason: t('About one in sixteen is an average. There is no queue reserving a hit.'),
    ask: t('A friend sends a winning text. How can you check it without knowing the number of rolls?'),
    choices: [
      [t('Replay every earlier roll'), t('The misses are not part of the proof. Only the winning input matters.')],
      [t('Hash it once and check for 0'), t('The result is repeatable. It proves a match, not how long the search took.')],
      [t('Check that it ends in 16'), t('A number in the text changes the input. The rule applies to the fingerprint.')]
    ]
  }; },
  get 'why-guess'() { return {
    predict: t('Let three writers race to find a match. Can one win twice in a row?'),
    options: [t('Yes'), t('No, they take turns')], expected: 0,
    reason: t('The next draw starts fresh. Three draws need not include a repeat.'),
    ask: t('One writer uses ten names but makes the same total number of different guesses. What happens to their odds?'),
    choices: [
      [t('Ten times higher'), t('Names do not buy attempts. Count distinct guesses per second.')],
      [t('They win every tenth page'), t('There is no rotation or guaranteed turn.')],
      [t('No advantage from names'), t('The cost is making guesses. A winning guess proposes a page; others still check it.')]
    ]
  }; },
  get 'sealed-pages'() { return {
    predict: t('If only page 1 changes, how many seals must you replace in this three-page notebook?'),
    options: [t('Just one'), t('All three')], expected: 1,
    reason: t('Page 2 still points to the old seal. Fixing that changes what page 3 must point to.'),
    observed: (/** @type {number} */ hashes) => hashes === 1 ? t('Last re-sealing: 1 try.') : t('Last re-sealing: {p0} tries.', { p0: hashes.toLocaleString(locale()) }),
    ask: t('In a five-page notebook you edit page 4. Which seals must you redo?'),
    choices: [
      [t('4 and 5'), t('A page includes the previous seal. The re-sealing travels forward, never backward.')],
      [t('Only 4'), t('After replacing seal 4, page 5 still points at the old one.')],
      [t('1 through 4'), t('Page 3 does not contain seal 4. Look at which way the references point.')]
    ]
  }; },
  get 'earn-proof-of-work'() { return {
    predict: t('Go from 0 to 00. Must this search take exactly 16 times as many tries?'),
    options: [t('Exactly 16×'), t('Only on average')], expected: 1,
    reason: t('With one more zero, about 16 times fewer hashes qualify. One pair of searches is not an average.'),
    observed: (/** @type {number[]} */ [one, two]) => t('Tries for 0: {p0}. For 00: {p1}. {p2}', { p0: one, p1: two, p2: two <= one ? t('The harder target took no longer this time.') : t('Would a different message give the same ratio?') }),
    ask: t('Repeat the two-zero search with the identical header and starting nonce. What changes?'),
    choices: [
      [t('A different winning nonce'), t('Fresh odds require fresh inputs. This search visits the same headers in the same order.')],
      [t('Exactly 256 tries this time'), t('256 is an expectation over different starting examples, not a deadline.')],
      [t('Same winner, time may vary'), t('The same bytes give the same result. Unlike the text exercise, the header includes its target.')]
    ]
  }; },
  get 'change-the-past'() { return {
    predict: t('Now the blocks are linked. If you edit block 1, does block 2’s hash stop fitting block 2’s own content right away?'),
    options: [t('No'), t('Yes')], expected: 0,
    reason: t('Block 2 still holds the old reference. Its own bytes have not changed, but its history is invalid.'),
    ask: t('You re-mine only block 1. Why does block 2 now need work?'),
    choices: [
      [t('Its payments changed'), t('Read its text again. A reference can be stale even with unchanged payments.')],
      [t('Its previous hash is stale'), t('Replacing the reference changes block 2’s header. Its old work was for different bytes.')],
      [t('The target got harder'), t('Compare the targets. The required work is the same; the input changed.')]
    ]
  }; },
  get 'send-first-coin'() { return {
    predict: t('Put a payment in the waiting list, not a block. Is it confirmed?'),
    options: [t('Yes'), t('Not yet')], expected: 1,
    reason: t('The mempool is a local waiting list. A miner may choose other payments first.'),
    ask: t('A block just arrived without your payment. How many confirmations does your pending payment have?'),
    choices: [
      [t('Zero'), t('Count from the block that includes it, not from when you created it.')],
      [t('One'), t('Open the new block. A payment missing from it gained no confirmation.')],
      [t('One per wallet that saw it'), t('Seeing a payment is not including it in a block.')]
    ]
  }; },
  get 'win-mining-race'() { return {
    predict: t('Miners race to include payments. Does backing a miner give it more attempts?'),
    options: [t('No'), t('Yes')], expected: 0,
    reason: t('Back marks a favorite. Compare the share slider before and after backing.'),
    ask: t('A miner making 80% of attempts just lost twice. What follows for the next race at the same shares?'),
    choices: [
      [t('A win is overdue'), t('Past losses earn no credit. Try another round with unchanged shares.')],
      [t('The share must be wrong'), t('Even two losses are possible. A short streak is a poor estimate of a share.')],
      [t('Still favored, not certain'), t('More attempts improve the odds. A smaller miner can still find the next valid block first.')]
    ]
  }; },
  get 'forge-a-block'() { return {
    predict: t('The winner gets a payout. Can the miner claim less than the limit and still make a valid block?'),
    options: [t('Yes'), t('No')], expected: 0,
    reason: t('The payout rule sets a ceiling. Here you reduced an unspent miner payout, not a signed transfer.'),
    ask: t('A block pays the miner one unit more than the new coins plus fees. What would ten more blocks on top fix?'),
    choices: [
      [t('The excess becomes valid'), t('Later blocks add work, not permission to issue extra coins.')],
      [t('Nothing; the payout is invalid'), t('Nodes reject this block however much work follows. Only valid chains compete by work.')],
      [t('The miner’s signature'), t('The coinbase creates the payout. It does not spend a previous signed payment.')]
    ]
  }; },
  get 'survive-halving'() { return {
    predict: t('If fees stay positive and unchanged, does a halving halve the entire miner payout?'),
    options: [t('Yes'), t('No')], expected: 1,
    reason: t('Separate new coins (subsidy) from fees paid by senders. Only the first part halves.'),
    ask: t('A block pays 12 new coins plus 3 in fees. After a halving with the same fees, what can the miner claim?'),
    choices: [
      [t('9 coins'), t('6 new coins + 3 in fees. The subsidy halves every 210,000 blocks on Bitcoin mainnet.')],
      [t('7.5 coins'), t('That halves the fees too. Set fees to zero to see when the whole payout halves.')],
      [t('6 coins at most'), t('That is just the new issuance. The miner may also claim the fees.')]
    ]
  }; },
  get 'beat-difficulty-adjustment'() { return {
    predict: t('Halvings count blocks. What should difficulty do if blocks arrive too fast?'),
    options: [t('Up'), t('Down')], expected: 0,
    reason: t('A stricter target accepts fewer hashes, slowing the average pace at the same hash rate.'),
    observed: (/** @type {'up' | 'down'} */ direction) => t('Your adjustment went {p0}.', { p0: direction === 'up' ? t('up') : t('down') }),
    ask: t('New run: target 10 seconds. Ten blocks averaged 18 seconds at 4 zeros. What does this lab require next?'),
    choices: [
      [t('5 zeros'), t('Another zero would make a slow search even slower on average.')],
      [t('3 zeros'), t('18 seconds is slower than 10, so the next search gets easier: between 3 and 4 zeros, shown as 3. Bitcoin mainnet adjusts its target every 2,016 blocks.')],
      [t('4 zeros until a halving'), t('Issuance and target adjustment use separate clocks. Check the average block time.')]
    ]
  }; },
  get 'follow-stronger-chain'() { return {
    predict: t('In Rewrite history, is catching up to equal work enough to switch?'),
    options: [t('Switch at a tie'), t('Must overtake')], expected: 1,
    reason: t('At a tie this model keeps the current branch. Extra zeros on one lucky hash give no bonus.'),
    ask: t('Imagine different targets. After a split, valid A adds 3 blocks worth 16 each. Valid B adds 2 worth 32 each. Which wins?'),
    choices: [
      [t('A: more blocks'), t('Count work, not height. The three blocks add 48 units.')],
      [t('Whichever used more tries'), t('Nodes cannot see discarded guesses. Work comes from each block’s required target.')],
      [t('B: more work'), t('64 beats 48. Counting blocks works only when every block contributes the same work.')]
    ]
  }; },
  get 'predict-two-nodes'() { return {
    predict: t('Two computers hear about the split in different orders. Must they agree right away?'),
    options: [t('Yes'), t('Not necessarily')], expected: 1,
    reason: t('Each node sees only delivered blocks. The first tip seen can differ at equal work.'),
    ask: t('A third node knows only B. Another node extends A but the message is delayed. What does the third node select now?'),
    choices: [
      [t('B until it learns more'), t('Nodes decide locally. A higher-work valid branch can change that decision once delivered.')],
      [t('A immediately'), t('An undelivered block cannot be checked or counted.')],
      [t('Whatever most nodes chose'), t('Nodes do not poll a majority of computers. Compare the histories this node has seen.')]
    ]
  }; },
  get 'wait-for-confirmations'() { return {
    predict: t('A shop waits for six confirmations. Can a smaller miner still replace the branch with the payment?'),
    options: [t('Still possible'), t('Impossible')], expected: 0,
    reason: t('Waiting reduces the risk at these shares. It does not rule out a lucky run.'),
    observed: (/** @type {number[]} */ [share, zero, six]) => {
      const note = six >= zero ? t('Your samples did not show a drop. Compare the model estimates.') : '';
      return zero === 1
        ? t('At {p0}%: 1 reversal without waiting, {p1} after six confirmations, per 100 trials. {p2}', { p0: share, p1: six, p2: note })
        : t('At {p0}%: {p1} reversals without waiting, {p2} after six confirmations, per 100 trials. {p3}', { p0: share, p1: zero, p2: six, p3: note });
    },
    ask: t('A shop sees no reversals in 100 tries. What can it conclude?'),
    choices: [
      [t('The risk is zero'), t('A rare event can be absent from a small sample. Compare the model estimate.')],
      [t('The next try must reverse'), t('Earlier trials do not force the next outcome. Run a second batch.')],
      [t('None in this sample only'), t('The sample describes those runs. The estimate also assumes the attacker never stops, unlike this lab.')]
    ]
  }; },
  get 'get-payment-in'() { return {
    predict: t('Before the first confirmation, can spending a waiting payment help it get into a block?'),
    options: [t('Never'), t('Sometimes')], expected: 1,
    reason: t('The follow-up payment (child) spends coins from the waiting one (parent), so the parent must be included too. Compare their combined fees per byte (sat/B).'),
    ask: t('A 100-byte parent pays 100 sat. A 300-byte child pays 1,500 sat. What rate does the pair offer?'),
    choices: [
      [t('3 sat/B'), t('Averaging 1 and 5 gives equal weight to unequal sizes. Add the bytes first.')],
      [t('4 sat/B'), t('1,600 sat divided by 400 bytes. Choosing by package rate is miner policy, not a validity rule.')],
      [t('5 sat/B'), t('That counts only the child. Its parent also needs space.')]
    ]
  }; },
  get 'prove-a-payment'() { return {
    predict: t('The payment made it into a block. Can changing just a neighboring hash break its proof?'),
    options: [t('Yes'), t('No')], expected: 0,
    reason: t('Every sibling contributes to the path. Changing one changes the root computed from that path.'),
    observed: (/** @type {number} */ n) => t('First difference: level {p0}.', { p0: n }),
    ask: t('A shop gets a matching path to a supplied header. What did it check?'),
    choices: [
      [t('Inclusion under that root'), t('The path connects the transaction to this root. It does not validate the block or select a chain.')],
      [t('The sender’s signature'), t('The path combines hashes. It never checks a spending key.')],
      [t('That the payment is final'), t('The header could belong to a discarded branch. Check which history it belongs to.')]
    ]
  }; },
  get 'sign-a-payment'() { return {
    predict: t('Inclusion is one check. For permission, can Bob sign the same words and pass with Alice’s public key?'),
    options: [t('Yes'), t('No')], expected: 1,
    reason: t('The check needs both the signed text and the matching public key.'),
    ask: t('Alice signs “Pay 5”. A copy now says “Pay 50”. What restores the original signature check?'),
    choices: [
      [t('Use Bob’s public key'), t('Changing keys cannot restore the text Alice signed.')],
      [t('Mine the edited text'), t('Mining changes a block proof, not what the signature covers.')],
      [t('Restore “Pay 5” and use Alice’s key'), t('The original message and public key match again. This lab signs text, not a serialized Bitcoin transaction.')]
    ]
  }; },
  get 'test-a-signature'() { return {
    predict: t('From text to a signed transfer: will re-mining a changed amount fix the signature?'),
    options: [t('No'), t('Yes')], expected: 0,
    reason: t('Look at the checks separately: the header passes, but the signed amount changed.'),
    ask: t('A branch has more work and a matching Merkle path for a payment, but the payment’s signature is invalid. What should a validating node do?'),
    choices: [
      [t('Accept the heavier branch'), t('Work ranks valid branches only. It cannot authorize a spend.')],
      [t('Reject the invalid block'), t('Inclusion, work and permission are separate checks. Undo the edit to mine again, or try a different payment.')],
      [t('Wait for six more blocks'), t('Confirmations can reduce reorganization risk. They cannot fix a failed spending rule.')]
    ]
  }; }
};
