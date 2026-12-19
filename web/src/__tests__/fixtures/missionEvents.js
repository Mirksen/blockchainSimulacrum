// Event sequences that complete each mission from its first step (synthetic evidence,
// shared by missions.test.js and AppMissions.test.jsx).
const hex = char => char.repeat(64);

export const COMPLETE = {
  'copy-problem': [{ type: 'copy_tried', kind: 'photo' }, { type: 'copy_tried', kind: 'double-spend' },
    { type: 'copy_tried', kind: 'rejected' }],
  'see-a-fingerprint': [{ type: 'fingerprint_made', baseline: true, hash: hex('1') }, { type: 'fingerprint_made', hash: hex('2') },
    { type: 'fingerprint_made', hash: hex('1') }],
  'change-one-letter': [{ type: 'fingerprints_compared', changed: 31, right: hex('a') },
    { type: 'fingerprints_compared', changed: 35, right: hex('b') }, { type: 'fingerprints_compared', changed: 28, right: hex('c') },
    { type: 'fingerprints_compared', changed: 33, right: hex('d') }],
  'why-guess': [{ type: 'draw_finished', winner: 'Writer A', rolls: 12 }, { type: 'draw_finished', winner: 'Writer B', rolls: 3 },
    { type: 'draw_finished', winner: 'Writer A', rolls: 40 }],
  'sealed-pages': [
    { type: 'seals_checked', valid: false, edited: true, page: 1, zeros: 0, pageOneBroken: true },
    { type: 'seals_repaired', zeros: 0, hashes: 3, valid: true, pageOneWasBroken: true },
    { type: 'seals_checked', valid: false, edited: true, page: 1, zeros: 3, pageOneBroken: true },
    { type: 'seals_repaired', zeros: 3, hashes: 4096, valid: true, pageOneWasBroken: true }
  ],
  'get-payment-in': [
    { type: 'fee_market_checked', chainValid: true, waiting: [{ txid: 'a'.repeat(64), reason: 'full', rate: 1 }] },
    { type: 'fee_market_checked', chainValid: true, packages: [{ parent: 'a'.repeat(64), child: 'b'.repeat(64), higherFee: true, selected: true }] },
    { type: 'fee_market_checked', chainValid: true, acceptedBlock: 'c'.repeat(64), confirmed: ['a'.repeat(64), 'b'.repeat(64)] }
  ],
  'prove-a-payment': [
    { type: 'merkle_checked', root: 'a'.repeat(64), txid: 'b'.repeat(64), valid: true, editedSibling: false },
    { type: 'merkle_checked', root: 'a'.repeat(64), txid: 'b'.repeat(64), valid: false, malformed: false, editedSibling: true, failedAt: 1 }
  ],
  'test-a-signature': [
    { type: 'block_tampered', blockIndex: 2, signed: true, newest: true },
    { type: 'block_remined', blockIndex: 2, chainValid: false, hashesAndLinksValid: true, signatureInvalid: true, editPresent: true }
  ],
  'change-fingerprint': [{ type: 'manual_hash_found', hash: '0' + 'a'.repeat(63) }],
  'earn-proof-of-work': [{ type: 'work_found', difficulty: 1, attempts: 7 }, { type: 'work_found', difficulty: 2, attempts: 301 }],
  'send-first-coin': [{ type: 'transaction_created' }],
  'win-mining-race': [{ type: 'miner_backed', name: 'Minas' }, { type: 'block_mined', backedWon: false, epoch: 0 },
    { type: 'block_mined', backedWon: true, epoch: 0 }],
  'change-the-past': [{ type: 'chain_checked', consistent: false, changedFirstBlock: true },
    { type: 'chain_checked', consistent: true, changedFirstBlock: true }],
  'forge-a-block': [{ type: 'block_tampered', blockIndex: 2 }, { type: 'block_remined', blockIndex: 2, chainValid: false },
    { type: 'block_remined', blockIndex: 3, chainValid: false }, { type: 'block_remined', blockIndex: 4, chainValid: true }],
  'survive-halving': [{ type: 'block_mined', backedWon: false, epoch: 0 }, { type: 'block_mined', backedWon: true, epoch: 0 },
    { type: 'block_mined', backedWon: false, epoch: 1 }],
  'beat-difficulty-adjustment': [{ type: 'difficulty_changed', direction: 'up' }],
  'follow-stronger-chain': [
    { type: 'fork_round', scenario: 'rewrite', rounds: 1, originalWork: 48, alternativeWork: 32, selected: 'original', reorganized: false },
    { type: 'fork_round', scenario: 'rewrite', rounds: 3, originalWork: 48, alternativeWork: 64, selected: 'alternative', reorganized: true }
  ],
  'predict-two-nodes': [
    { type: 'nodes_revealed', stage: 'tie', prediction: '3A', correct: false },
    { type: 'nodes_revealed', stage: 'extend', prediction: '4A', correct: true },
    { type: 'nodes_revealed', stage: 'switch', prediction: '4A', correct: true }
  ],
  'wait-for-confirmations': [
    { type: 'double_spend_run', share: 25, confirmations: 0, attempts: 100, reversed: 0 },
    { type: 'double_spend_run', share: 25, confirmations: 6, attempts: 100, reversed: 3 }
  ],
  'sign-a-payment': [
    { type: 'signature_checked', valid: true, signer: 'alice', checkedWith: 'alice', messageChanged: false, signatureChanged: false },
    { type: 'signature_checked', valid: false, signer: 'alice', checkedWith: 'alice', messageChanged: true, signatureChanged: false },
    { type: 'signature_checked', valid: false, signer: 'bob', checkedWith: 'alice', messageChanged: false, signatureChanged: false }
  ]
};
