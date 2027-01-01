# Domain language

Terms used in code, tests and docs of proofofwork.fyi. Decisions that shape them live in
`docs/adr/`.

## Simulator

- **Chain module** — `web/src/lib/blockchain.js`. Owns every block rule: reward and halving,
  coinbase, merkle root, header hash, proof-of-work check, appending. The workbench session only
  runs the miner races against it and keeps the run's state.
- **Workbench session** — `web/src/lib/workbenchSession.js`. The simulator run the learner steers:
  the miner races and their progress, Auto-mine and Auto-transact with their intervals, the last
  round, slow motion, backing, and saving after every change. It owns the chain; views read its
  snapshot (plain views, never the chain) and call its actions, each answering with the snapshot
  after its commit and typed events (`block-accepted`, `block-tampered`, `block-remined`, …).
  `useWorkbenchSession` only subscribes React to it.
- **Header** — the 80 bytes of every block, in Bitcoin's format (ADR 0002): version, previous hash,
  merkle root, time in seconds, bits, nonce (`shared/bitcoin-block.mjs`). Its double SHA-256,
  byte-reversed for display, is the block hash.
- **Candidate** — a block prepared for one miner by `chain.prepareCandidate(miner)`: everything
  except the nonce is fixed (previous hash, merkle root, time, bits, transactions with the coinbase
  first). `header` is the hex of the first 76 header bytes.
- **Target** — the largest hash a block may have, stored in the header as compact **bits**. A
  learner chooses a number of leading hexadecimal zeros (`block.difficulty`, the unit of the UI);
  `bitsOfZeros` turns it into the easiest target that still demands those zeros, and
  `meetsTarget` decides. Each extra zero makes a valid hash about 16 times rarer. Raising the
  difficulty keeps the chain; lowering it by hand starts a new chain (as **Restart chain** does, at the new difficulty),
  so a longer chain always took more work (ADR 0004): `chain.requestDifficulty(n)` answers
  `needs-reset` instead of lowering a chain with a block after genesis. The **retarget** (automatic
  adjustment) is a rule of accepting a block: at every tenth height `acceptBlock` sets the target from
  the attempts per second of the last ten races and the **target block time**, by at most 16 times
  either way (`lib/miningTarget.js`). The new target is rarely a whole number of zeros, so its zeros
  are necessary, not sufficient: texts say "starts with at least". The block records it as `block.retarget` (`{ from, to, fromBits, toBits, targetSeconds, seconds }`),
  even when the count of zeros stays, so views read the fact instead of recomputing it. The block records the check with the pace and
  the target block time it used, and as `expected` the average block time at the measured speed that it compared
  with it; a save from before these were recorded carries only `{ from, to }`. It may lower without a restart.
- **Target block time** — the pace the retarget steers towards (`chain.targetSeconds`, 10 s by
  default): a setting of the chain, saved with it and kept by a restart.
- **extraNonce** — a counter in the coinbase. When all 2^32 nonces of a candidate are tried, the
  next round mines with extraNonce + 1, which changes the coinbase, the merkle root and with them
  the header.
- **Accept** — `chain.acceptBlock(candidate, nonce, hash)` re-checks the hash, the target and that
  the chain tip has not moved; only then the block is appended. `stale` means the tip moved,
  `rejected` means the proof is wrong.
- **Transaction** — a legacy Bitcoin transaction (`web/src/lib/tx/transaction.js`): inputs that spend
  earlier outputs, outputs with a value in satoshis and a locking script. Its id (**txid**) is the
  double SHA-256 of its bytes, displayed byte-reversed.
- **Coin / UTXO** — an unspent output. `validateChain` (`web/src/lib/tx/utxo.js`) walks the blocks and
  the mempool and is the only source of the UTXO set; a wallet's balance is the sum of its coins.
- **Change** — the output that returns what a payment did not use to the sender.
- **Fee** — what a transaction's inputs leave over after its outputs; never stored, collected by the
  miner in the coinbase.
- **Fee rate** — a fee per byte of the transaction, in satoshis per byte (sat/B). A sender picks
  1, 5 or 20 sat/B (`FEE_RATES`); `chain.planAtRate` prices the transfer from its estimated size
  (the longest signature, so the real rate is never lower).
- **Block space** — the room in a block: at most `MAX_BLOCK_BYTES` (1,600), of which
  `BLOCK_RESERVED_BYTES` (300) stay free for the header, the transaction count and the coinbase;
  payments share the rest (`BLOCK_SPACE`, 1,300 bytes, about five transfers). Scaled down from
  Bitcoin's so a few transfers already compete.
- **Block template** — `chain.blockTemplate()`: the pending transactions the next block takes, as a
  miner chooses them, like Bitcoin Core: a transaction only together with the pending ones it spends
  from (its **package**), the package with the highest fee per byte first, only while it fits. A
  child with a high fee so pulls its cheap parent along (**child pays for parent**). Every other
  entry **waits** with a reason: `full`, `parent` (its parent has no room), `invalid` (an edit of
  history orphaned it) or `late` (it came after the running search had begun, which keeps the payments it
  started with). `prepareCandidate` builds the block from it, so the coinbase claims only the
  fees of the included transactions. The simulator and the standalone fee exercise both use
  `selectPayments` in `web/src/lib/blockTemplate.js`. It records the packages chosen in order.
- **Followed payment** — a single transaction ID selected for this visit. A manual payment is
  selected automatically unless the learner has pinned another by opening it. The proposal can
  change before mining. Only the transactions in the accepted block decide inclusion. A prediction
  belongs to a particular height and stays local. A restart or reload clears the selection.
- **Coinbase** — transaction 0 of a block. It spends nothing and may claim at most the block's
  **subsidy** plus its fees. The genesis coinbase cannot be spent.
- **Subsidy** — the new coins a coinbase may create (`block.subsidy`, in satoshis). It follows from
  the predecessor's subsidy, halved where the block is marked `halved`, starting at the genesis
  reward; it is never taken over from a saved value, so a coinbase that claims more shows as
  `coinbase-overclaim`.
- **Next block** — `chain.nextBlock()`: what the chain says about the next block it will accept:
  its height, its subsidy (halved at a halving height), its target, and how far the next halving and
  the next retarget check are. Views read it and never derive it from the settings.
- **Memo** — a reference, stored as an OP_RETURN output of 0 value.
- **Transaction view** — `describeTx(tx)`, what the UI reads: inputs, outputs with their role, fee,
  signature state. `tx.createHash()` is the only thing the block layer reads from a transaction.
- **Merkle root** — `transactionRoot`: Bitcoin's Merkle tree over the transactions' txids
  (`tx.createHash()`), double SHA-256 in internal byte order, an odd level repeating its last hash.
  The header commits to it, so a changed transaction breaks the block hash.
- **Block status** — `chain.inspectBlocks()` per block: `hash-mismatch` (its content no longer
  produces the stored hash, or the stored hash misses its target), `link-broken` (its stored previous
  hash differs from the predecessor's stored hash), `built-on-broken` (own hash and link fine, but an
  earlier block is broken), `signature-invalid` and `transaction-invalid` (hash and link fine, but a
  ledger rule fails; `issue` names it, also while a hash mismatch still decides the status),
  otherwise `valid`. A valid chain (`chain.isChainValid()`) is exactly one whose statuses are all
  `valid` — the one validity rule of the Chain module; `fromSaved` admits an unedited save by it.
- **Edit** — a tampered value of a transaction's first output. `tamperTransaction` answers
  `{ applied, reason }` and remembers the original once; `undoTamper(block)` restores the originals
  of that block. An edit changes the txid.
- **Re-mine** — find a new nonce for a historical block at the current target after re-linking it
  to its predecessor's stored hash; its transactions stay as they are, so after 2^32 nonces the
  header's time moves one second instead of an extraNonce. Allowed only when every earlier block is
  `valid`, so a chain becomes valid again from the oldest broken block forward.
- **Epoch** — the number of halvings applied up to a block (`chain.epochAt(height)`).
- **Wallet (created)** — a non-miner participant the learner adds with `chain.addWallet(name)`;
  2–16 letters or digits, unique regardless of letter case.
- **Miner (created)** — a participant the learner adds with `chain.addMiner(name)`: a wallet that
  also races, with the wallets' name rules and name space, the average hashpower of the racing
  miners (an equal share) and no coins. It joins from
  the next race; at most `MAX_MINERS` (6) miners, so next to the defaults Hal, Dorian and Laszlo
  one more; it takes the spare miner color. Not to be confused with the visitor's **miner name**
  on the leaderboard.
- **Rename** — `chain.renameParticipant(name, next)`: a new display name for this session, with the
  wallets' name rules. Blocks and transactions store scripts, not names, so every view follows; the
  participant keeps its keys and its **color key** (fixed at creation). A reset restores the defaults.
- **Backing** — the learner's pick of a miner before a race; the result reports `backedWon`.
- **Hashpower / share** — a miner's `hashpower` is a weight of 1–100: the nonces it tries per turn.
  Its **share** is its weight over the racing (enabled) miners' weights, in percent: its chance to
  find the next block. `chain.setMinerShare(name, percent)` sets 5–90 % and gives the other racing
  miners the rest in their previous proportion, so the weights add up to 100. It may change during a
  race: the running search takes the new weights from the next turn.
- **Luck** — per miner this session: blocks won against the sum of its shares at the end of each
  race, the blocks it should have won on average. Not saved.

- **Saved chain** — what the simulator keeps in `localStorage` (`proofofwork-chain`,
  `web/src/lib/chainStore.js`) to survive a reload; the chain module defines its form
  (`chain.toSaved()`, `Blockchain.fromSaved(saved)`): the blocks as stored (header fields and raw
  transaction bytes, edits included), the mempool, the participants with their recovery phrases, the
  open edits and the chain settings. Everything derived (UTXO set, statuses, balances, subsidies) is
  recomputed on load, except the signatures: those this browser checked before saving count as
  checked in every block whose hash still fits, like Bitcoin Core's `assumevalid`; the save names
  the bad ones. A chain beyond 2,000,000 characters is kept block by block in IndexedDB
  (`web/src/lib/longChainStore.js`) and `localStorage` holds a marker; the older save stays until
  the newer one is complete. A
  save is refused when it comes from another genesis, has an unknown version or broken data, when a
  setting is outside the range its setter allows (difficulty, halving interval of 2–100 blocks,
  target block time), or when an unedited chain no longer validates by the one validity rule
  (**Block status**: every status `valid`, targets included). The sole exception to the setter ranges
  is the factory-default halving interval of `210000` blocks, which is accepted based on the stored
  value alone. The simulator then starts fresh, reports the refusal and saves nothing until Restart
  chain: the refused save stays, because this version may be the one at fault (a bad release, a
  rollback) and the next one reads it again. An edited save still loads while invalid, exactly as it
  was left. Saved after every change; Restart chain replaces it. Saves written by released versions
  are kept as test data in `web/src/__tests__/fixtures/released-chains.json`.
- **Two tabs** — one browser has one saved chain, however many tabs show it. Every save leaves a
  **stamp** (`proofofwork-chain-stamp`: a number that counts on, and the tab). A tab never saves over
  a stamp it has not seen. It **takes over** that chain first, as after a reload, and goes on with
  it: Auto-mine continues on the shared chain, and a search for a block found over there ends. A tab
  out of sight that does nothing by itself waits until it is looked at. Restart chain counts for
  every tab and switches Auto-mine and Auto-transact off there too. A tab whose own chain no save
  holds, because there is no room or this version cannot read what is stored, keeps it unsaved.

## Search

- **Nonce search** — `web/src/lib/powSearch.js`. One module for the miner race, the hash lab, the
  chain lab and the pool: `search` (in-process) and `runSearch` (Web Worker in the browser, inline in
  tests) share one interface. An entrant is either a `header` (simulator and labs: a 32-bit nonce
  completes the 80 bytes, double SHA-256 against `bits`) or text (the pool: SHA-256 of
  `prefix + nonce + suffix` against leading zeros).
- **Midstate** — the SHA-256 state after absorbing the constant start once; each attempt clones it
  and hashes only the tail. For a header that start is its first 64 bytes.
- **Entrant** — one participant of a search (a miner, or the visitor in the pool) with a `weight`:
  the number of consecutive nonces it tries per round.
- **Search control** — `createSearchControl()`: live settings of a running search, `weights` by
  entrant id (from the next turn on) and `slow` (**slow motion**: one attempt every `SLOW_MS`,
  entrants drawn by weight, every attempt reported). A worker search receives each update as a
  message. The simulator ends slow motion with the race it was switched on for.
  Its time belongs to the block, not to the search time the difficulty check uses.
- **Search detail** — with `detail`, each entrant's snapshot also carries its **stream** (the newest
  `STREAM_LIMIT` attempts), its **best** attempt (the smallest hash) and `zeroCounts` (attempts by
  leading zeros, the last bucket holding `COUNT_ZEROS` or more). The miner race uses it.

## Labs

- **Start choice** — `web/src/lib/startChoice.js`. What a first visitor answers to "Where do you want
  to start?": `new` (hashes are new), `hash` (knows hashes) or `play`. It decides which Basics scenes
  count as skipped (`skipsOf`) and the **tone** of mission texts (`toneOf`: `plain` or `technical`).
  Kept in `localStorage` (`proofofwork-start`); it is a preference, not progress.
- **Arrival tour** — `web/src/lib/tour.js` and `components/workbench/WorkbenchTour.jsx`: five stops over
  the workbench regions marked `data-tour`, shown once to a guided learner (`proofofwork-tour-seen`).
  It reads the same **tone** as the mission texts.
- **Introduction** — `web/src/lib/introduction.js` and `components/introduction/`: twelve **stops** over
  two real blocks, shown once in free play after the welcome (`proofofwork-introduction-seen`) and
  again from the menu. It leads and lights one part of the dark page; the arrival tour only points.
- **Basics course** — the six scenes before the simulator (`web/src/components/basics/`), each a
  mission of the chapter `basics` shown in the Basics view. A scene builds its own evidence and
  reports it like a lab. Its words are everyday pictures, handed over to the simulator's terms once,
  on the last screen: **page** (block), **seal** (hash), **lucky number** (nonce), **notebook**
  (blockchain), **the draw** (mining), **postage** (proof of work), **writer** (miner).
- **Fingerprint picture** — `web/src/lib/fingerprintArt.js`: rings drawn from the 32 bytes of a hash,
  so two hashes look different at a glance. A picture of the hash, never a second identifier.
- **Sealed pages** — `web/src/lib/sealedPages.js`: the course's three-page chain. A seal is the
  SHA-256 of the previous seal, the page text and a number; **Guessing** is the number of leading
  zeros a seal must have (off, 2 or 3). **Re-seal** keeps seals that still fit their text and predecessor; it is what a forger would do, never a repair Bitcoin makes. With guessing off, each replacement takes one hash. The displayed cost counts attempts to find replacement seals.
- **Text hashing** — the first Hash lab experiment hashes exactly the visible UTF-8 text once with SHA-256. A manual edit finding a leading zero earns a first proof and says on which try it came. Automatic tries reuse the text search, with a visible space and number appended. It is free play and separate from Bitcoin block-header hashing; its guided form is the Basics scene "Guess a fingerprint".

- **Mission evidence** — `web/src/lib/missions.js` advances only the active step. Workbench
  evidence is derived from the events of the *Workbench session* (`missionEvidence.js`,
  `evidenceOf`); App only reports it, and a lab builds its evidence there too (`merkleEvidence`).
  `experimentOf` (`missions.js`) names the Chain lab experiment of a mission. `missions.js`
  names a mission's screen, Chain lab experiment and Hash lab lesson (`screenOf`). The fee
  mission observes a low-fee payment waiting for space, a selected higher-fee child that spends
  it, and both transaction IDs in an accepted block (`missionEvidence.js`). The Merkle mission
  requires a valid proof followed by one well-formed changed sibling for the same payment/root.
  The signature mission edits and re-mines a signed transfer in the newest block: every
  hash/target/link must check out while its signature and the whole chain remain invalid.
  There are no descendants to re-mine; the existing API refuses re-mining past an invalid
  ledger block. Undo and reset discard unfinished evidence.
- **Mission progress** — version 2 in `localStorage` (`proofofwork-missions`): `completed` is a set
  of mission ids, `skipped` the ones a learner passed over. The **active mission** is the first in
  track order that is neither. A version 1 save (an in-order prefix of the old track) is read as that
  set; a Basics scene before a completed mission counts as skipped, so nobody is sent back into the
  course. The track is grouped into **chapters** (`CHAPTERS`): Basics, Proof of work, The simulator,
  Going deeper. In guided mode, the last observation opens a **transfer case** (`review`)
  for the active ID. Only a correct answer completes it. A saved case may include the
  optional prediction index, never the retry or a snapshot of the lab. Restore a case only
  if it still matches the active ID. Practice counts observations separately and awards no
  guided credit. Tabs join their progress (`joinProgress`): a mission completed in one is completed
  in all, the starting point chosen last counts, and the current step stays with its tab.
  See [the walkthrough](docs/learning-path.md).

- **Hash lab / chain lab / learning path** — isolated experiments with their own temporary state;
  they never change the simulator chain or wallets. The block-header and chain experiments hash real 80-byte headers: the learner's
  text stands in for the transactions, its double SHA-256 is the merkle root, and a fixed clock
  keeps results dependent only on what the learner types.

- **Fork experiment** — isolated Chain Lab network model. Original and alternative
  histories share a starting anchor. Whole-branch validity and fixed target work
  determine local fork choice: only strictly greater work replaces the incumbent.
  A **reorganization** is this model selecting the other valid history. At the
  one-hex-zero target (`bits` 0x200fffff) each block adds 16 expected-work units, independent of
  actual attempts or lucky extra zeros. **Hash power** is a nominal per-attempt probability,
  not measured hardware throughput. A rewrite changes a toy payment text record;
  it does not forge signatures or move coins. Runs are capped at twelve new blocks.

- **Node prediction** — the Two nodes experiment (`NodeViews.jsx`) asks before each delivery
  which tip a node will select; the answer is read from its own node model after the delivery.

- **Double spend experiment** — `web/src/lib/doubleSpendLab.js`. Both branches continue from
  one shared start block. A payment sits in the honest branch's first block; an attacker with a
  nominal **hash share** mines a secret branch that pays the coin back. The merchant ships after
  `confirmations` honest blocks; the attempt is **reversed** when the secret branch is strictly
  longer after shipping, and fails when the attacker is 20 blocks behind. Blocks are drawn by
  share, not hashed. `reversalChance` is the analytic chance for an attacker who never gives up.

- **Signature experiment** — `web/src/lib/signatureLab.js`. A per-visit key pair for Alice and Bob
  (secp256k1); a signature is ECDSA over the SHA-256 of a payment text. It fits exactly one text
  and one public key. Toy text, not a Bitcoin transaction.

- **Workbench inclusion copy** — `web/src/lib/workbenchProof.js`, captured when the learner
  opens a transaction's proof. Serialized transaction strings and the original header fields
  detach the experiment from the session's mutable transaction objects. Its tree derives from
  those bytes, but verification always targets the stored header root, so a preexisting edit
  stays visible. Lab edits change only a TXID or proof sibling. The copy is temporary and
  never advances missions; inclusion does not establish transaction or chain validity.

- **Merkle proof** — what a light client (SPV) needs to know that one transaction is in a block
  without the block's other transactions: the txid, and per tree level the sibling hash and the side
  it sits on (`web/src/lib/merkleLab.js`, `proofFor(index)`). Hashing up the path must give the
  header's merkle root (`verifyProof`); a block of n transactions needs ceil(log2 n) siblings. The
  **Prove a payment** experiment in Chain lab uses toy payment texts as transactions (txid = double
  SHA-256 of the text) under a fixed 80-byte header; with a reference to the block's own tree it
  names the first level where an edited proof diverges. The pool's **merkle branch** is the same
  proof for transaction 0.

## Pool and leaderboard

- **Miner name** — the public name a visitor mines under. It is not an account; people using the same
  name share a leaderboard entry.
- **Round** — a recent Bitcoin block the server offers. A block counts while its round is one of the
  last 144 Bitcoin blocks, so nobody can mine further ahead.
- **Signature** — the name in a coinbase's tag plus a last OP_RETURN output of 0 value, the
  **commitment**: `SHA256(proofofwork.fyi|genesis|round|name|)`. With a name, every candidate of every
  miner in the browser is signed, so every block counts whichever miner wins (ADR 0003).
- **Block proof** — what the server re-checks and the board stores: header, coinbase and the **merkle
  branch** from the coinbase to the root. The server checks the work and the signature, never the
  block's place in a chain, which lives in one browser. The rule exists once for browser and server
  (`shared/pool-proof.mjs`, `commitsTo`): the coinbase starts like a coinbase, ends with the
  commitment, and the header's merkle root commits to it; **Verify** in a profile applies the same rule.
- **Proof score** — the rank value of a block proof's hash, 2^252/(hash + 1), relative to one leading
  hex zero (`proofScore`, the boards' `difficulty` field). Not Bitcoin's difficulty
  (`hashDifficulty` in `shared/bitcoin-block.mjs`).
- **Best hash** — the smallest hash of a name; it decides the rank. The server keeps one block per
  name and round, plus how many were sent.
- **Miner profile** — the public page of one miner name (`#/pool/<name>`, `GET /api/miner?name=`):
  every round the name has a block in (newest Bitcoin block first, at most 200), with its ranks in
  the last-144 window and all time, the places it would have on those boards. A hidden name answers
  like an unknown one. Names match exactly, as the board groups them. Summary totals and best hashes cover every retained row for that name, separately for the window and all time; each displayed round includes its rank among visible retained names. Finished-round history (`GET /api/rounds`, optional limit 1–20) derives the newest 20 rounds below the window from the same rows, excluding hidden names. Eviction can remove weak entries and counts, so these are retained-data summaries, not a permanent ledger.

## Hosting

- **Lab zone** — the network area on the shared Hetzner app host where prototypes run as
  self-contained releases (`deploy/lab/`), firewalled from the database, monitoring, tailnet
  and other Docker networks. Each stack has its own Cloudflare tunnel and moves to another host by
  copying its directory.
