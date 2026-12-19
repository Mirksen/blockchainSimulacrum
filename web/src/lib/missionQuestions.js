// Prediction, observation and transfer are different questions. Predictions are
// optional and ungraded. Each transfer choice explains its own consequence.
// Keys are zero-based in missions.js. Source notes: docs/learning-path.md.
export const questions = {
  'copy-problem': {
    predict: 'With the shared list on, can Alice pay Bob and Carol with the same coin?',
    options: ['Both get paid', 'Only the first'], expected: 1,
    reason: 'The list marks the coin spent. Copying a message cannot restore it.',
    ask: 'Imagine Carol got paid first instead. Why would Alice’s payment to Bob fail?',
    choices: [
      ['Bob already has the photo', 'A photo can be copied freely. Check the coin entry instead.'],
      ['The coin is already spent', 'The order matters, not the names. The second payment spends a coin Alice no longer owns.'],
      ['Carol deleted the file', 'Even keeping every file would not give Alice a second spend. Look at the shared list.']
    ]
  },
  'see-a-fingerprint': {
    predict: 'Add a space, then remove it. Which fingerprint comes back?',
    options: ['The original', 'A fresh one'], expected: 0,
    reason: 'The fingerprint is calculated from the input, not assigned at random.',
    ask: 'Two computers hash “Bob” with SHA-256 and disagree. What should you compare first?',
    choices: [
      ['Their clocks', 'Time is not added to this text. Try the same input tomorrow.'],
      ['Their speeds', 'Speed affects the wait, not the answer.'],
      ['The exact input bytes', 'A trailing space or a different text encoding can change the bytes even when words look alike.']
    ]
  },
  'change-one-letter': {
    predict: 'If you change one letter, how much of the fingerprint will change?',
    options: ['One digit', 'Usually most digits'], expected: 1,
    reason: 'Each hex digit represents four bits. If the new digest behaves like a fresh draw, only about 1 in 16 digits will match.',
    observed: count => `Last edit: ${count} of 64 digits changed.`,
    ask: 'Two edits change 58 and 62 digits. Which edit changed more text?',
    choices: [
      ['The counts cannot tell us', 'A hash detects a mismatch. Its distance is not a ruler for the size of an edit.'],
      ['The one with 62', 'Try adding a single space. That tiny change can affect nearly every digit.'],
      ['Both edits were equally big', 'They might have been. But you measured output digits, not input letters.']
    ]
  },
  'change-fingerprint': {
    predict: 'After 15 different misses, must the next new text start its hash with 0?',
    options: ['It can miss', 'It must hit'], expected: 0,
    reason: 'About one in sixteen is an average. There is no queue reserving a hit.',
    ask: 'A friend sends a winning text. How can you check it without knowing the number of rolls?',
    choices: [
      ['Replay every earlier roll', 'The misses are not part of the proof. Only the winning input matters.'],
      ['Hash it once and check for 0', 'The result is repeatable. It proves a match, not how long the search took.'],
      ['Check that it ends in 16', 'A number in the text changes the input. The rule applies to the fingerprint.']
    ]
  },
  'why-guess': {
    predict: 'Let three writers race to find a match. Can one win twice in a row?',
    options: ['Yes', 'No, they take turns'], expected: 0,
    reason: 'The next draw starts fresh. Three draws need not include a repeat.',
    ask: 'One writer uses ten names but makes the same total number of different guesses. What happens to their odds?',
    choices: [
      ['Ten times higher', 'Names do not buy attempts. Count distinct guesses per second.'],
      ['They win every tenth page', 'There is no rotation or guaranteed turn.'],
      ['No advantage from names', 'The cost is making guesses. A winning guess proposes a page; others still check it.']
    ]
  },
  'sealed-pages': {
    predict: 'If only page 1 changes, how many seals must you replace in this three-page notebook?',
    options: ['One', 'All three'], expected: 1,
    reason: 'Page 2 still points to the old seal. Fixing that changes what page 3 must point to.',
    observed: hashes => `Last repair: ${hashes.toLocaleString()} hashes.`,
    ask: 'In a five-page notebook you edit page 4. Which seals must you redo?',
    choices: [
      ['4 and 5', 'A page includes the previous seal. The repair travels forward, never backward.'],
      ['Only 4', 'After replacing seal 4, page 5 still points at the old one.'],
      ['1 through 4', 'Page 3 does not contain seal 4. Look at which way the references point.']
    ]
  },
  'earn-proof-of-work': {
    predict: 'Go from 0 to 00. Must this search take exactly 16 times as many tries?',
    options: ['Exactly 16×', 'Only on average'], expected: 1,
    reason: 'One more hex zero admits about one in sixteen as many hashes. One pair of searches is not an average.',
    observed: ([one, two]) => `Tries for 0: ${one}. For 00: ${two}. ${two <= one ? 'The harder target took no longer this time.' : 'Would a different message give the same ratio?'}`,
    ask: 'Repeat the two-zero search with the identical header and starting nonce. What changes?',
    choices: [
      ['A different winning nonce', 'Fresh odds require fresh inputs. This search visits the same headers in the same order.'],
      ['Exactly 256 tries this time', '256 is an expectation over different starting examples, not a deadline.'],
      ['Same winner, time may vary', 'The same bytes give the same result. Unlike the text exercise, the header includes its target.']
    ]
  },
  'change-the-past': {
    predict: 'Now link the headers. If you edit block 1, does block 2 immediately lose its own hash match?',
    options: ['No', 'Yes'], expected: 0,
    reason: 'Block 2 still holds the old reference. Its own bytes have not changed, but its history is invalid.',
    ask: 'You repair only block 1. Why does block 2 now need work?',
    choices: [
      ['Its payments changed', 'Read its text again. A reference can be stale even with unchanged payments.'],
      ['Its previous hash is stale', 'Replacing the reference changes block 2’s header. Its old work was for different bytes.'],
      ['The target got harder', 'Compare the targets. The required work is the same; the input changed.']
    ]
  },
  'send-first-coin': {
    predict: 'Put a payment in the waiting list, not a block. Is it confirmed?',
    options: ['Yes', 'Not yet'], expected: 1,
    reason: 'The mempool is a local waiting list. A miner may choose other payments first.',
    ask: 'A block just arrived without your payment. How many confirmations does your pending payment have?',
    choices: [
      ['Zero', 'Count from the block that includes it, not from when you pressed Send.'],
      ['One', 'Open the new block. A payment missing from it gained no confirmation.'],
      ['One per wallet that saw it', 'Seeing a payment is not including it in a block.']
    ]
  },
  'win-mining-race': {
    predict: 'Miners race to include payments. Does backing a miner give it more attempts?',
    options: ['No', 'Yes'], expected: 0,
    reason: 'Back marks a favorite. Compare the share slider before and after backing.',
    ask: 'A miner making 80% of attempts just lost twice. What follows for the next race at the same shares?',
    choices: [
      ['A win is overdue', 'Past losses earn no credit. Try another round with unchanged shares.'],
      ['The share must be wrong', 'Even two losses are possible. A short streak is a poor estimate of a share.'],
      ['Still favored, not certain', 'More attempts improve the odds. A smaller miner can still find the next valid block first.']
    ]
  },
  'forge-a-block': {
    predict: 'The winner gets a payout. Can the miner claim less than the limit and still make a valid block?',
    options: ['Yes', 'No'], expected: 0,
    reason: 'The payout rule sets a ceiling. Here you reduced an unspent miner payout, not a signed transfer.',
    ask: 'A block pays the miner one unit above subsidy plus fees. What would ten more blocks on top fix?',
    choices: [
      ['The excess becomes valid', 'Later blocks add work, not permission to issue extra coins.'],
      ['Nothing; the payout is invalid', 'Nodes check the payout limit before comparing valid histories by work.'],
      ['The miner’s signature', 'The coinbase creates the payout. It does not spend a previous signed payment.']
    ]
  },
  'survive-halving': {
    predict: 'If fees stay positive and unchanged, does a halving halve the entire miner payout?',
    options: ['Yes', 'No'], expected: 1,
    reason: 'Separate new coins (subsidy) from fees paid by senders. Only the first part halves.',
    ask: 'A block pays 12 new coins plus 3 in fees. After a halving with the same fees, what can the miner claim?',
    choices: [
      ['9 coins', '6 new coins + 3 in fees. The subsidy halves every 210,000 blocks on Bitcoin mainnet.'],
      ['7.5 coins', 'That halves the fees too. Set fees to zero to see when the whole payout halves.'],
      ['6 coins at most', 'That is just the new issuance. The miner may also claim the fees.']
    ]
  },
  'beat-difficulty-adjustment': {
    predict: 'Halvings count blocks. What should difficulty do if blocks arrive too fast?',
    options: ['Up', 'Down'], expected: 0,
    reason: 'A stricter target accepts fewer hashes, slowing the average pace at the same hash rate.',
    observed: direction => `Your adjustment went ${direction}.`,
    ask: 'New run: target 10 seconds. Ten blocks averaged 18 seconds at 4 zeros. What does this lab require next?',
    choices: [
      ['5 zeros', 'Another zero would make a slow search even slower on average.'],
      ['3 zeros', '18 exceeds the lab’s 15-second threshold. Bitcoin mainnet instead adjusts a numeric target every 2,016 blocks.'],
      ['4 zeros until a halving', 'Issuance and target adjustment use separate clocks. Check the pace meter.']
    ]
  },
  'follow-stronger-chain': {
    predict: 'In Rewrite history, is catching up to equal work enough to switch?',
    options: ['Switch at a tie', 'Must overtake'], expected: 1,
    reason: 'At a tie this model keeps the current branch. Extra zeros on one lucky hash give no bonus.',
    ask: 'Imagine different targets. After a split, valid A adds 3 blocks worth 16 each. Valid B adds 2 worth 32 each. Which wins?',
    choices: [
      ['A: more blocks', 'Count work, not height. The three blocks add 48 units.'],
      ['Whichever used more tries', 'Nodes cannot see discarded guesses. Work comes from each block’s required target.'],
      ['B: more work', '64 beats 48. Counting blocks works only when every block contributes the same work.']
    ]
  },
  'predict-two-nodes': {
    predict: 'Two computers hear about the split in different orders. Must they agree right away?',
    options: ['Yes', 'Not necessarily'], expected: 1,
    reason: 'Each node sees only delivered blocks. The first tip seen can differ at equal work.',
    ask: 'A third node knows only B. Another node extends A but the message is delayed. What does the third node select now?',
    choices: [
      ['B until it learns more', 'Nodes decide locally. A higher-work valid branch can change that decision once delivered.'],
      ['A immediately', 'An undelivered block cannot be checked or counted.'],
      ['Whatever most nodes chose', 'Nodes do not poll a majority of computers. Compare the histories this node has seen.']
    ]
  },
  'wait-for-confirmations': {
    predict: 'A shop waits for six confirmations. Can a smaller miner still replace the branch with the payment?',
    options: ['Still possible', 'Impossible'], expected: 0,
    reason: 'Waiting reduces the risk at these shares. It does not rule out a lucky run.',
    observed: ([share, zero, six]) => `At ${share}%: ${zero} reversals without waiting, ${six} after six confirmations, per 100 trials. ${six >= zero ? 'Your samples did not show a drop. Compare the model estimates.' : ''}`,
    ask: 'A shop sees no reversals in 100 tries. What can it conclude?',
    choices: [
      ['The risk is zero', 'A rare event can be absent from a small sample. Compare the model estimate.'],
      ['The next try must reverse', 'Earlier trials do not force the next outcome. Run a second batch.'],
      ['None in this sample only', 'The sample describes those runs. The estimate also assumes the attacker never stops, unlike this lab.']
    ]
  },
  'get-payment-in': {
    predict: 'Before the first confirmation, can spending a waiting payment help it get into a block?',
    options: ['Never', 'Sometimes'], expected: 1,
    reason: 'A child spends its parent’s output, so it needs the parent first. Compare their combined fees per byte (sat/B).',
    ask: 'A 100-byte parent pays 100 sat. A 300-byte child pays 1,500 sat. What rate does the pair offer?',
    choices: [
      ['3 sat/B', 'Averaging 1 and 5 gives equal weight to unequal sizes. Add the bytes first.'],
      ['4 sat/B', '1,600 sat divided by 400 bytes. Choosing by package rate is miner policy, not a validity rule.'],
      ['5 sat/B', 'That counts only the child. Its parent also needs space.']
    ]
  },
  'prove-a-payment': {
    predict: 'The payment made it into a block. Can changing just a neighboring hash break its proof?',
    options: ['Yes', 'No'], expected: 0,
    reason: 'Every sibling contributes to the path. Changing one changes the root computed from that path.',
    observed: n => `First difference: level ${n}.`,
    ask: 'A shop gets a matching path to a supplied header. What did it check?',
    choices: [
      ['Inclusion under that root', 'The path connects the transaction to this root. It does not validate the block or select a chain.'],
      ['The sender’s signature', 'The path combines hashes. It never checks a spending key.'],
      ['That the payment is final', 'The header could belong to a discarded branch. Check which history it belongs to.']
    ]
  },
  'sign-a-payment': {
    predict: 'Inclusion is one check. For permission, can Bob sign the same words and pass with Alice’s public key?',
    options: ['Yes', 'No'], expected: 1,
    reason: 'The check needs both the signed text and the matching public key.',
    ask: 'Alice signs “Pay 5”. A copy now says “Pay 50”. What restores the original signature check?',
    choices: [
      ['Use Bob’s public key', 'Changing keys cannot restore the text Alice signed.'],
      ['Mine the edited text', 'Mining changes a block proof, not what the signature covers.'],
      ['Restore “Pay 5” and use Alice’s key', 'The original message and public key match again. This lab signs text, not a serialized Bitcoin transaction.']
    ]
  },
  'test-a-signature': {
    predict: 'From text to a signed transfer: will re-mining a changed amount fix the signature?',
    options: ['No', 'Yes'], expected: 0,
    reason: 'Look at the checks separately: the header passes, but the signed amount changed.',
    ask: 'A merchant sees a matching Merkle path and more work on a branch with an invalid required signature. What should a validating node do?',
    choices: [
      ['Accept the heavier branch', 'Work ranks valid branches only. It cannot authorize a spend.'],
      ['Reject the invalid block', 'Inclusion, work and permission are separate checks. Undo the edit to mine again, or try a different payment.'],
      ['Wait for six more blocks', 'Confirmations can reduce reorganization risk. They cannot fix a failed spending rule.']
    ]
  }
};
