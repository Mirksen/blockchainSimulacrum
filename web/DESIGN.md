# proofofwork.fyi — Design System

How the product feels, speaks and behaves, and what it is built from. The
order is deliberate: feeling first, then language and behavior, colors and
components last. Anyone building or changing a view checks it against every
section.

**In force or target picture.** A section without a marker is in force: new
and changed code follows it, and deviations in existing code are named under
[Deviations](#deviations). A section marked "Target picture" is decided but
not yet built. Origin and trade-offs of a rule live in the PR, not here; the
workshop behind the current design is in PRs #14 and #15. The product is the
reference. Start with the shared [foundation](#foundation), then the relevant
[component](#components) and its [narrow-screen checks](#narrow-screen-checks).
Rules without a named automated check require visual or interaction review;
a passing build does not certify the whole design.

## Panorama is the product reference

Panorama is home and defines how the whole product looks and behaves, including
Basics, the labs, leaderboard, lesson links and future views. Matching tokens
alone is not enough. Compare the same object on both sides of a transition.

- **Same object, same construction.** Reuse `BlockModel` (Polar housing, inset
  display, lid, light, upright stored fingerprint). In tight diagrams shorten
  the caption, not the material. Real blocks carry their own stored hash,
  including on competing branches and at each node. A simulated position in
  Double spend has a number but **no** invented hash, seal or proof lights.
  A signature, a transaction or a tree path need not look like a block.
- **Same interaction.** A compact block opens from its position into
  `BlockInspector`; show only the facts of that experiment. Return to the same
  block on close. Support tap, keyboard, Escape and focus return. With reduced
  motion keep all information and skip travel and arrival animation. A status
  or selection must also be identifiable without movement or color.
- **Proof is not status.** Use `--proof-color` for leading hash zeros, target
  digits and proof emphasis, including the winner ticker, Basics, Hash lab and
  fork histories. On the always-dark inset display use the fixed bright
  `--bitcoin` orange in both themes for contrast. Keep the remaining hash neutral. A successful validation
  may be green; its hash does not turn green. Red can identify a missed digit.
- **One home.** The bridge mark, the wordmark and the Panorama tab lead home and
  keep the chain. A view adds no **Back to Panorama** button of its own; only a
  copy opened from a Panorama block offers the way back to that block. Keep
  direct, bilingual lesson URLs usable without a simulator session.
- **Verify the transition.** Compare a populated ticker with the chain; open
  and close a fork block; follow a lesson link with the OS set to the opposite
  theme. Check dark and light, desktop and narrow phones, including 320 px.
  Use local fixtures, never a live leaderboard submission for design review.

## Core feeling

proofofwork.fyi is a calm lab partner that lets you touch how proof of work
holds a chain together. It looks like a real block explorer, shows one thing
to do next, explains what just happened in plain words, and never pretends to
be real money or a real network.

Five principles follow from that. They decide when a detailed rule is
missing:

1. **One step leads, the rest accompanies.** Give the next step one filled
   primary action. A live result such as a payment proof needs no submit button.
   A pressed Auto shares its action's fill, not its keyboard focus. A permission
   notice or an open dialog has its own actions.
2. **Show the mechanism, then the number.** A hash is shown with what to look
   at: its leading zeros, the link to the previous block. The chain is the
   picture on top; numbers are a quiet line beside it.
3. **Calm means meaning.** Color, glow and motion carry a statement (a miner,
   a broken link, a running race) or are absent. Intact states are neutral;
   color appears when something needs attention.
4. **Everything at once, nothing squeezed.** Panorama shows mining and payments
   together, with block details on demand, and every card
   is as tall as its content.
5. **Honest about the model.** Coins are virtual and the node network is a
   local simulation. The public leaderboard is real. Restarting a local chain
   does not withdraw a submitted proof (ADR 0003).

Panorama uses an adaptive numeric target, or a fixed challenge of 6–10 leading
hexadecimal zeros. Step by step retains the manual 1–10 zero controls for lessons.
Each extra whole zero on the fixed scale multiplies expected attempts by about 16. Pause stops the active search without committing an unfinished block.
Raising the difficulty keeps the chain; lowering it by hand starts a new chain
after a confirmation dialog, so a longer chain always took more work (ADR 0004).
The automatic adjustment every 10 blocks may lower it without one.

## Language and tone

English and German, short sentences, plain words. Switch language without
resetting the experiment or translating its data. Localize hints, errors and
accessible names too. The language switch shows the destination language.
The compact button’s accessible name starts with the visible code, EN or DE
(`src/i18n.js`, `src/components/LanguageSwitch.jsx`,
[language guide](README.md#english-and-german); `check:languages`, `test:languages`).
Keep fixed visible words and target digits in the accessible name. Put the
ticker's changing leader in its description. Check both languages in
`MissionRail.test.jsx`, `TextHashLab.test.jsx`, `LeaderboardTicker.test.jsx`,
`Experiment.test.jsx` and `NetworkReplay.test.jsx`.
Use the blockchain terms the simulation shows (hash, nonce, mempool,
coinbase, difficulty). German keeps “Proof of Work”, like the name of the page, and gives the
German word only once, as its explanation (`lint/languages.js`). A number and its unit stay on one line
(`lint/rules/formatted-values.js`).

| Rule | Instead of | Better |
|---|---|---|
| Buttons are verb plus object where the context is not unique | "Add" | "Mine block" |
| A plus sign replaces the verb in the header of the card that holds the object; the accessible name keeps the verb | "+ Create miner" | "+ Miner", announced as "Create miner" |
| Status says what holds, with its basis on request | "OK" | "Chain valid", a click adds "5/5 Hashes match · 5/5 Targets met · 5/5 Links intact · 5/5 Transactions valid" |
| Invalid states name the cause and never overclaim | "Chain broken from #2 on" | #2 "Hash mismatch"; #3 "Built on a broken block" (its own link is intact) |
| The coin is virtual, not "not real" | "no real coins" | "RogerThatscoin · virtual" |
| A hint says what happens next | "Mempool" | "goes into #5", "added when #5 is mined" |
| Running work names itself | spinner only | "Mining block #5…" |

Titles carry no full stop. Numbers use tabular figures; hashes and amounts
use the monospace font.

### Privacy pages

Keep the script-free privacy pages in the current theme via `#light` or
`#dark`. A direct link without a fragment follows the system. The return
link carries the page language back to Panorama (`/?lang=en` or `/?lang=de`).
Review the return with the opposite browser language in both themes
(`public/privacy.html`, `public/de/privacy.html`, `src/i18n/preference.js`).
`scripts/languages.acceptance.mjs` checks the pages and theme.

### An address without a page

It answers 404 with a page in the look of the privacy page, never with nothing: what happened, that
the chain is safe, and the ways to Panorama, the course and the experiments. Below `/de/` the page
is German, elsewhere English with German below it, because nobody chose a language yet
(`public/404.html`, `public/de/404.html`, `missingPage.test.js`). `/de` and `/en` are guessed
addresses of the app and lead there in that language (`public/_redirects`).

### Hints

Every control and every term a beginner may not know explains itself on
mouse hover and keyboard focus (Mirko, 2026-11-03). The reader has never
mined a block: a hint says what the thing is, what a click does and why it
matters, in one to three plain sentences (at most 320 characters), and is
as exact as the code. "Back Hal" says "Bet on Hal to win the next race, just
for fun: nothing is at stake", not "Back this miner".

- The texts live in `src/lib/hints/` (one catalog per area); components take
  them with `hint(key)` for controls and `term(key)` for words and labels.
  A view that loads on demand ships its catalog with it (the labs, the
  leaderboard page, the Basics course, Starting point, the settings, the block details of
  Step by step) and takes `hint` and `term` from that catalog; the first page carries only its own.
  `term()` adds a quiet dotted underline, so a learner sees what explains
  itself. An unknown key throws.
- One bubble (`HintLayer`, mounted once in `App.jsx`) shows them, in the top
  layer above dialogs. Escape, a click, typing and scrolling close it. Only a mouse
  that moves opens one: what slides under a resting pointer stays quiet. It keeps
  off the usage notice while that waits for an answer.
- Touch screens have no hover (Mirko, 2026-11-03), so a tap on a control
  stays a plain click. A tap on a term that is not itself a control opens its
  bubble. When the primary pointer cannot hover, **?** starts Explain mode.
  The home link and Missions bar have their own hints. A tap, Enter, Space
  or assistive activation explains the target without running its action.
  If there is no hint, the banner says so. Tab still moves focus. Done,
  Escape or **?** ends the mode. Focus and place on the page stay. The page
  keeps room below its end for the measured height of the banner, so its last
  control can be explained too. An open menu still scrolls (`HintLayer.jsx`, `TopBar.jsx`, `MissionRail.jsx`,
  `HintLayer.test.jsx`, `scripts/panorama.acceptance.mjs`).
- Below 768 px the bubble of a menu entry has its own place under the list. The
  menu is shortened by its tallest explanation and keeps that height from entry
  to entry. Below 480 px of height, as on a phone on its side, there is no such place: a menu entry explains
  itself on request only, not on keyboard focus (`lib/hints/menuRoom.js`,
  `TopBar.css`, `scripts/panorama.acceptance.mjs`).
- The arrow of the bubble shows only where it points at its element.
- The select that replaces the tabs of the Chain lab on narrow screens explains
  the current experiment on its label (`ChainLab.test.jsx`).
- A control that can be disabled carries its hint on a `.hint-wrap` span.
- Native `title` stays only where it reveals raw data (a full txid) and
  inside the chain tiles and links, which have their own tooltip; elsewhere
  it never explains.

## Information architecture

Use one primary heading per view. In the simulator it names the view and,
when available, the current experiment or profile. Keep the existing stage
heading visible. ARIA references must resolve in the current state
(`App.jsx`, `ChainLab.jsx`, `blockParts.jsx`, checked by
`scripts/languages.acceptance.mjs` and `ChainBand.test.jsx`).

- **Top bar:** the logo and wordmark link home to Panorama (`#/`) without resetting the chain. Navigation follows with **Basics · Panorama · Hash lab · Chain lab ·
  Leaderboard**, folded into the menu on phones. Free players can **Open the welcome**,
  **[Follow two blocks](#introduction)** or toggle **One block at a time** (Step by step)
  with its on/off state visible. **Settings**, **Choose a starting point**,
  **Find your way around** and **Explore Bitcoin questions** form one group.
  Sound, theme and usage sharing form another. Restart chain sits beside the virtual
  coin and save note, never at initial focus (`TopBar.jsx`, `TopBar.test.jsx`);
  the leaderboard ticker runs directly below it, except on the start question
  and in Basics, where nothing competes with the one idea on screen. The chain
  status is not repeated here (Mirko, 2026-11-03): it lives once, on the chain.
- **Browser titles.** Show the current view followed by `proofofwork.fyi`.
  In Basics and Chain lab, put the scene or experiment name first.
  Review the localized title after switching language and using Back and
  Forward (`App.jsx`, `src/lib/missions.js`).
- **Orientation in Panorama.** Switching miners keeps the drawer frame and
  resets the miner-specific controls. On phones, switching row and list marks
  the same block number once when visible, only while idle and with motion enabled.
- **Starting point** (`#/start`) asks "Where do
  you want to start?" with three statements a visitor recognizes themselves
  in, never level labels: "Bitcoin is new to me" (the Basics course from its
  first scene, plain words), "I know what a hash is" (the two fingerprint
  scenes count as skipped, technical words) and "Just let me play" (the
  workbench, skipping unfinished missions before "Send your first coin").
  The free play card previews the next open mission and the number skipped
  using the same progress rules as the choice. The question fills the main
  view. The top bar stays usable and a deep link is never redirected.
  **Choose a starting point** replaces the earlier skips and keeps completed
  missions. When guided Basics is partially complete, **Resume Basics** and
  the next scene title appear above the choices and carry the filled action.
  Otherwise a link here opens the fees experiment in the current language. Each choice shows a picture of what it opens: a copied coin, a fingerprint, the open
  housing. **Try a question without changing your starting point** below offers direct links
  to questions and the experiment catalog without changing the learner’s choice or skips. Every choice and question has its own hint (`lib/hints/start.js`). It has to hold for a returning visitor with progress too. The page has no Panorama entry of its own; tab and logo lead there
  (`StartChoice.test.jsx`, `missions-visibility.acceptance.mjs`).
- **Basics is the course before the simulator** (see
  [Basics course](#basics-course)): six scenes in their own view.
- **Panorama is the only simulator.** It shows the
  whole simulation at once:
  1. **Mission rail** on the left (collapsible).
  2. **Chain band** across the full width of the main column.
  3. **Card grid** below: Next block, Mempool and Wallets. In step-by-step
     exercises, the selected block stays below them. Activity follows on tall screens.
- **No separate pages for race or missions.** The race lives in the Next
  block card; missions live in the rail and point at the part of the
  workbench they need. The Basics scenes are the exception: they come before
  the workbench and need a screen with nothing else on it.
- Hash lab and Chain lab stay separate tools.
- Both labs use the [stage frame](#stage-frame). Hash lab offers **Text** and
  **Block header**. Chain lab offers six experiments: **Change the past**,
  **Competing branches**, **Prove a payment**, **Two nodes**, **Double spend** and
  **Sign a payment**.
- **Try a sample chain** in the selected block and the vertical list always
  opens **Change the past** (`#/chain-lab/repair`) with sample data. The Chain lab
  tab reopens the selected experiment. [Prove inclusion](#prove-a-workbench-transaction)
  uses the selected transaction instead. Review both sample links after a
  different experiment (`SelectedBlockCard.jsx`, `ChainTimeline.jsx`,
  `Workbench.jsx`, `App.jsx`).
- **Change the past** shows three housings joined by their links. Each caption
  distinguishes a mismatched seal from an outdated link and a failure inherited
  from an earlier block. Editing text leaves the stored hashes in place. After
  re-mining, identify the changed seal and the next link that needs updating.
  A press opens the block in the inspector with its checks, nonce, stored hash and
  80 header bytes. One card per block holds the data and **Re-mine Block N**; the
  first broken block has the filled action. Re-mining starts at nonce 0, so an
  invalid nonce never blocks re-mining (`ChainLab.test.jsx`).
- **Competing branches** has Competition and Rewrite history scenarios, a
  nominal hash-power split and one fork picture. Let scenario choices wrap
  on narrow cards (`ForkExperiment.css`, layout review). Draw the shared prefix once
  and keep both paths visible after a switch. A check identifies the selected
  path. A long history scrolls inside the picture and keeps the newest block in
  view (`ForkPicture.jsx`, `ForkExperiment.test.jsx`). Each block opens its record.
  Runs stop after twelve new blocks. Each branch states its block count, validity
  and accumulated expected target work. At the fixed one-zero target,
  every valid block adds 16 work units. Extra zeros and observed attempts add no
  extra work. A tie retains the incumbent; strictly more valid work can switch it.
  Changing power cancels unfinished work and keeps history; scenario/reset starts
  fresh. Leaving cancels pending work. Explain the altered payment as text, not a
  forged signature, real ledger or measured attack probability. Mission completion
  leaves the observed outcome visible. Closing guidance cancels pending lesson work
  and hides coaching; completed mission rewards remain.
- **Show sequence** moves focus to the diagram and plays only the recorded
  step. Keep the result beside the control and the final state readable with
  reduced motion. A new action replaces playback. Never repeat a draw, a
  submission or a mission event. Chain repair buttons keep their size as
  emphasis moves. A new signature seats the seal once.
- **Prove a payment** draws the block's tree. The learner chooses a block of 4, 16,
  256 or 4,096 toy payments (12 neighbor hashes for 4,096 transactions) and one
  transaction. With 4 or 16 transactions the whole tree is drawn and each leaf is
  a button. Choosing one traces the path upwards. Typing updates the verdict
  without restarting the trace. Replay stops at the first mismatch, also named
  beside the edited input. Larger blocks show only the path and its siblings (`MerkleTree.jsx`).
  On narrow stages with more than eight payments keep the wire endpoints in place
  and wrap the same buttons into rows of eight below. Mark the selection in both.
  Below, the path runs level by level from the txid to the computed root, each
  sibling with its side, next to the header's full 64-character Merkle root. The
  pill says "Inclusion proven" or "Inclusion not proven" and the status line why.
  Explain the root as a fingerprint shared by the transactions. A match proves
  inclusion under that root. Signature verification is a separate check.
  An edited payment text or sibling hash marks only the first diverging level, with
  its level named in text. The verdict is live, so the experiment adds no filled
  action; "Reset example" restores the 16-transaction example.
- **Two nodes** asks one prediction before each of its three deliveries (a fieldset
  with two radio options). Each node draws the histories it knows with the fork
  picture; the pill says whether both hold the same tip. The deliver button, the one filled action, stays disabled
  until a prediction is picked; the reveal names the prediction, whether it held and
  why, in the status line under the observation. Reset clears the predictions and
  moves focus to the first question. The first pair arrives in opposite orders
  with 420 ms between arrivals. Only the receiving node animates for block 4A.
- **Double spend** sets the attacker's hash share (10, 25, 40 %) and the
  confirmations the merchant waits (0, 1, 2, 3, 6). "Run one attempt" is the filled
  action; "Run 100 attempts" is quieter. The last attempt shows the honest and the
  attacker's secret chain as two rows of blocks on one scale with a "Merchant
  ships" marker. Both rows branch off one shared start block, drawn once, whose
  record says that both spend the same coin (`DoubleSpendExperiment.test.jsx`), and the pill says whether the payment stayed. Before the first
  attempt the rows show empty positions. Play the recorded draw order with
  a pause at shipment, then distinguish a tie from taking the lead. A batch
  highlights the changed row and leaves the last single attempt in place. A table compares reversed attempts with the model estimate per setting. Blocks are
  drawn by hash share, nothing is hashed; the note says so and that the estimate
  assumes an attacker who never gives up, while this one gives up 20 blocks behind.
- **Sign a payment** keeps one payment, its signature and the seal drawn from it on
  the stage. **Sign as …** signs the text as it stands; every later edit of text or
  signature, and the choice of public key, is checked live. The status line names
  the cause the lab knows (changed text, other key, edited signature). A match
  identifies the key used to check the text. Bob can sign the example about
  Alice without authorizing any transfer on her behalf. Alice's and
  Bob's keys have a card each, private keys only behind a disclosure. Keys are
  created per visit and never leave the browser.

### Existing features in the workbench

Features that reached master during the workshop get these places (lead
decision, 2026-10-27):

- **Leaderboard** is the last tab: Basics · Panorama · Hash lab · Chain lab ·
  Leaderboard. The labs and the board are views behind the tabs, not dialogs;
  the tab is in the URL (`#/hash-lab`, `#/chain-lab`, `#/pool`).
- **Miner name:** the name pill and the pencil in the chain title open the
  name dialog. Keep the owner in the accessible name and explain both the edit
  and the mining pause. The generic chain heading explains the chain instead
  (`Panorama.jsx`, `src/lib/hints/workbench.js`, `scripts/design.acceptance.mjs`).
  In Step by step the Next block card also has a name strip (`Workbench.jsx`,
  `MinerName.jsx`). A visitor starts with a
  generated name from Bitcoin's history (`Not-Satoshi-4`); until they choose
  their own the strip invites them: label "Enter your name", larger, accented, the
  field glows. Once a name is chosen the strip steps back to a quiet line
  ("Your name") (Mirko, 2026-11-03). An emptied field returns to the generated
  name. It locks
  during a race. One line says what happens to the next block and what
  became of the last one, with the rank. While the leaderboard has not answered it says
  that a start now counts only locally. A block found without its signature stays local for
  good: the line names it and says separately from when on finds count. The status keeps its rows,
  and the cards appear only together with this line, so nothing moves under a finger
  (`nameLine.js`, `stepsLoading.test.jsx`). Every field for the public name states the same rule with
  its characters and an umlaut example (`nameRule` in `src/lib/poolApi.js`). An invalid name is never
  shown as an owner or a finder: the pill then reads "Check name" and a find "Local only"
  (`FindNotice.test.jsx`). The Leaderboard tab shows the same
  name.
- **Every block counts** (Mirko, 2026-11-01): every block this browser mines
  carries the name in the coinbase and goes to the leaderboard,
  whichever simulated miner wins (ADR 0003). The selected block says "signed
  <name>" beside its miner. A proof counts while its Bitcoin block is one of
  the last 144 (about a day); the tab lists "Last 144 blocks" and "All time",
  ranked by the smallest hash. Every row has Verify.
- **Leaderboard page:** the stage shows the best block ever found: its seal, name, zeros
  and whole hash. The continuous search for one more zero follows directly below,
  then both lists side by side with ten rows each and **Show all**, then the finished
  rounds. The visitor's own row is highlighted, and their all-time rank stands on the
  stage even when the row is folded away. On phones, shortcuts scroll to and
  focus the available tables or rules. Keep the rules closed initially.
  Open them before focusing their summary.
  In a narrow list each entry has three lines. A value that does not fit beside its
  neighbour, as with enlarged text, starts a line of its own. A table wider than its card
  scrolls in its own region, which takes the focus, shows a scrollbar and has a name
  that differs from its section ("Results · All time").
  During an outage, **Check connection** replaces **Start mining**. It reloads
  the board. Only a separate start begins a new search after recovery
  (`PoolPanel.jsx`, `PoolPanel.test.jsx`, `scripts/pool.acceptance.mjs`).
- **Miner profile** (2026-11-03): a name on the board opens that miner's
  profile inside the Leaderboard tab at `#/pool/<name>`, a shareable link
  ("Copy link"); browser back and a "Leaderboard" link return to the lists.
  A "Your personal bests" button opens the current name from the board. The
  profile's stage shows the best seal and its whole hash, the cards below the totals and rounds.
  Summary totals and the best hash cover all retained rounds, even beyond the
  newest 200 displayed; each round shows its rank. "Share best find" opens the
  native share sheet or copies text and a profile link; cancellation stays quiet.
  No separate share image service is needed. Finished rounds show up to 20 recent
  rounds outside the window, their best visible retained name, hash and count.
  Both views explain that weak entries and their counts may be evicted.
  It shows both ranks, rounds, blocks sent, the whole best hash with its
  leading zeros, and one row per round (Bitcoin block linked to
  mempool.space, zeros, difficulty, blocks, time) with Verify. A name without
  blocks says "No blocks for this name yet."; the visitor's own name gets a
  quiet "you". A running search stays in view and keeps running while a profile is open.
  On your own profile a new name stays a draft until **Start mining** gets an
  accepted response. Escape and Cancel restore the current name. The profile
  link keeps its original name. Keep a failed request distinct from a name
  with no blocks and offer **Reload profile** on the failed profile and
  **Reload finished rounds** in the failed list of rounds. When the round
  table stacks, label Zeros, Rarity and Blocks beside their values
  (`MinerProfile.jsx`, `MinerProfile.css`, `PoolPanel.jsx`, checked by
  `MinerProfile.test.jsx`, `PoolPanel.test.jsx` and `scripts/leaderboard-growth.acceptance.mjs`).
- **Leaderboard ticker** (Mirko): a slim band directly under the top bar
  runs the all-time leaderboard of all visitors from right to left (rank,
  name, zeros, difficulty, best hash), then the special finds: best today,
  most blocks, latest find. It pauses on hover and focus. With reduced motion
  the strip stays still and shows only complete entries. At 760 px of ticker
  width or less, omit the difficulty and hash. Below 600 px keep only the
  leader. Shorten the name first so rank and zero count stay visible.
  See `LeaderboardTicker.css` and `scripts/viewport-details.acceptance.mjs`.
  Review long names at 320 and 390 px.
  An empty board invites the first block. The band disappears during an outage.
  When shown, the short hash keeps every leading zero so it agrees with
  the count beside it. While a find of this browser is announced, the rows fade
  out and the message stands alone in the middle, in free play and Step by step. Without the band it
  sits on the upper edge of the Next block card, elsewhere at the top of the view, and never over the
  tools. It takes no press, moves no focus and is read aloud once. Only a find the leaderboard accepted
  gets a rank; one it never received says "Local only" (`FindNotice.jsx`, `FindNotice.css`;
  `FindNotice.test.jsx`, `scripts/panorama.acceptance.mjs`, `scripts/mining-feedback.acceptance.mjs`).
  A separate button hides the moving rows across visits. Keep the band height,
  link and announcement of a personal find. Clicking the link opens the Leaderboard tab. The visitor's own row shows their
  name in the accent with a quiet "you" except in the compact static strip.
  Below 1024 px the band stays at the top while the page scrolls
  (see [Screen sizes](#screen-sizes)).
- **Record celebration** (Mirko, 2026-11-03): when a block of this browser
  is accepted and the all-time board afterwards shows a record for the
  visitor's name, a card drops in at the top with a confetti burst and a
  short fanfare (with Sound on): "You are on the leaderboard!" (first time
  on the board), "New rank: #N" (a better rank), "Rank #1 of all time!" or
  "New best: N zeros" (more leading zeros at the same rank). The first card says which miner
  found the visitor's block ("Laszlo mined your block: rank #21 …"), and so does the line beside
  the ticker: visitors took the simulated miner for a rival (Mirko, 2026-12-29). A block found
  before the page was loaded has no known miner; the card then names the rank alone. It shows the
  rank or zeros in a gold badge and the visitor's name, offers
  "Leaderboard" (the visitor's profile) and ×, closes after 6 s, on Escape
  or with ×, holds while pointer or focus rest on it and never blocks the
  page. During the introduction it waits for the end. The ticker's own refreshes and other miners' blocks celebrate
  nothing. Under `prefers-reduced-motion` the card fades in without
  confetti. Below 1024 px it is one row that hangs under the sticky ticker, over
  the missions bar (Mirko, 2026-12-29): the block just found stays in view. The
  row keeps badge, title, one sentence and ×; the ticker above names the visitor
  and opens the leaderboard (`RecordCelebration.css`, checked by
  `scripts/miner-name.acceptance.mjs`).
- **Missions and the learning path are one track** (Mirko). The three guided
  experiments become missions; the learning path dialog goes away. A
  mission names the view it needs, switches to that tab and marks the
  element with the coach ring. See the [mission walkthrough](../docs/learning-path.md)
  and `src/lib/missions.js` for the order. Missions unlock in order; free play never needs
  a mission. Progress stays in the browser. Reloading retains completed missions, rewards
  and a pending transfer question. Incomplete instrument steps restart because lab state
  starts fresh and mission evidence must come from this visit; the simulator chain itself is restored.
  Opening or hiding missions within the page retains earlier missions’ active steps.
  An unfinished Merkle proof restarts when its experiment is left or guidance is hidden,
  because its local proof inputs are discarded. Lab missions
  use the labs' own temporary state and never change the simulator chain.
- **Experiment settings:** coin name, target block time and halving interval live in
  Settings. Offer 2 s, 10 s, 1 min and 10 min beside a custom field (1–600 seconds).
  Put guidance on the label and field and the Bitcoin comparison on 10 min, as
  hover/focus hints. The row below, **Leading zeros**, offers Auto and a fixed 6–10 leading zeros;
  hover or focus previews the attempts without moving a key, and "Preview 10" in front tells
  them from those of the active choice. A challenge suspends the pace
  control until Auto resumes the adjustment. Step by step shows the row only while a
  challenge is active. The halving interval accepts whole numbers from
  2 to 100 and affects future rewards only.
  Apply valid time and interval edits on Enter or blur. Apply nonblank
  coin names as typed. Until the visitor sets one, the coin follows the chosen
  miner name like the chain title (RogerThat has RogerThatscoin); a generated
  name keeps powfyicoin (`coinName.js`, `AppCoinName.test.jsx`). Keep invalid
  drafts visible. **Done** focuses the first enabled
  field with an error and keeps the dialog open. Escape in a field with a draft
  discards that draft (`SettingsDialog.jsx`, `SettingsDialog.test.jsx`,
  `scripts/panorama.acceptance.mjs`).
- **Usage sharing** is on by default and can be turned off (Mirko, 2026-11-03:
  opt-out, not opt-in). A first visit shows a notice inside the welcome while it is open. If still unanswered, it sits in the page flow on Panorama, on narrow screens and on phones held sideways, or at the bottom left on other desktop views: "This site counts usage", one sentence on what is and is not sent, a link to the
  [privacy policy](#privacy-pages), a filled "OK" and a plain "Opt out" beside it
  (Mirko, 2026-11-04: OK is the suggested answer, opting out stays one click and
  needs no extra menu). In More, opening usage sharing brings the checkbox into
  view directly below its summary, before the details and privacy link.
  On Panorama the notice is one slim row, at most 56 px from 1366 px on, so it does not
  push the main action out of view; the details are in the policy (`UsageConsent.css`,
  `scripts/viewports.acceptance.mjs`). Both answers are saved and the notice does not return. It is nonmodal. On desktop, if it covers an outside keyboard target, it switches to the opposite
  vertical edge, below the header; focus and page position stay put. Its height is
  bounded with internally scrolling copy on short viewports; both answers stay
  visible. Without a token or with a browser privacy signal (GPC, Do Not Track)
  nothing is shared and no notice appears. The overflow menu keeps the same switch
  for later changes. A pre-ticked consent would not be consent; the policy names
  legitimate interest and the right to object instead.
- **Classroom exercise:** Sealed pages links to `#/page-challenge`, a fixed three-page notebook. Learners select one or more pages or explicitly choose **No pages**. Predictions and optional reasons live only in component state. Learners see the model explanation after applying the edit. In Chain lab, **Two nodes** steps through opposite arrival orders, equal work and eventual agreement, with a prediction before each delivery. Both experiments run independently of the workbench.
- **Saved chain:** the simulator chain is kept in this browser and restored on
  reload. The overflow menu says so in a quiet line under the coin, "Chain saved
  in this browser" (or that only an earlier state fitted, or that
  this browser keeps nothing). Saving is silent. Every view confirms Restart chain with
  **Keep chain** focused. Escape keeps the save and returns focus to the trigger
  (`App.jsx`, `workbench/Panorama.jsx`; `scripts/workbench-proof.acceptance.mjs`).
  A longer chain moves to IndexedDB unseen (`lib/chainStore.js`); a save that does
  not fit never removes the one before it.
- **Wallet details** put balance and transaction history ahead of the demo
  keys. Show all twelve demo words with the warning and how they lead to the signing key.
  Only the key path and recovery check start collapsed (`ParticipantDetailsModal.test.jsx`,
  `scripts/acceptance.mjs`). Sums and history show every satoshi, and a zero has no sign. A history
  row is read with direction, other side, block, amount and reference. A payment shows the same value flow from any entry point when the
  inputs and outputs balance. In the mempool, scripts and raw bytes start collapsed;
  the block’s technical link opens both (`App.jsx`, `scripts/acceptance.mjs`). Block details keep the stored seal beside the
  full hash, even when the current content no longer matches it. See
  `ParticipantDetailsModal.jsx`, `TransactionDetailsModal.jsx` and
  `workbench/SelectedBlockCard.jsx`; checked by `TransactionDetailsModal.test.jsx` and
  `scripts/panorama.acceptance.mjs`.
- **Follow a payment.** Opening a pending transfer selects its full transaction ID.
  Keep the same dialog, focus, reading position and open sections through a block
  find. Distinguish the current proposal from inclusion in an accepted block.
  Keep the latest wait and its cause. A prediction refers to the displayed height.
  Show in block opens that exact row in the inspector or the Step by step card.
  Closing the dialog leaves a marker in Mempool until it is dismissed or replaced.
  Sending also marks the latest manual payment unless another is pinned. An edit
  that changes the ID ends the match. A restart or reload forgets the marker.
  Checked by `AppMining.test.jsx` and `scripts/payment-journey.acceptance.mjs`.
- **Fresh start in Step by step:** before the demo is set up, the chain band shows only
  Genesis and the candidate, and the single primary in the Next block card
  is "Start demo". Like every Play it mines one block (Mirko, 2026-11-03): #1,
  then its reward goes to the other wallets as transfers that wait in the
  mempool for #2.
- **Stop mining** is the Pause action of the running race; Auto-mine is the Repeat toggle joined to Play/Pause in the Next block card.
  **Auto-mine is a setting, not a start** (Mirko, 2026-11-02): it starts on in free play and off in lessons. It never
  starts or stops a search by itself. Play ("Mine block", or "Start demo" on a fresh chain)
  starts a run; with Auto-mine on, each found block starts the next one after a short
  pause, and Pause stays the primary between blocks. Turning it off lets the active
  block finish and schedules no further block; turning it on during a block lets the
  run continue. Pause stops the current search and the run, including between rounds,
  and keeps the setting for the next Play. Auto-transact separately
  fills the empty mempool with sample transactions between rounds.
  **Repeat toggle form** (Mirko, 2026-11-03, workshop round 1, variant 1): a slim add-on
  joined to the right of its action, an icon and the visible label "Auto" (the accessible
  name stays "Auto-mine" or "Auto-transact"). On also changes the shape of the icon: two arrows become one round arrow
  with a check mark, so it shows without color. On takes the look of the action it joins
  (Mirko, 2026-11-03): beside Mine block it uses the same filled accent as Mine block, and the joined
  pair glows; beside the tinted New transaction it is tinted. An inset seam separates the two.
- **Auto-transact** follows the same initial setting. Its Repeat toggle is joined to the right of "New
  transaction" in the Mempool header, in the same form as Auto-mine beside Mine block, and
  explains its behavior on hover. It fills only an empty mempool with eight sample
  transfers, waits while a candidate is being mined, and keeps existing transfers
  when switched off.
  A fresh unfunded chain waits for a mining reward. Restart chain restores the initial repeats.
- **Live zero bars** show the highest observed zero count from the last second,
  including peaks between rendered frames. New highs rise promptly; older highs
  settle to the highest younger result with a 360 ms ease-out. The neutral Peak
  count follows that same window, not the instantaneous hash. A partial match is
  not progress toward the next attempt. The current hash fills the lane, keeping
  the checked digits and final four visible when its middle is clipped. Reduced
  motion removes interpolation only (`NextBlockCard.jsx`, `NextBlockCard.css`;
  `NextBlockCard.test.jsx`, `scripts/panorama.acceptance.mjs`).
- **Difficulty** starts at 4; the selectable range remains 1–10.
- **Sound** starts on. A completed block plays Polarnacht: a low impact, a swelling
  D minor ninth and a soft high note as the lid closes. The record fanfare stays
  separate. The first click or keyboard action unlocks browser audio; enabling Sound
  also unlocks it. A mute change during mining applies to its result. `src/lib/sound.js`
  reuses the stereo buffer from `src/lib/polarnacht.js`, which loads with that first action. Check the cue in
  `src/__tests__/sound.test.js` and playback in `scripts/mining-controls.acceptance.mjs`.

### Mining feedback

- Each newly accepted live block settles into the chain once (460 ms, a short
  10 px drop and slight overshoot), in the wide band, compact row and phone list.
  The model is assembled from three transparent Blender renders and a light pass. During the search,
  the candidate has an open lid and no seal. Play is visible from the first frame,
  even between automatic rounds. The wave runs from the broad left edge to the tip,
  never back: activity, not a percentage. The front strip crosses in sync with
  the first and last dot peaks on the same 1.533 s cycle (`PlayMatrix.css`,
  `BlockAssembly.css`, `AppMining.test.jsx`, `scripts/panorama.acceptance.mjs`). The front
  display puts Attempts / Versuche above the localized count. On acceptance
  the body and lid settle; the seal from the stored hash covers the dots on contact.
  The orange ring, sparks and link briefly light up in sequence.
  In the wide and compact band, “Found!” dissolves into pixels after 1.55 s.
  The winner's name moves into the byline. Small trails lead from the lit segments
  to the visible leading zeros as the rest of the hash appears. Only a fresh find
  starts this transition; a fast next block can arrive while it finishes. Reduced
  motion switches directly to the details. See `BlockAssembly.jsx`, `PixelTrail.jsx`
  and `BlockAssembly.css`; check `BlockLights.test.jsx` and `scripts/panorama.acceptance.mjs`.
  Review the name and zero paths at both sizes visually.
- **The miner on the display** keeps the coin lift for ordinary finds ending in
  hex 6–f. Endings 0–5 select a wink, toss with handle, helmet tip, curtsy, spin
  or short wave. Only special finds add a prop: a heart for #1, dust forming ½
  on a halving, or a zero for more leading zeros than the block required. Extra
  zeros always widen the eyes, even with the heart or ½; never throw two props.
  The 63 frames in each row of `miner-gestures.png` run once at 25 ms per step
  in the original slot, ending at the pixel handoff. Reduced motion holds still.
  See `ChainBand.jsx`, `BlockAssembly.jsx` and `BlockAssembly.css`. Check selection
  in `BlockLights.test.jsx` and `ChainBand.test.jsx`, the first find in
  `scripts/panorama.acceptance.mjs`, and all poses at both sizes by eye.
- **Housing.**
  Polar fills the tile at a 15° angle, with miner and hash on the dark
  front panel. The fixed display and seal colors use the same tokens in both
  themes. The dark theme shows warm white chalk. The light theme swaps only the
  base and lid for matte slate. All six 1280 × 1280 WebP passes use the same
  camera. The glass reflection follows the body; labels sit directly on the glass.
  The seal fits inside the metal bezel at the same relative width in the chain and
  inspector (`src/components/workbench/BlockAssembly.css`, `ChainBand.css`).
  The body, display, seal, strip, light pass and motion stay identical across themes.
  Check theme switching and seal proportions with `scripts/panorama.acceptance.mjs`;
  review the reflections, bezel and moving layers visually. The orange pulse on a record badge follows the leaderboard result. The top-right
  notice (240 ms entrance) shows the same print even when the row is off screen.
  Editing a block lifts its stored seal on a hash mismatch. The current hash and
  struck original remain visible below. Check the motion and home navigation
  with scripts/mining-feedback.acceptance.mjs and inspect both sizes visually.
  Each result has its own notice identity, including consecutive wins by one miner.
- Automatic difficulty changes show the added or removed zero in their footer
  note. Halvings split a small coin. Four small sparks and the glyph move once
  (at most 480 ms); the explanation stays still. Both changes can appear together.
- The arrival is triggered by an accepted live result, never by restoring old blocks,
  changing a setting or repairing history. Reset and leaving the workbench clear
  the transient block feedback. Replay in Wallets repeats the last live animation
  without mining, submitting a result or changing any balance.
- Bitcoin orange links the winning lane to the credited wallet. Each spark has
  its own flight and a tapered trail. A new win leaves earlier flights intact.
  Payments start at the sender initial in its wallet color. A dashed outline
  marks incoming payments until confirmation. A count distinguishes multiple
  receipts. On confirmation, green and red show the signed net balance changes.
  Offscreen endpoints use temporary labels. Inspecting a confirmed transaction
  can replay its path without adding a pending payment.
- Reduced motion keeps the messages, glyphs and final values with no movement.

### Chain band

- Reads **left to right as a timeline**: #0 Genesis on the left, the newest
  block on the right, then the **open candidate** "#N · k tx waiting". No dot or
  permanent highlight on the newest block. The working display shows mining
  without a badge. Keep slow motion, pause and repair states visible.
- **Open candidate.** In both row sizes, gold traces on a dark circuit board
  sit beneath the lid, separate from the difficulty strip. Only a ready block
  floats: the lid rises 7 px (scaled down in the compact row) and returns in
  3.8 s. The warm reflection peaks at 22% opacity at the top. Pressing seats
  the lid; mining replaces the idle motion. Reduced motion keeps the board
  without the lift or pulse (`BlockAssembly.css`, `PlayMatrix.css`,
  `scripts/panorama.acceptance.mjs`; review both sizes and reduced motion visually).
- **Press the open block to start.** Rotate the entire dot grid 15° in the lid
  plane before projecting it. Hover and keyboard focus light the inset orange.
  Reduced motion keeps the triangle still and goes straight to the seal on a find
  (`PlayMatrix.jsx`, `PlayMatrix.css`, `forge.css`). Review both sizes and themes.
  A click, tap or keyboard activation runs the card’s action:
  Start demo on a fresh step-by-step chain, otherwise Mine block. Auto-mine keeps its
  setting. During mining, between Auto rounds and during repairs the candidate
  is read-only. Reduced motion keeps the color change without moving the lid.
  Sealed blocks still open for inspection. See `ChainBand.jsx`, `ChainTimeline.jsx`,
  `BlockAssembly.css` and `Workbench.jsx`; check with `AppMining.test.jsx` and
  `scripts/panorama.acceptance.mjs`, and review the press in both themes.
- The **block number stands above its tile** ("#3"), centered on the same axis
  as the age in the compact presentation. Allow space beside it for rule changes
  and forecasts in detailed views (`ChainBand.css`, `scripts/panorama.acceptance.mjs`). Show the miner, tx count
  on wide tiles and a hash with highlighted leading zeros. The bottom line is
  **age** from the header time: “18 s”, “5 min”, “2 h”, “1 d”. One shared clock
  updates seconds through 59, then whole minutes, hours or days (`blockView.js`,
  `blockParts.jsx`; `blockView.test.js`, `ChainBand.test.jsx`).
- **Free play starts compact.** Details beside Network expands the key figures,
  exact next payout including fees, previous hashes, gaps between blocks and
  tile pace bars. Both controls share the same pill dimensions. During mining,
  Details also shows the live round explanation, attempts, elapsed time, target
  bar and All streams (one row without the bar on a narrow card, where the target
  shows whole or not at all). Keep the lanes visible either way, with status above the
  hash on narrow phones (`NextBlockCard.jsx`, `Panorama.css`). Starting or ending a
  search moves nothing: the line with All streams stays and is switched off without a
  search, and between Auto rounds the lanes keep the last result (`flows` in
  `scripts/invariants.moves.mjs`). Keep the candidate's forecasts in the figures, not on the
  housing. The wide hash grows from 10 + 4 digits to 18 + 19 on two lines;
  compact tiles keep 10 + 4. In German the compact first
  candidate shortens "reward only" to one word; its accessible name and the wide tile keep the
  whole term. Hover or focus on a wide tile still shows the full **Hash** with **Copy**, and a
  **Copy** beyond the edge scrolls into view when the keyboard reaches it. That popover and the open list row also show
  nonce, volume (payments plus coinbase, no change) and the block’s total fees.
  The coinbase already includes those fees. Keep warnings and the genesis anchor,
  not a second confirmation of a valid link (`ChainBand.jsx`, `ChainTimeline.jsx`,
  `blockParts.jsx`, `blockView.js`; check their component and model tests).
  The list shares the disclosure, independently of
  inspecting one block and checking the chain. Escape on the button closes it;
  a reset collapses it. Step by step keeps its inline figures. See `Workbench.jsx`,
  `ChainBand.jsx`, `ChainTimeline.jsx` and their styles, `Panorama.css`; check
  `scripts/panorama.acceptance.mjs`, `ChainBand.test.jsx` and review both themes.
- **Blocks beyond the edge fade out** over 72 px where the browser supports scroll
  timelines; an edge with nothing behind it stays clear (`Panorama.css`, reviewed visually).
- **No hint text in the header** (Mirko, 2026-11-03): no "grows to the right",
  no "click a block …"; the band explains itself.
- **At rest, links are a 1 px hairline with a 6 px neutral dot.** Solid line
  and filled dot for a stored reference; dashes and a hollow dot for pending.
  No predecessor arrow or extra glow. Hover or focus explains the link. The pointer
  can move from the dot into the explanation, straight or slanting, and the blocks beside
  it stay reachable. In the compact row a link is read with its state but is no tab stop;
  the comparison buttons of the open checks are (`scripts/viewport-details.acceptance.mjs`). Raise
  contrast against the band, not stroke width. Keep broken, dependent and
  actively checked links separate (`ChainBand.css`, `ChainChecks.css`; review
  all five states in both themes).
- **Key figures teach the rules, not only the state** (Mirko, 2026-11-03,
  workshop variants B + D with the forecast of A). In Step by step they stay
  in the band header. Every figure says what happens next, so a learner can predict the
  next change and watch it come true. No key-figure tile, no chart in the band.
  - **Pace:** show target time, average active search time plus the automatic pause
    over up to ten finds, expected attempts and the next check. A fixed challenge
    replaces the time goal and next check with its zero count.
  - **Difficulty check:** every tenth block, use attempts per active second across
    miners and the requested time less the repeat pause to set compact header bits.
    Limit changes to 16× either way. Leading zeros are a necessary condition, not
    the entire target (`lib/miningTarget.js`, `KeyFigures.jsx`, `chainRules.test.js`).
    Every adjustment leaves a note and a mark, also when the count of zeros stays: it
    names the average attempts per block before and after (Mirko, 2026-12-22). The note gives the block time the
    check compared with the target, at the measured speed (`expectedSeconds`), not the average of the last ten
    blocks (Mirko, 2027-01-01): luck alone can make those quick although mining gets easier.
  - **Reward:** exact to the satoshi without trailing zeros, with the next halving as a
    countdown: "reward 1.5625 → 0.78125 in 3 blocks".
  - **On the detailed chain:** each measured tile ends in a thin pace bar (its time against the target,
    tick at the target, amber outside the band). Where a rule changed, the block
    number carries a mark ("↑ difficulty 6" in the action color, "½ reward 0.0488" amber) and the link
    into it becomes a dashed divider; hover names the cause ("the check after #20
    measured 6.1 s per block" or "set by hand"). In Step by step the candidate names what comes:
    "check in 5" and "½ in 3" (hover: the forecast), or the difficulty already
    changed for it.
  - **The moment explains itself:** after a check changed the difficulty or a block
    halved the reward, a calm note at the lower edge of the window gives cause and effect
    ("Difficulty rose from 5 to 6 after #20. Blocks #11–#20 took 6.1 s on average,
    faster than 7 s …"). It stays for 30 seconds or until "Got it"; hovering or keyboard
    focus pauses its remaining time, including while more blocks arrive. A difficulty
    the learner set by hand gets no note. New experiments halve every 21 blocks;
    saved experiments retain their chosen interval. The notes have their place below the
    cards and stay at the lower edge of the window until the page is scrolled there, because an
    explanation nobody sees explains nothing (Mirko, 2026-12-29). They cover the page behind them,
    so they stand on the ground of the page and take one line where it fits, and whatever the Tab key
    reaches stops above them. No place covers Mine block or Pause, however many notes there are. In Step
    by step the race reaches down to the lower edge, so the notes stand under Mempool and Wallets and
    leave its column free. Where the race stands across the page there, below 1260 px or beside an open
    miner drawer, and on an upright phone in either view, no edge is free: only the newest note
    shows, in a place of its own at the top, below 1024 px under the ticker. The page scrolls by its height when it comes
    and goes, so nothing below it moves under a finger. After a reload an old note waits below the
    cards there, or it would push Mine block out of the first window
    (`ChangeNotes.jsx`, `ChangeNotes.css`, checked in both browsers by
    `scripts/notes-place.acceptance.mjs`). The short found-block notice appears at the top right,
    separate from the centered leaderboard celebration.
  - **Kept in view in Step by step:** from 1024 px on, once the chain scrolls out of view, a slim
    bar at the top of the main column repeats the key figures ("Chain #25" and the
    line); it slides in and out, and appears without motion under reduced motion.
    Below 1024 px only the leaderboard ticker stays at the top (Mirko, 2026-11-03):
    the compact band and its short key figures scroll away with the page and no
    key-figure bar follows. The compact tiles keep the pace bar and the
    dashed divider; their marks and the candidate's forecast stay on wide screens.
  - **Hover explains:** every figure and mark carries its hint (`chain.block-time`,
    `chain.check`, `chain.reward`, `chain.change`) with the rule and the forecast
    in numbers.
- **Chain health is one pill** beside the title, "Chain valid" or "Chain
  invalid": the only standing chain status in the product (Mirko,
  2026-11-03). Open it to count contents, stored targets, links and transaction
  rules independently per mined block. #1 links to Genesis. The candidate has
  no proof. The checks sit under their tiles or inside each mobile list row;
  the pill stays above the list. An edit opens the failed check automatically.
  - Only while open, visible links on the valid prefix carry a green double
    pulse reflected on the seal and case. A static trace conveys the same
    state with reduced motion. Stop at the first error; an unchanged pointer
    on an invalid history is not a broken link. Orange stays with proof of work.
  - Select a link or check to inspect one of the four tests. Compare all 64
    digits in aligned groups with a shared pointer, touch or keyboard cursor.
    Keep the selection across list, row and inspector, independent of Details.
    Manual scrolling wins. Explain a dependent block locally and link to its
    cause. A signature error can coexist with a hash mismatch; re-mining cannot
    fix the signature. Confirmations count only the uninterrupted valid prefix.
- **The Block card follows the newest block.** A click on a tile holds that
  block, also while new blocks are mined; a second click lets go. A held tile has a strong frame.
  Tampering and re-mining show their block while the chain is invalid, without
  holding it: once the chain is valid again the card follows the newest block,
  or the block the learner holds.
- **The row scrolls sideways with the touchpad** (Mirko, 2026-11-03): all
  blocks sit in one row of fixed-width tiles; a horizontal swipe moves through
  them. No paging buttons, no visible scrollbar, no swipe-back navigation at
  the edges. While the row is at its newest end it follows new blocks;
  scrolled back it stays on its blocks. Letting go of a held block returns to
  the newest; a held or repaired block outside the view scrolls in.
- **Only the blocks around the view are in the page**, in the row, its checks and the
  list, plus the newest 24, the held or opened block and the one with keyboard focus. Spacers
  keep every block at its place. Never draw one element per block of the chain: with 1000
  full tiles each frame took 70 ms (`useBlockWindow.js`; `useBlockWindow.test.jsx`,
  `scripts/long-chain.acceptance.mjs` in Chrome and WebKit).

### Card grid

- **One grid.** On wide screens, align Next block, Mempool and Wallets
  in one row. Free play opens the selected block in an inspector. Step by
  step places it below the cards across the full grid width (`Workbench.jsx`,
  `Panorama.css`, `scripts/panorama.acceptance.mjs`). See [Screen sizes](#screen-sizes)
  for the layout on smaller screens.
- **Block:** one card for the block shown in the chain: the whole hash with
  Copy, the whole previous hash, nonce, miner with time, tries and reward, the
  whole Merkle root; "Try a sample chain", "Tamper with this block". The same card
  leads with volume including coinbase, total fees and local mining time, using
  the chain tile's figures. All transactions precede the 80-byte header in one
  scroll. Hover, focus or tap the heading to highlight the sum and the connected
  byte counts; each row explains its own field (`workbench/SelectedBlockCard.jsx`,
  `workbench/BlockHeader.jsx`, `HeaderBytes.jsx`; `SelectedBlockCard.test.jsx`,
  `scripts/languages.acceptance.mjs`, `merkle.test.js`). All hashes keep their 64
  characters. The line can break in the middle and wrap further on narrow screens.
  Their length is part of the lesson. After an edit, the card compares **Hash now** with
  **As mined**. It reports whether the new hash meets the mining target and
  whether it differs from the stored hash.
  Under them the card lists the block's **transactions**,
  one line each. A click opens one in place: inputs, outputs and the whole TXID;
  scripts, signature and raw bytes stay one click further in the dialog.
- **Next block:** the one primary action "Mine block" with Play, an adjacent Repeat toggle for Auto-mine,
  the Target pill (stepper in Step by step), and the last round as one lane per miner (Hal, Dorian, Laszlo by default)
  with "Back Hal / Back Dorian / Back Laszlo". While mining it becomes the **live race** in
  place. The header names no predecessor and the stepper no `bits` (Mirko, 2026-11-03).
  In Step by step the state (payments and reward, "Paused", "Mining block #13…") stands in one row of its own
  under the title at every width, without a leading dot, so that "+ Miner" and the stepper keep their place when it changes (`Panorama.css`).
  The lanes of the last round have the same rows as those of a running one, so a search does not
  change the height of the card.
- **Key M** (Mirko, 2026-11-03) presses the button that announces it (`aria-keyshortcuts="M"`):
  "Mine block" between races, "Re-mine block #K" during a repair. Nothing else: not "Start demo",
  not during a race or a repeating run, not while typing, with Cmd/Ctrl/Alt, on key repeat or
  under an open dialog, in the menu or in [Explain mode](#hints)
  (`NextBlockCard.jsx`, `scripts/panorama.acceptance.mjs`).
  Settings lets the learner disable this single-letter shortcut, including its
  announcement, for speech input or assistive technology. The choice stays in this
  browser; the mining button remains available.
- **Miner details** (2026-12-24): one click on the miner in a lane opens its full drawer
  on the left. Selecting another miner switches the drawer. The chosen lane stays tinted.
  From 1280 px the desk makes room for it. When the main column has at most 1140 px
  left, Mempool and Wallets sit below the race to keep names readable.
  Below 1280 px use the shared modal so focus
  stays in the panel. Keep the round close button at the top right with an orange rim,
  and return focus to the opener on close. Between races the name beside the pencil is
  editable. Enter or leaving the field saves the session name without closing the drawer.
  Moving between the drawer and modal keeps the draft, text selection and
  frozen attempts for the selected miner. Resizing never confirms an edit.
  Blocks and transactions store scripts, so every view follows the name and the color stays.
  Reset restores the defaults. The share slider sets 5 to 90 % of racing hashpower and
  distributes the rest in proportion, effective from the next turn. The drawer shows
  the shares of all miners, attempts per second,
  chance, time alone and attempts this round; the **live attempts** (nonce, hash with the zeros
  that meet the target in `--proof-color` and the first character that does not in red, zero count; newest first;
  the honest note that the list shows the newest of each update), **Freeze** to read them and
  **Slow motion** (one attempt every quarter second for the whole race, drawn by weight, each
  explained step by step, with what a block takes at that pace). Slow motion is one look at one
  race (Mirko, 2026-11-03): it ends when the block is found or the race is paused, when the drawer
  closes or shows another miner, and when the learner leaves the workbench, so Auto-mine's next
  block runs at full speed. While it is on, the Next block header says "Slow motion · 4 tries/s"
  with "Normal speed" instead of "Mining block #N…", and the candidate tile says "slow motion";
  its time counts for the block and not for the difficulty check;
  the **best hash** of the round (the smallest); a **histogram** of the
  round's attempts by leading zeros against what chance predicts (each zero 16 times rarer);
  **luck** (blocks won against the summed share, only after five races this session); and
  **what it hashes**: the header fields with the nonce ticking. Above 50 % a hint says the miner
  could rewrite the chain and opens Competing branches in the Chain lab. During a race **All
  streams** under the lanes shows every miner's attempts side by side, each with its slider. The
  wallet details show the share and link to the drawer instead of a second slider.
  See `NextBlockCard.jsx`, `MinerDetails.jsx` and `MinerDetails.css`. Check with their
  component tests, `scripts/acceptance.mjs` and `scripts/quality.acceptance.mjs`.
- **Panorama headers:** In the three-column layout, Next block, Mempool and Wallets share a
  title line. Target and the three action buttons share top and bottom edges (`Panorama.css`,
  checked by `scripts/panorama.acceptance.mjs` at 1440 px). Narrow headers may wrap.
  Header, rows and forms of a card share one left and one right edge.
- **A round moves nothing:** Lanes, tracks, wallets and payments keep their place and
  size when a search starts or ends. The round text and the state of a payment sit under
  the lanes. In free play from 741 px on, wallets and payments are one `--row` tall in every
  state: 58 px, or 50 px in a window under 800 px. A lane is one such row, or stacks the hash under the miner where the card is
  narrow or the target has six zeros and more; two lines stay free for the round text. The last lane column has one width per
  language, so all tracks have one length. The Mempool header keeps its rows while its
  status changes: one, or always two in a card up to 450 px; in between, Auto-transact
  shows only its icon (`NextBlockCard.jsx`, `NextBlockCard.css`, `Panorama.css`;
  `scripts/panorama.acceptance.mjs`).
- **Nothing said twice in a lane:** In free play the boxes and the track show the zeros,
  the small line only the nonce and "backed". Before the first attempt the boxes wait
  empty with a dashed edge (`NextBlockCard.jsx`, `NextBlockCard.test.jsx`).
- **Target inspector** opens under its button and stays within the card where it fits
  (`TargetInspector.jsx`, `scripts/panorama.acceptance.mjs`).
- **Create miner** ("+ Miner") stays in the Next block header as a quiet tinted pill like "+ Wallet"
  (`NextBlockCard.jsx` and `.css`, checked by `NextBlockCard.test.jsx`). It opens a name form under the lanes. The new miner is also a wallet, shares
  the wallets' name rules, starts at 0 and races from the next block with an equal share of the hashpower; it
  shows a lane and a wallet row at once. The button is disabled during a race, between auto-mined blocks,
  during repair or when the race is full. At most six miners race.
- **Wallets:** a narrow column with name and balance. The default chain starts
  with six wallets, including the three miners (`src/lib/blockchain.js`). More
  wallets scroll inside the card and
  "+ Wallet" (Create wallet) stays in its header as a quiet tinted pill matching "+ Transaction"
  (`WalletsCard.jsx`, `WalletsCard.css`, `cardKit.css`; `scripts/panorama.acceptance.mjs`). Role, blocks won and hash rate appear
  where the card is wider; blocks won and the share of a miner are in the wallet details.
- **Mempool:** pending transactions with their coins, change, fee, size and fee rate, in the order the next block's miner takes them, and the coinbase
  line "added when #N is mined" with reward plus the fees of what fits. In free play, chain Details
  reveals block space and the pending/waiting breakdown; Step by step keeps them visible
  (`Workbench.jsx`, `MempoolCard.jsx`, `scripts/panorama.acceptance.mjs`). Under the header a quiet
  **block space** line shows the next block's room for payments as a meter ("Block space #7 ·
  1,262 B of 1,300 B · 3 wait"); the header says "5 of 8 fit into #7" instead of "goes into #7"
  when not all fit. The candidate and Next block count only selected payments. While mining,
  the pill says "5 in #7" and the block-space line retains "8 pending · 3 waiting" at every card width; only selected rows
  say "being mined into #7". During re-mining, Next block counts the historical block's
  payments and the mempool remains pending. In free play with the cards one below the other (`STACKED` in `hooks/media.js`)
  the card keeps its height from block to block, so the wallets below stay put: places for five payments, one line, and the coinbase.
  The line says "3 more waiting" and opens the whole queue ("Show fewer" closes it); when some of them fit into the next block
  it says "3 more"; with nothing behind it "Tap a payment to follow it." stands there instead of the hint under the header.
  The followed payment and the one just sent always show. A receipt leaves the place of the coinbase free or gives it to a sixth
  payment, and with Details open the block space line stays, also for an empty mempool. The card grows only when the visitor
  opens the queue or the form, or follows a payment
  (`MempoolCard.test.jsx`, `scripts/steady-desk.acceptance.mjs`). In Step by step a row starts with the way and the amount;
  below them the reference wraps on lines of its own, then the coins and fee, then the state: "goes into #7" with an
  open dot, "being mined into #7" with a filled one. Both take the same line, so a search moves no payment. The
  state describes the row's button and is not announced. Free play keeps one line per payment
  (`scripts/viewport-details.acceptance.mjs`). A transfer without room steps back (secondary text) and names why with an amber
  dot: "waits · block full" or "waits for another payment"; one orphaned by an edit says so in red. While
  mining, only the rows that fit read "being mined into #N", and every row keeps its height
  (`MempoolCard.css`). A payment can also be sent during a search (Mirko, 2027-01-01). The block keeps the payments
  its search began with; the new one reads "waits until #N is found" and has its chance in the next block, or at once
  after Pause. Its hint names the difference to Bitcoin, where miners also renew their choice while they search
  (`scripts/payment-journey.acceptance.mjs`). Before the first reward,
  explain the empty wallets above the form and disable submission. Go to mining,
  a row of its own at least 44 px high, focuses the action without starting it or clearing the draft.
  Keep both wallet selections tied to their keys across name changes. Validate
  the amount and reference before pricing a payment. Show the first error at
  the field and focus it on submit. A miner name begun before a run stays in its field, switched
  off, and is offered again afterwards; Cancel, a created miner, a new chain and a full race drop it. Both
  name forms keep their label in view and suggest a name only while it is free
  (`CreateNameForm.jsx`). Closing a wallet or miner name form returns
  focus to its opener or the next available mining action. Check with
  `MempoolCard.test.jsx`, `NextBlockCard.test.jsx` and `WalletsCard.test.jsx`.
  The form offers a **Fee rate** (1 sat/B
  low, 5 normal as default, 20 high) and its preview names the size and rate. A row opens its
  transaction details; **"+ Transaction" (New transaction) sits in the card header** as a tinted button
  with the same glow as Mine block, with the Auto-transact Repeat toggle joined to its right.
- **Activity** shows recent confirmed transactions and block times in Step by
  step on tall screens (`Workbench.jsx`, `Panorama.css`, [Screen sizes](#screen-sizes)).

### Stage frame

Every view outside Panorama has the same frame (`Stage.jsx`, `Stage.css`): the starting point,
each Basics scene, the page challenge, every lab experiment, the leaderboard and miner
profiles. From top to bottom, leaving out what a view does not need:

1. **Tabs** in one pill row (`.stage-seg`) for lab experiments or course scenes. At a stage width
   of 960 px or less, Chain lab shows the current title and a native selector for all experiments
   (`ChainLab.jsx`, `ChainLab.css`, `scripts/learning-links.acceptance.mjs`). On phones the course scenes fit as numbers.
2. **Stage:** the question as the title, one verdict pill, reset and share as round
   icon buttons, one lead sentence, then the picture. The picture is the largest
   thing on the page and shows the mechanism itself, before anything has run too.
3. **Status line** at the foot of the stage: what just happened and why. It is
   announced to screen readers. The pill names the state, the line explains it; neither
   repeats the other.
4. **Cards** with the controls, at most three beside each other. The filled action
   sits at the foot of its card. Every button of a step is 48 px high, so none grows when
   the filled action passes on to it (`Stage.css`, `control-grows` in
   `scripts/invariants.acceptance.mjs`). A wide table or path gets a card of its own below.
   Where the picture is long and the controls are few, as in Double spend, settings and
   start stand in one row at the foot of the stage (`DoubleSpendExperiment.css`).
5. **How this model works** as a closed disclosure for limits and assumptions.
   Throughout the stage the entire summary row is a target at least 42 px high.
   Review the top and bottom edges by touch and toggle with Enter (`Stage.css`).

In free play, offer a shortcut when the prediction or signing controls start
below the first screen, or the initial draw, fork or double-spend button
does not fully fit. Scroll to the task and focus its control without making
a choice or starting the action. Review on a short and a tall screen
(`StageJump.jsx`, `NodeViews.jsx`, `SignatureExperiment.jsx`, `WhyGuessScene.jsx`,
`ForkExperiment.jsx`, `DoubleSpendExperiment.jsx`).

Choices between few options are a pill row, not a select. The view scrolls as one
page; only a long picture scrolls inside its own box. Unit tests check states and
names, `learning-views.acceptance.mjs` the page width from 390 to 2560 px, and the
lab scripts from 320 px. Judge the picture's weight and the wording by eye.

### Learning views

Starting point, Basics, the page challenge, both labs, the leaderboard and
miner profiles share Panorama’s surfaces and action colors. Keep one clear
experiment or record in focus. Use the open housing for a candidate, the
stored fingerprint for a seal and leading zeros for a find. Never use a
sample result as decoration. A mismatch lifts the seal; a stale link breaks
the connector. Always name the state in text, including with reduced motion.

After building, run `node scripts/learning-views.acceptance.mjs` in `web/`.
Set `SCREENSHOTS` to a directory to compare the same routes, both themes,
the keyboard skip link and the open mission rail across screen sizes.
The pool and telemetry are blocked; the separate leaderboard growth check
uses fixtures for populated records.

### Mission rail

- **Starts collapsed for free play.** The 56 px desktop rail and the
  neutral bar on smaller screens both say **Missions**. Opening either one
  previews the list in place. Escape returns focus to the entry and keeps
  the lab draft, browser history and guidance preference intact.
  The action names the next view and starts guidance. With a nonempty Hash
  lab draft, mention the loss beside the progress counts and in the action's
  accessible description, even when the Block header tab is selected.
  Optional predictions wait until guidance opens. Keep a pending review
  reachable. In the course **Show me** still points at the current control.
  Upcoming missions retain the lock and say **later in the course**.
  Closing a task sheet keeps the current guidance setting. Collapse the
  guided rail or use **Hide missions** to return to free play. Free play
  hides coach marks, tasks and XP outside the preview. Basics marks its
  own next step. If saving mission progress fails, the rail and sheet both
  say **Only for this visit**, independently of chain storage.
- **Starting point is optional.** Choosing a
  guided start expands the rail and opens the first scene directly.
  A new start lands at the top of the selected view and focuses its main
  content unless a dialog is open. Back restores the previous position.
- **Free play suggests a goal once.** While the rail is collapsed and was
  never opened or hidden, block #1 is mined and the active mission happens
  on the workbench, the Next block card shows one quiet line below the race:
  "Want a goal? Next mission: Send your first coin." with a non-filled "Start
  mission". It expands the rail, so the step's coach ring appears, and the
  line is gone for good.
- When expanded, the rail lists the missions of the track in its chapters
  (Basics, Proof of work, The simulator, Going deeper) with progress; the
  active mission shows its optional forecast, steps and hint. Keep
  the current instruction and Show me in view when the step changes. Only
  the list scrolls inside the rail; chapter counts exclude skipped missions.
  The rail is as high as the window and stays while the page scrolls, however
  long the page is (`Workbench.css`, `verifyMissionInView`).
  Completed entries offer a recap and show the XP and any badge earned.
- **A result is not yet an explanation.** Replace the steps with a fresh case
  after the last observation. Compare with the learner’s forecast if present.
  Give feedback specific to the mistaken choice. Never require winning a lottery.
  Keep the instrument usable. On phones show the question inline or in the open
  sheet, not both. The next mission follows a correct answer, not a button count.
- **Completion is a set, not a line.** The active mission is the first one in
  track order that is neither done nor skipped. A skipped mission says
  "skipped" in words and stays open to anyone who wants it; it earns nothing
  until done. A learner who returns with progress is never sent back into
  Basics: scenes before a completed mission count as skipped.
- **Texts follow the tone of the starting point.** A mission text may have a
  plain and a technical form; plain says the picture first ("page", "seal",
  "roll"), technical names the term ("block", "hash", "nonce").
- With guidance enabled, the current step **marks the element it needs
  with a coach ring** and a small label ("Step 3 · back Hal").

Check guidance, storage feedback and focus in `App.jsx` and `MissionRail.jsx`
with `AppMissions.test.jsx` and `scripts/missions-visibility.acceptance.mjs`.

### Fee, inclusion and signature missions

A new or moved mission keeps every earlier completion ID and reward: the track may be reordered, a completed mission stays completed.
Fee coaching first points to a low-fee transfer waiting because the block is full,
then to spending that pending payment with a higher-fee child. Both must appear in
an accepted block; a template or a click is not confirmation. The hint explains
using a new receiving wallet so its only coin is the waiting payment.

The Merkle mission opens Prove a payment. Choosing a payment observes its real
valid proof. Editing exactly one well-formed sibling must then produce a different
root for the same payment; the first divergent level stays visible after completion.
Reset, changing the payment text or changing experiments clears unfinished proof
steps. There is no extra filled action in this live-verdict experiment.

The signature mission uses a signed transfer in the newest block, so no descendant
needs repair. Undo remains the primary repair action. A quiet Test proof of work
anyway offers one re-mine of that tip while its hash is broken. Afterward every
hash, target and link must pass while its signature remains invalid; ordinary
mining remains paused. This teaches the difference without weakening any ledger
or historical-repair rule. The new missions expose What you learned under their
completed rail entries; explanations and experiment outcomes remain available.

### Network, confirmation and key missions

Three Chain lab missions sit in Going deeper. **Predict what two nodes choose**
(after Follow the stronger chain) advances on revealed predictions, right or wrong:
first the tie, then the switch to 4A. **Wait for confirmations** first needs a
reversed payment at 0 confirmations, then 100 attempts at 6 confirmations with the
same attacker share. **Sign a payment** (before Try to steal a coin) walks sign and
check as Alice, a changed amount, then Bob's signature checked with Alice's key.
Switching Chain lab experiments restarts an unfinished one of these missions, like
the fork mission. A learner who finished the old track finds them open.

### Basics course

Six scenes answer, in this order, the questions a newcomer has before any
block makes sense (Mirko, 2026-11-16). Each scene is one screen with one
idea, one thing to do and one sentence to keep; the sentence appears as
"What you learned" once the scene is done, with the way on ("Next: Sealed
pages") as the filled action.

| Scene | Question | The picture |
|---|---|---|
| The copy problem | Why is digital money hard at all? | A sent photo is a copy; a coin must not be |
| Take a fingerprint | What is a hash? | A drawn fingerprint next to the 64 characters |
| One letter, everything changes | Can a change hide? | Two fingerprints and a counter of differing characters |
| Guess a fingerprint | Why does finding one take trying? | A 16-sided die: each new text is a fresh roll |
| Why would anyone guess? | What is the guessing for? | A draw that picks who writes the next page; the roll is the postage |
| Sealed pages | Why chain, and why work? | Seals that break forward; re-sealing with and without guessing |

- **A hash is first a picture.** To someone who has never seen one, every
  hex string looks the same, so the fingerprint is drawn from the hash and
  the characters stand beside it. The drawing never replaces the value.
- **A seal carries its stored fingerprint.** Take a fingerprint and the Block
  card use the same print as Sealed pages. Hash and Previous keep the full
  values. Sealed pages and the page challenge draw one notebook as three linked
  housings with live SVG prints (`SealChain.jsx`), the same picture as Change the past. A
  mismatched seal lifts. Dependent pages keep their seals until a new
  predecessor makes their own reference stale; then the link breaks. The caption
  under each housing says so in words.
- **A forged copy is never called valid.** Nobody repairs old pages in Bitcoin; only a
  forger would re-seal them. So the scene says **Re-seal**, the pill says "Fits only in
  your copy", and **Would Bitcoin accept this?** sets the learner's page beside everyone
  else's, directly under the stage: No, every computer checks for itself and stays with
  the valid chain that holds the most work. The card stays while the text is edited again,
  so the fields never jump. The takeaway repeats the point. Elsewhere the product says
  "re-mine" or "valid again", not "repair" (`SealedPagesScene.jsx`, `BasicsCourse.test.jsx`).
- **Replay explains one committed re-sealing.** Only replaced seals move, in order.
  Seeking, pausing and slowing down never advance a mission.
  Replay and details show the same step. Reduced motion starts at the result
  and allows manual steps. The work bars compare the same edits against the
  same starting texts at each target, excluding setup attempts. The comparison
  leaves the live guessing rule alone (SealChain.test.jsx, SelectedBlockCard.test.jsx
  and scripts/basics.acceptance.mjs). Review alignment and depth visually in both themes.
- **The course uses everyday words and hands them over once.** After the
  last scene a table maps them to the simulator's terms (page → block, seal
  → hash, lucky number → nonce, notebook → blockchain, the draw → mining,
  postage → proof of work). From there on the product speaks its usual
  language.
- **A lucky first roll is called lucky.** One text in sixteen starts with 0.
  The guessing scene counts only a find that took at least one roll and says
  so when the first text already matches.
- **Honest about the model, here too.** The copy scene is a picture of the
  idea, not a ledger; the last screen names the pillar this site does not
  simulate: the network.
- All six scenes stay one press away at every width. Where the titles do not fit, only the open
  scene keeps its title; on a phone the row shows numbers. With wider text spacing the steps wrap
  onto a second row, in the same order. The accessible name always holds
  number, title and status. Selecting a scene focuses its heading
  (`BasicsCourse.jsx`, `Basics.css`, checked in `scripts/basics.acceptance.mjs`).
- **Every scene opens with a picture.** The example text is already filled in, so the
  stage shows a fingerprint before the first press (`BasicsCourse.test.jsx`).
  In the fingerprint and guessing scenes put the single editable example and
  action before the result, in both reading and keyboard order.
- An explicit navigation action selects the scene. The result remains on screen
  when a mission completes. **Show me** opens the active scene and focuses its
  control after the scene loads. Step labels occupy space alongside the ring.
  **Continue** after the last scene opens the next mission at its title, not at its button
  (Mirko, 2026-12-29; `AppStart.test.jsx`).
  In guided mode the way on passes over skipped scenes. Use the same
  destination for the recap and its action. Free play asks for the seal of
  a visible block in Panorama. The course points to the active mission,
  describing the two searches only when Hash lab is next. The recap may
  warm the next guided Hash lab when data saving is off.
- **One bar says how it goes on** (Mirko, 2026-12-22). It sits at the foot of every
  scene. During the task it stays in the page flow and covers no control. Once the way on is open
  it sticks to the lower edge. With large text it takes at most 60% of the window and starts at its top
  (`Basics.css`, `scripts/basics.acceptance.mjs`).
  In free play it names the current step ("Step 2 of 3") beside a quiet Next scene.
  With an open question it holds **Answer the question**, which focuses the first
  answer. A finished scene fills it with "What you learned" and the glowing way on,
  which pulses three times when the scene was finished just now and rests with reduced
  motion. Finished task buttons turn quiet, so it is the only filled action.
- **Free play shows the way too.** The scene follows the mission steps for this visit
  only: a coach ring marks a next control that is not a filled button, and the stepper
  ticks finished scenes. Name **Free practice** and the saving rule in each
  scene's heading area and accessible description. A storage problem takes
  priority. Starting guidance begins at the saved course step. A practice
  result awards no XP and never completes a mission (`BasicsCourse.jsx`).
- In the copy exercise the ledger rejects the second payment. The learner sees
  this as a successful prevention and can continue immediately. In the next
  scene the live hash changes with every edit. **Use this text** saves the
  whole comparison example for the scene. Only distinct single edits relative
  to the original count in the following exercise.
- Course scenes and Chain lab examples have stable links by curriculum ID.
  The links omit local inputs and captured workbench proofs. **Double spend**
  opens with a shipping decision in free play. Two independent samples use
  100 attempts each, a fixed 25% share and zero or six confirmations. They
  leave the manual experiment and mission evidence alone. The manual
  experiment explains the selected number of confirmations before the first
  run. The payment's block is the first. Later changes leave the last
  result attached to the settings that produced it. A changed setting invites
  another run. Compare the latest batches at the same share. The table keeps
  totals, including single attempts.
- The course itself speaks plainly to everyone except a visitor who said
  they know hashes; a scene about pages and seals never opens with "each
  block commits to the hash of its predecessor" for someone who just came
  to look.

### Introduction

The first welcome on a new chain names the browser simulation, its virtual
coins and the public name. A generated name can stay. Name and server
problems take priority. **See the introduction** waits for an explicit
start on the first card. **Mine block** starts the search immediately.
During the introduction the page goes dark and
one part of it is lit at a time (Mirko, 2026-12-29). The introduction follows two
real blocks from the search to the payout, in twelve stops: who searches, where the
attempts add up, the reward in the wallet, the link to the block before and what a
block contains; then the payments that wait, one of them opened, the second find,
the coins on their way and what arrived; at the end how it goes on and why the
pace changes.

- **Only the card answers.** Unlike the [arrival tour](#arrival-tour) it leads:
  the page behind it is `inert`, its keys wait, and a filled button names what
  happens next (Full speed, Open block, Open payment, Mine block #2). Skip is on
  each card until the final choice. Escape works even during motion. A search
  that takes longer than 8 s says so and offers Skip as well.
- **Everything lit is the page itself.** Only the dark, a ring, the card and the
  numbers are drawn over it, in the top layer (`light.js`). The rest loses light
  and colour (`--intro-dark`), so that no other filled button calls. The card never
  covers what it explains: beside it on wide windows, at the lower edge of a
  phone, over the whole height at the free side of a phone on its side. An open
  window makes room for it there. On a low phone the block details leave out the nonce while the card explains the
  previous hash and the miner, so that both stand above it (Mirko, 2027-01-01).
- **It follows a turned phone** and a dragged window at every stop: the page, the row
  of blocks and an open window go to what is lit, at once and without gliding. The
  bars of a phone browser that come and go with the scrolling change nothing.
- **The moment is held.** With the second block the sparks stop in the air and the
  first three carry the numbers of their sentences. Only the reward, the payments
  and the flashes of the wallets stand still (`momentClock.js`); the block itself
  lands as always.
- **The words are true for any two blocks.** They come from the chain: who found
  it, how many zeros, how many attempts (`words.jsx`). A target finer than whole
  zeros, a single miner, a block without payments and a fixed number of zeros each
  have their own sentence. Name what stands on the page, never a colour or a position.
- **It leaves nothing behind.** However it ends, repeats, speed and the followed
  payment are as before, nothing stays dark or out of reach. On the last card
  **Keep mining** starts the next search and **Stay paused** ends without one.
  Right Arrow cannot start that search. With automatic difficulty the pace
  card compares the configured target time with Bitcoin's ten minutes.
  With fixed difficulty the choice appears on the preceding card. Skipping
  resumes a search only if the visitor had already started mining.
- **Once by itself**, on a chain without a mined block and never in the
  course. An explicit **Just let me play** choice makes it optional in the
  pending welcome. Choosing to go straight in records a skip. A previously
  saved starting preference alone does not. Other visits say **Explore first**
  when no introduction is due. **Follow two blocks** replays it on demand.
  Going to another view ends it.
- **One explanation at a time.** The usage notice, a record and its sound wait for
  its end.
- It loads on demand while the welcome is read. If its code does not arrive, the
  visit goes on without it, at full speed.
- Slow motion belongs to the time of a block and not to the search time the
  difficulty check uses. Reading the first cards slowly must not make mining easier
  (`workbenchSession.js`).

Under `prefers-reduced-motion` nothing glides or is held: the light changes at once,
and the ninth card explains the finished payments. Check all stops, the ways out and the
second time in `scripts/introduction.acceptance.mjs` (Chromium and WebKit; its pictures
are for review), the words in `introduction.test.jsx`, the start in
`AppIntroduction.test.jsx`. The WebKit of Playwright does not draw `backdrop-filter`:
look at the missing colour of the rest in Safari.

### Arrival tour

The first time a guided learner reaches the workbench, five stops name its
regions once in the words of the course (Mirko, 2026-11-16): the chain is the
notebook, the block card one page opened, the next-block card the draw, the
mempool the waiting room, the wallets who owns what. A learner who said they
know hashes gets the same stops in the product's terms.

- The tour explains and gets out of the way. It hides and disables nothing:
  "Everything at once" holds, and every control works while it runs.
- One stop at a time: a ring around the region and a small card with one
  filled action (Next, on the last stop Done) and a quiet Skip tour. Below
  768 px the card docks to the bottom edge.
- It opens by itself once, only with the missions open and no dialog in the
  way; Done, Skip, Escape or leaving the workbench end it for good. The menu
  item **Find your way around** starts it again for anyone.
- Two pointers never compete: the mission's coach mark waits until the tour
  has ended, then takes the focus.
- **Send your first coin** points to Start demo while the fresh chain has no
  spendable coins. Once the demo mines block #1, the Mempool explains the mining
  reward and the pending demo payments. The coach moves to New transaction.
  A learner with spendable coins goes directly to New transaction. Funding is a
  prerequisite evaluated against the live ledger, including pending outputs.
  Only the learner's own payment completes the mission.

### Text hashing before block headers

Hash lab opens with a plain UTF-8 text input and its single SHA-256 hash. The
visible input is the entire preimage, matching ordinary SHA-256 text tools.
The first challenge asks for one leading zero. Type any text (the examples say Hello, never the
learner's name, which belongs to the public leaderboard), then append or
change a number by hand. Offer one example or a single increment beside
the text. Count each distinct nonempty text until the first hit. Show the
first digit, the target and the average on a miss, announcing the latest
result after a typing pause. At large text sizes, wrap the action and hash
digits before they overlap. A successful edit reveals the first proof, says on
which try it came and calls an early hit a lucky roll, explains nonce and
difficulty, and offers automatic attempts with one to five leading zeros.
Show all five choices in one row, outline the required digits and give the
average number of tries (`TextHashLab.jsx`, `HashLab.css`, checked by
`scripts/text-hash.acceptance.mjs` and `TextHashLab.test.jsx`).
Changing the target leaves the hash and first proof intact. The Basics scene
**Guess a fingerprint** is the guided version of the text experiment. Keep
the first proof on its own card. The die, verdict and status follow the
current text, even after the learner completes the scene.

In free play, switching tabs stops the active search and keeps the text,
first proof, block message, nonce and each target for this visit. Reset
clears only the current experiment. **Continue to block mining** returns to
the top with Missions in view and focuses the **Block header** question
(`HashLab.jsx`, `TextHashLab.jsx`, `TextHashLab.test.jsx`). Explain the
Bitcoin-format double hash separately. The question follows the selected
target. A target change also changes the header being hashed. Explain this
when the text and nonce stay the same. Relate a numeric suffix to **Nonce +1** without carrying the text
into the block example. The guided comparison keeps its own instructions.
On phones pair the block with its
message and give the nonce row the full width. Review both entry paths
on a phone. Opening the header directly keeps completed missions intact.

### Switching Chain lab experiments

In free play, remember the last state of each of the six experiments until
the learner leaves Chain lab. Stop searches and replays and close inspectors
when their experiment goes out of view. Reset acts on the current experiment
only. A guided experiment still follows the mission rules above. Check
`ChainLab.jsx` and `ForkExperiment.jsx` with `ChainLab.test.jsx`,
`ForkExperiment.test.jsx` and `scripts/workbench-proof.acceptance.mjs`.

### Prove a workbench transaction

An expanded transaction in the selected block offers **Prove inclusion in Chain lab**.
It opens Prove a payment with that transaction selected and a detached copy of the
block's serialized transactions and original 80-byte header. The source card names
the workbench block and explains that the copy stays fixed while mining continues.
The header's stored Merkle root is the comparison target, including when an earlier
workbench edit means the current transactions no longer match it.

The learner can edit the TXID or sibling hashes, follow the recomputed levels and
see the first divergence. A one-transaction block needs no siblings; its TXID is the
root. **Reset proof** restores the selected copied transaction and path, preserving
the copied header and any preexisting mismatch. **Back to Panorama** returns to the
held block. Keep the copy and its edits across free-play tabs within this
visit. **Use example block** returns to the independent text experiment.
Imported exploration has no mission coaching or progress effects. A matching path
proves inclusion only, not signatures, balances, block validity or network consensus.
No transaction bytes or proof inputs are stored or sent by this experiment.

## Decision labs

On retry, bring the question and its first available choice into view.
Space must select that choice. In the sealed pages exercise focus the
comparison after the reveal and the question on retry
(`Experiment.jsx`, `Classroom.jsx`, `PageChallenge.jsx`, checked by
`scripts/lessons.acceptance.mjs` and `PageChallenge.test.jsx`).

The starting question and the overflow menu link to independent, shareable experiments (`StartChoice.jsx`, `TopBar.jsx`). Keep these links quieter than the selected entry path. Like the simulator, the experiments, four-prediction challenge and teacher view are available in English and German. A language switch updates the URL and the current exercise in place (`src/lessons/main.jsx`). Keep the two versions' option order identical.

In the four-prediction challenge only, label the choices A and B in answer-code
order. The classroom accepts spaces and lowercase, never truncates an invalid
code, and counts a pair only on submit (`scripts/lessons.acceptance.mjs`).

"Link copied" belongs to the exact address that was copied. A language switch
changes the address, so the message goes and does not return, even when the
clipboard answers late; answers and the class result stay
(`Experiment.test.jsx`). On paper the classroom page is black on white and shows
the plan, the link, the number of pairs and the result, without the form and
the buttons. The solutions are printed only when they are open
(`lessons.css`, `scripts/lessons.acceptance.mjs`).

Without JavaScript the start page (`index.html`) says in German and English what
is missing and links to the experiments and the privacy policy of each language.

`src/lessons/` uses the common tokens and lab buttons. Read Panorama’s
`proofofwork-light` choice (`1` light, `0` dark) without writing storage.
Follow the system only when the choice is missing, invalid or inaccessible.
Show the prediction before the result. Use visible instructions and native
disclosures outside the simulator shell. Classroom answers stay behind a
disclosure.

In `NetworkLab.jsx`, keep each computer's chain and waiting list together
and highlight its local tip. Show all three side by side or stack them on a
phone. Keep the step caption beside the controls. Video is optional and
never autoplays. Check keyboard, layouts, route parity and axe with
`scripts/lessons.acceptance.mjs`. Review the clips and wording by eye.

### Network replay

**Network** in Panorama's chain header opens the same `NetworkReplay.jsx` as the
lessons, initially paused. `Workbench.jsx` pauses an active search and keeps the
network state in memory while its dialog is closed. Returning never starts mining
or copies model payments, finds or mission progress into the workbench. Keep the
entry in both the row and list; load the experiment on demand. Check keyboard
return, local state and chain isolation in `scripts/panorama.acceptance.mjs`.

Use Panorama's `BlockModel` for node tips, moving blocks and local chains in both
fixed and interactive exercises (`NetworkBlocks.jsx`, `NetworkBlocks.css`). The
lid echoes the map and marks the miner, not a fictional hash or target. Opening
an active or side block pauses playback; the inspector distinguishes active,
known but inactive, and unknown at each node. Zoom from the selected housing and
back; skip motion, not information, for reduced motion. Check local knowledge in
`NetworkReplay.test.jsx` and review legibility, packet clearance and transitions
in both themes at phone and desktop sizes.

After a fee or fork prediction, keep the fixed steps and their transcript intact.
**Play network** starts a separate split and reunion. **Try free play** starts
paused, with the question's initial local knowledge (`NetworkLab.jsx`). Both use
`NetworkReplay.jsx`, never the workbench ledger. There is one clock, not a timer
per message. Show a caption for each event, a seek bar and previous/next event
buttons. Only the learner starts playback. Editing the past keeps the original
available for comparison; advancing time never changes a classroom answer.

In Panorama a check mark and `aria-pressed` show whether **Demo** or **Free play**
is active, also after a change to the demonstration. Choosing the active one
again changes nothing; only **Restart** resets it.

Use three fixed, selectable positions (`NetworkMap.jsx`, `NetworkReplay.css`).
A round payment and a rectangular block carry an ID and direction. A crossed,
dashed link holds traffic. With reduced motion, show the label in place. Keep
all three tips and pools on the map even at 320 px; the selected node shows its
chain, known side blocks and pending payments. The payment strip distinguishes
unknown, waiting and included. In comparison, read both tips and pools at the
same instant; mark differences with ≠ as well as color. Test clock and local
state in `networkTime.test.js`, controls in `NetworkReplay.test.jsx` and keyboard,
themes and layouts in `scripts/lessons.acceptance.mjs`. Review packet paths,
spacing and reduced motion visually.

## Interaction patterns

**Browser history restores the page.** Back, Forward and hash changes close
Settings, Welcome, restart and difficulty confirmations, wallet and transaction
details and the miner drawer. Focus moves to the main view. Review both history
directions with Settings and wallet details open (`App.jsx`). Separately check
that ordinary dialog dismissal returns focus to the opener
(`scripts/quality.acceptance.mjs`).

**Opening a detail keeps the desk in view.** The overflow menu, settings,
inspectors and miner drawer inherit the current palette. Use Panorama’s rounded
panels, quiet dividers and pill actions, with a large heading and compact mono
figures. Put explanations beside their controls: the difficulty preview shows
the target zeros, not progress; miner attempt columns stay labelled. Review
`TopBar.css`, `SettingsDialog.css`, `DetailsModal.css` and `MinerDetails.css`
visually in both themes. `scripts/panorama.acceptance.mjs` checks the nested
block dialog, mobile menu, target and keyboard focus return.

Every flow covers its states, not only the success path.

| State | Pattern |
|---|---|
| Idle | Mine block is the primary action; New transaction glows as the second invitation. |
| Mining | The Next block card becomes the live race: per miner the current nonce and hash, leading characters checked against the target, attempts and elapsed time against the target time. The Play primary becomes Pause in the same place; the header says "Mining block #N…". The adjacent Repeat toggle stays available as a setting, and Pause also stays available between the blocks of a run that Auto-mine continues. The candidate display counts attempts. In free play the summary and timing are under Details. Mempool rows read "being mined into #N". New transaction stays available without glow; what it sends waits until the block is found. |
| Block found | The new tile appears on the right with a short calm highlight; the race line becomes "Last round". For the latest manually queued payment in this session, the round shows whether its TXID is in this block or still in the mempool. View transaction opens the included payment. No confetti. |
| Tampered | The changed block turns red with "Hash mismatch" and its new hash (the stored one struck through). Descendants turn amber with "Built on a broken block"; their own links are intact and say so. The chain pill says "Chain invalid", the checks open, Mine pauses with "Paused while the chain is invalid", and the single primary becomes "Re-mine block #2". When the edit breaks a ledger rule (a signature, a spent coin, a coinbase claiming too much) re-mining cannot help, so the primary is "Undo edit in block #2" with the reason beside it. Red only for the broken block and its direct status. |
| Empty | A sentence that says what is recorded ("No transactions waiting.") and the next step under it. |
| Error | Plain text plus a way to retry; inputs stay. |

Mission steps never block free play: the learner can always mine, send and
tamper without a mission.

### Movement

What changes shows where it came from and where it went (Mirko, 2026-12-29).

- **A movement is only a picture.** Right after a press the page is what it is
  going to be: state, words, focus and every control. What moves is the new
  element on its way to its place, or an inert copy of the old one that takes
  no press and no focus. Another change, a new window size or leaving the view
  ends it at once, and nothing of it stays behind. With reduced motion nothing
  moves. Nothing ever waits for a movement.
- **Movements the first picture does not need come after it**, as one part
  (`src/components/workbench/moves/`). `late` in `lateMotion.js` plays them.
  Until that part is there, everything changes at once. Views that load on
  demand bring their own.
- **Views** come in from the side of their tab, and the line under the tabs
  slides there, also with Back (`moves/tabs.js`). The selected mark of a pill
  row does the same (`segMotion.js`). The start question has no tab, so nothing
  moves to or from it.
- **The theme** spreads as a circle from the button that was pressed. Any press
  ends the circle (`moves/theme.js`).
- **A window, a sheet or the menu leaves a picture** that goes back the way it
  came, faster than it came (`moves/dialog.js`, `moves/mission.js`,
  `moves/menu.js`). A menu entry that opens another view leaves none: it would
  cover the new view. The initial of a wallet flies home into its row
  (`moves/wallet.js`).
- **Details under a row unfold**, and what follows makes way. Opened again while
  they fold, they go on from there (`useFold.js`, `moves/fold.js`).
- **The checks** open under the chain and the page below makes way. They land
  from left to right under their blocks. An error never waits for its turn
  (`moves/checks.js`).
- **Row and list:** a block in sight in both travels to its new place, the
  others come and go in place (`moves/chainView.js`).
- **Restart** runs the visible blocks back into Genesis, newest first. Payments
  leave, balances fall to zero. A search that starts ends it (`moves/restart.js`).
- **Leaderboard:** the visitor's row climbs from its old place past the rows it
  beats and the rank counts along. Other rows only change places. A refresh in
  the same order moves nothing (`poolMotion.js`).
- **Chain lab:** a change runs along the links from block to block. Typing on
  does not start it again (`chainLabMotion.js`).
- **Tour:** ring and card travel to the next stop (`tourMotion.js`).
- **Introduction:** what stays lit glides, what is new comes on after the old has gone
  out (`light.js`). The card leaves while something happens that needs no words.
- **Missions:** a finished step gets its check, the next one moves up and the
  bar grows. Loading old progress acknowledges nothing (`moves/mission.js`).

`scripts/movements.acceptance.mjs` presses these in Chromium and WebKit, with and
without reduced motion, and looks before the first frame. Review timing and
direction visually in both themes and at phone width.

## Screen sizes

Reference screen: MacBook Pro 14" (1512 × 982
points, 1512 × 860 CSS px inside the browser). The workbench is fluid around
it. Use discrete type roles, not proportional page zoom. Block details choose
their reading size from the available column, not the device name.

**Compose for the visible height, not only the width.** The main action and what it
changes fit on one screen together, in English and German: at 1512 × 860 and
1366 × 657 Panorama shows the chain, Mine block and every lane of the race without
scrolling, at 390 × 664 the chain and the action. In a learning view the action and
the status line fit into one window height. These are sizes of real browser windows,
with the leaderboard ticker in place. On a phone on its side (667 × 375, 734 × 343, 838 × 390) the
block and Mine block fit side by side, and on an iPad on its side (1194 × 834) the whole
race. `scripts/viewports.acceptance.mjs` checks all of
them; add a new view or a taller block to that check, not another height range for one
device.

**A new page starts at its top at once**, before its lab has loaded, so nothing moves when
the lab arrives (`startPage` in `App.jsx`). Back and Forward keep their positions.

| Viewport | Behavior |
|---|---|
| ≥ 1260 wide | Three cards across. Scroll the page for extra rows and rule explanations, not a nested grid. |
| ≥ 1100 tall | In Step by step the Activity card appears after the selected block. |
| ≥ 2200 wide | Content capped at ~2160 px and centered; the background continues. |
| ≥ 860 tall and ≥ 1512 wide | The blocks grow with the window, up to 1.5 times: housing, display and labels share one unit, `--u` (`ChainBand.css`, `Panorama.css`). |
| < 800 tall (e.g. 1366 × 657) | The chain uses the small blocks of the compact band at every width (`Workbench.jsx`). A row of the three cards takes 50 instead of 58 px, and their headers and Mine block follow (`--row` in `Panorama.css`). Type keeps its size. Wallets, payments and the last round continue below. |
| 1024–1279 wide | Collapsed Missions entry unless explicitly opened; the row scrolls sideways. Below 1400 the race takes a little more of the row than Mempool, so its German header and lanes stay on one line. In a card up to 560 px wide that header is set tighter: the target changes its length at every check, and a second line would push Mine block down. Below 1260 it spans Mempool and Wallets, so an iPad on its side shows every lane. |
| 768–1079 wide, free play | The actions of the top bar take a second row. From 1080 on the bar is one row of 52 px (`Panorama.css`, `scripts/panorama.acceptance.mjs`). |
| 768–1023 wide | Mission rail becomes a bar on top; the chain becomes the **compact band**: one sideways-swiping row of Polar blocks (number, time, miner, short hash; no tooltip), the candidate at its end, the "Chain valid" pill and Details (inline figures in Step by step) above it. A tap inspects a block like a click on a full tile. A switch in the header ("List"; icon alone when sharing a narrow row with inline figures) shows the chain instead as the **vertical list** (Mirko, 2026-11-03): newest on top, the candidate first, a tap opens the full hash with Copy and "Try a sample chain"; "Row" switches back, and the browser remembers the choice. The new switch takes the focus over from the one that was used, without scrolling; a new window size never moves the focus (`AppChainView.test.jsx`). The race spans Mempool and Wallets on tablets. |
| < 768 wide | On phones, stack the compact top bar, mission bar, compact band, Next block, Mempool and Wallets. While blocks are found no card changes its place, in any window (`scripts/steady-desk.acceptance.mjs`). The page source has the same order at every width, for Tab and screen readers (rule `reading-order` in `scripts/page-rules.page.js`). In short landscape windows use the layout below. At 350–445 px, keep the default target and + Miner on the same row. Long block numbers and targets may wrap (`Panorama.css`). |
| ≤ 480 tall and 560–1023 wide | In free play, show the chain beside the race, with Mempool and Wallets below. In windows up to 666 px wide or 340 px tall, put the Missions bar above the race so the block stays in view. The top bar is one row and the views are in the menu, as on every phone (`hooks/media.js`). The chain controls show icons only and move below a long chain name or the open checks. Block details put the block beside the figures. The menu uses two columns. The mission sheet uses the full height. In Basics the step bar scrolls with the scene until there is something to do. `lib/phoneLandscape.js` loads `PhoneLandscape.css` on small screens only (`phoneLandscape.test.js`, `scripts/viewports.acceptance.mjs`, `scripts/viewport-details.acceptance.mjs`). |
| < 1024 wide, scrolled | **Only the leaderboard ticker stays at the top** (Mirko, 2026-11-03, revised the same evening): top bar, mission bar, the compact band and the cards scroll away beneath it. The compact band's row swipes sideways on touch screens; the vertical list scrolls with the page the same way. Open checks add one line of pills under the small blocks. |

The **page** never scrolls sideways. The chain strip, long fork histories and
other explicitly scrollable data regions may pan within their own bounds.
A clipped button or label is still a failure even if the page fits.

Check the phone header and the following layouts in `scripts/viewport-details.acceptance.mjs`.

- Keep both 64-character hashes inside the expanded list card (`ChainTimeline.css`).
  Wrap miner details so the reward stays visible (`SelectedBlockCard.css`).
- At widths or heights up to 480 px, reserve room for the row of chain checks
  while it loads (`PhoneLandscape.css`, `ChainChecks.css`).
- Let the menu scroll inside the window, even under a two-row header (`TopBar.css`).
- With enlarged text, the header of the learning views wraps onto more rows and grows with them.
  Brand, tabs, language, help and menu keep their order. Never shrink the text to keep one row (`TopBar.css`).
- A band, link or section that loads late has its place from the start: nothing that is
  already visible moves when it arrives (`late-moves` in `scripts/invariants.moves.mjs`).
- Give a menu in a form `appearance: none` with its height, or Safari draws it 23 px high
  (`height-ignored` in `scripts/page-rules.page.js`).
- In landscape windows at least 560 px wide and at most 600 px tall, place the
  welcome story beside the name and start button. Keep both usage choices in
  view at 568 × 320 and 768 × 540. Let shorter dialogs scroll (`Welcome.css`).

On rotation, measure the chain width in the next frame and follow the newest
block only if the reader was already at the end (`ChainBand.jsx`,
`src/__tests__/ChainBand.test.jsx`).
Turning the phone gives the same layout as opening the page that way
(`scripts/webkit-layout.mjs` turns the widest case, Two nodes).

**Touch.** Fields have at least 16 px, because Safari on iPhone zooms the page into
smaller ones; one rule in `src/index.css` covers every field. After a tap, focus
opens no hint, so opening a dialog covers nothing; the keyboard brings hints back
(`HintLayer.test.jsx`, `scripts/webkit-layout.mjs`).

## Foundation

One token set in CSS custom properties with a dark and a light value per
token, in [`src/styles/tokens.css`](src/styles/tokens.css); the light theme
needs no markup change. Components never use color literals; miner colors
and validity states are semantic tokens.

| Group | Tokens | Dark (default) |
|---|---|---|
| Surfaces | `--bg`, `--bg-2`, `--panel`, `--panel-2`, `--panel-3`, `--overlay` | graphite `#101113` → panels `#17181a`–`#26272a` |
| Lines | `--line`, `--line-2`, `--line-3`, `--active-line` | `#323336` family |
| Text | `--text`, `--text-2`, `--text-3`, `--on-accent` | `#faf8f5`, `#cbc9c6`, `#aaa9ac` |
| Action | `--blue`, `--blue-bg`, `--blue-line`, `--glow-action`, `--focus` | `#ffac50`; one shared glow for Mine block and New transaction |
| Status | `--green`, `--amber`, `--red` with `-bg` tints | always paired with text |
| Miners and wallets | `--hal`, `--dorian`, `--laszlo`, `--spare`, `--sea`, `--rose` (created miners), `--alice`, `--bob`, `--chris`, `--wallet-1` through `--wallet-8` (created wallets) | Wallets cycle independently of miners in creation order. Payment flights take the sender avatar color. Keys survive rename and reload (`lib/walletColors.js`, `paymentFlights.js`; `blockchain.test.js`, `chainStore.test.js`, `minerColors.test.js`; flight color checked visually). |
| Coach | `--coach`, `--coach-ring`, `--coach-glow` | same accent as the action it points to |
| Block housing | `--polar-*`, `--seal-*`, `--lamp-*` | shared Polar layers, chalk on dark and slate on light |
| Proof digits | `--proof-color` | leading zeros, distinct from green validation |
| Candidate | shared housing, `--pend-*` for pending labels | unsealed until a real hash exists |
| Links | `--link-line`, `--link-dot`, `--pend-line` | neutral defaults; the resting band mixes `--text-3` with `--panel` in `ChainBand.css` |

- **Type:** system UI font; monospace (`ui-monospace`, SF Mono) for hashes
  and amounts; tabular figures. Shared roles in `src/styles/tokens.css`:
  14 meta · 15 control · 18 body · 20 section · 24 title. Participant initials
  use a 28 px tile. Keep the miniature display tied to the physical model.
  The block inspector, the labs and the three Panorama cards use these roles: card
  titles 24, names, amounts and Mine block 18, main controls 15, status, nonce and notes 14.
  Up to 740 px the cards cap titles at 21 and body at 16 (both scale down on
  narrow phones), controls at 14 and metadata at 13, with 24 px initials
  (`Panorama.css`). These are roles, not a global minimum for every diagram,
  compact button or table. See [Deviations](#deviations) for older surfaces.
- **Mining hash:** the checked boxes, the rest and the last four digits share one type
  size, weight and pitch of about 19 px; only hits are orange. The grid holds whole
  columns, so a narrow lane drops digits in the middle and the end closes with the track.
  Keep the rest one text node: it changes many times a second (`NextBlockCard.jsx`,
  `NextBlockCard.css`; `scripts/panorama.acceptance.mjs`).
- **Spacing:** 4/8 grid (`--s-1` 4 px … `--s-7` 28 px).
- **Radius:** 6 / 8 / 10 px inside a card, 20 px on the enclosing panels. The rendered housing supplies block depth; do not add a second CSS bevel.
- **Contrast:** body text ≥ 4.5:1 in both themes, including on the candidate.
  Check meaningful marks and focus rings against the actual adjacent fill
  (≥ 3:1), not just the page. A 2 px inset ring on a filled action uses
  `--on-accent`; a ring on a neutral surface uses `--focus`. Tab through Mine
  and Auto separately, pressed and unpressed (`NextBlockCard.css`,
  `RepeatToggle.css`; `scripts/design.acceptance.mjs` checks the filled pair;
  review ratios and the unpressed state by eye and with a contrast sampler).
- **Icons:** inline SVG; no emoji. Icon-only close actions use `src/components/CloseButton.jsx`
  and `RoundButton.css`: a centered cross in a soft 34 px disc on a 44 px target.
  Keep each contextual accessible name. Review alignment and spacing in both themes
  at 320 px and desktop. `AppStart.test.jsx` checks the welcome icon and
  `MinerDetails.test.jsx` checks the miner drawer’s close icon and initial focus.
  The block comparison uses the same target (`ChainEvidence.jsx`, `scripts/acceptance.mjs`).
  Measure the interactive element, not just its glyph. Keep a control at least
  24 × 24 CSS px or verify its spacing or other applicable WCAG 2.2 exception;
  do not infer usability from a glyph's size alone (manual review).

## Components

| Component | Contract |
|---|---|
| Top bar | Brand, five navigation links, overflow menu (with the coin label); below 768 px the links fold into the menu |
| Block tile | Number above, age ("2 min"), miner chip, tx count, short hash with highlighted zeros; gap and stored previous hash in detail; states `is-selected` (held), `is-current` (followed), `is-newest`, `is-broken`, `is-dependent`; full-hash tooltip with Copy on hover and keyboard focus |
| Candidate tile | Play on the open lid; idle with waiting count, mining with attempts, paused while invalid |
| Link | At rest a 1 px hairline and neutral 6 px dot; green double pulse on the valid prefix during checks; broken red, dependent amber |
| Chain health | One pill, four independent counts, aligned checks and one focused comparison |
| Card | Panel surface, 1 px line, no shadow; header with title, status pill and at most one action |
| Next block card | Miner name, primary action, Auto-mine, difficulty control, race lanes; live race state; repair state |
| Repeat toggle | "Auto" with the repeat icon, joined right of its action; pressed has a check mark in the icon and takes the look of that action (filled beside Mine block, tinted beside New transaction); the card gives height, border and outer corners |
| Race lane | Miner (opens its drawer), nonce, current hash with checked leading characters, progress, Back action, result |
| Miner drawer | Session name, share slider, attempts per second, newest attempts, Freeze, Slow motion, best hash, zero histogram, luck and the header with its ticking nonce |
| Coach ring | Ring plus small label on the element a mission step needs |
| Key-value rows | Label, mono value, quiet explanation |
| Wallet row | Avatar, name, balance in mono; role and miner statistics in details (`WalletsCard.jsx`, `ParticipantDetailsModal.jsx`) |
| Mission rail | Open and collapsed forms, steps with done/current/locked |
| Stage head | Question, verdict pill (quiet, ok, warn or bad, always worded), reset and share, one lead sentence |
| Pill row | Raised selection for short choices. In Hash lab add a short line and border. Keyboard focus takes precedence. Keep proof digits in their own color. In the light theme use `--panel` behind the selected zeros. Review the digits in Text and Block header for ≥ 4.5:1 against the actual fill (`HashLab.css`, `Stage.css`). |
| Tooltip | Overlay surface, mono content, Copy |
| Hint | Overlay surface, bold title, plain explaining text in the UI font, arrow where it points at its element; one at a time (see "Hints") |

Rules for every workbench component (`src/components/workbench/`):

- Presentational: data and callbacks come in as props; no `useWorkbenchSession`
  call, no global state, no fetching (except the leaderboard ticker).
  `App.jsx` owns state and side effects; `Workbench.jsx` turns the
  simulation snapshot into view models.
- Each component fills its container; lists scroll inside and the header
  stays visible, so the parent grid decides sizes.
- One CSS file per component, class names prefixed with the component name
  in kebab case (`.chain-band-…`, `.next-block-…`).
- Status is always color plus text. Focus is visible; hover tooltips also
  open on focus.
- A step a mission needs is wrapped in `<CoachMark target="…" coach={coach}>`;
  the target ids are the `target` strings in `src/lib/missions.js`.
- Short hash: keep the final four characters after “…”; the prefix defaults
  to six, with leading zeros highlighted (`lib/shortHash.js`, `blockView.test.js`). Only for tiles, hints and lists, where the full hash is one hover
  or one click away. Where a hash is the subject, show all 64 characters.
- Each component has a test (vitest and Testing Library) for its states and
  callbacks.

### Narrow-screen checks

Review these transitions in English and German at 320 and 390 px, then on a
wide screen. Check real text, not just the bounds of its container. The final
column names the source and the check; “review” means hands-on review.

| Surface | Required behavior | Evidence |
|---|---|---|
| Welcome and entry | Hide the illustration on short phones. Keep the name, start and usage choices accessible. On narrow entry cards the explanation spans the card below the picture, title and arrow. | `Welcome.css`, `StartChoice.css`, `scripts/quality.acceptance.mjs`. Review at 320 × 568 and 667 × 375 with a server error |
| Menu | Use the available height on touch screens. Show a shadow at each edge with more content. Keep focus in view as the menu scrolls. Escape returns focus to More. | `TopBar.jsx`, `TopBar.css`, `TopBar.test.jsx`. Review Tab, arrow keys and touch with usage sharing expanded |
| Navigation and labs | Underline only the current desktop tab (2 px). Preserve `aria-current`. From 768 to 839 px tighten tab spacing to fit the German labels. Keep the public key selector within its column. In Hash lab tab through targets without shifting digits. | `TopBar.css`, `SignatureExperiment.css`, `HashLab.css`. Review German at 768 px. `scripts/webkit-layout.mjs` checks the key caption at 1024 and 1080 px. `scripts/text-hash.acceptance.mjs` covers the lab |
| Basics and fork | Keep Coin and Guessing whole. Give the shared start its own label before the branch, wrapping between words; keep both scenario choices visible. Pan long branches, not the form. | `Basics.css`, `ForkPicture.css`, `ForkExperiment.css`; `scripts/design.acceptance.mjs`, review long branches |
| Payment proof | On narrow screens retain the wire endpoints and use separate rows of payment buttons. One pressed choice matches exactly one endpoint. Where large text leaves no room for a short hash beside the block, both roots move below it, aligned with each other. | `MerkleTree.jsx`, `MerkleProof.css`; review all 16 selections by touch and keyboard |
| Chain header | Keep owner and pencil beside status in free play. Only the name may ellipsize. At ≤ 480 px give List, Details and Network a second row. The status chevron follows `aria-expanded`; put open counts below, never four permanent badges. | `Panorama.css`, `ChainBand.css`; `scripts/design.acceptance.mjs`, `scripts/panorama.acceptance.mjs`, review invalid and long names |
| Race and undo | In compact free play, keep the target digits together when they wrap below the label. At 320 × 568 review whether the first mining action fits on screen. Quiet 34 px Back buttons use metadata type. Only the pressed choice has a check and accent. Keep empty boxes dashed, ticks 2 × 12 px and rail 4 px. A long Undo wraps beside its 14 px icon. It never promises to repair a forgery. | `Panorama.css`, `TargetInspector.jsx`, `NextBlockCard.css`, `NextBlockCard.jsx`, `scripts/design.acceptance.mjs`, review live, paused, ten targets and multi-digit block numbers |
| Field to write in | Edge in `--text-3`, at least 3:1 to the field and to what is around it; read-only fields keep the quiet line. Examples in `--text-2` or `--text-3` with full opacity, at least 4.5:1 in every browser. Errors keep red, focus its ring | `Stage.css`, `cardKit.css`, `SettingsDialog.css`, `lessons.css`; rule `faint-field` in `scripts/page-rules.page.js` |
| Transaction | Distinguish field borders from errors. Up to 740 px use 16 px input text and ≥ 42 px fields and actions. Accent the enabled submit, not Cancel. | `Panorama.css`, `cardKit.css`; review disabled, ready and invalid states |
| Leaderboard and profile | Keep a single copyable 64-character record with highlighted zeros. Use two rows of 32 when they fit, otherwise four of 16. | `PoolPanel.css`; `scripts/design.acceptance.mjs` measures character positions on both surfaces |
| Predictions and network | Align 20 px radios with the first line even when answers wrap. The whole label selects the answer. Reinforce the checked border. On phones use a full-width submit. In the network dialog keep language and close by the title, modes and Restart below, playback together above speed and elapsed time. | `lessons.css`, `NetworkReplay.css`, `scripts/lessons.acceptance.mjs`, `scripts/design.acceptance.mjs`. Review all four predictions with enlarged text and check Replay |
| Settings | Keep effects and units beside the value at 14 px, underline language, distinguish the selected preset and keep Done 44 px high. Scroll within the dialog. Keep the first field needing correction in view on Done. | `SettingsDialog.css`, `SettingsDialog.test.jsx`, `scripts/panorama.acceptance.mjs`. Review short windows |
| Miner and wallet | Wrap Freeze and Slow motion together under the title when needed (36 px buttons). Separate the 14 px stream heading from rows. Wallet totals use 18 px over 14 px labels, not a larger font for every hash. | `MinerDetails.css`, `DetailsModal.css`; review empty and populated data |
| Missions | Status, progress and footer use 13 px. Separate status from title without breaking the continuous path. | `MissionRail.css`; review expanded rail and phone sheet |

## Guards

- When a part of the app does not load, the page says "Checking for a new version…" while the
  check runs, but only after 0.4 s, so a short check does not flash. Without a newer version the
  failure screen follows and its heading takes the focus (`AppErrorBoundary.jsx`, `staleTab.test.jsx`,
  `scripts/stale-tab.acceptance.mjs`).
- What somebody opens moves the page once. A part that loads on demand and takes room there
  opens through `lazyPart`: its code first, then one change for everything that belongs to it.
  A press that comes meanwhile counts more than the one before (`src/lib/lazyPart.js`).
- Nothing scrolls or rearranges itself under a pressed pointer, or the click misses what was
  pressed. What follows a new size goes through `onResize`, which waits for the release
  (`src/lib/onResize.js`).
- Labs and the leaderboard view load on demand; the workbench starts without their
  code or styles. `check:bundle` follows the build manifest's static imports and caps
  initial gzip transfer at 215 KiB <!-- = web/scripts/check-bundle.mjs: ['js', # * 1024] --> JavaScript
  and 25 KiB <!-- = web/scripts/check-bundle.mjs: ['css', # * 1024] --> CSS
  (`scripts/check-bundle.mjs`).
- `test:quality` checks WCAG A/AA axe rules in both themes at 360 px and desktop,
  plus the skip link, dialog focus return and shortcut preference. The skip link
  focuses the current view without changing experiments. Explaining bubbles remain
  hoverable; Escape dismisses chain explanations while preserving keyboard position.
- `scripts/invariants.acceptance.mjs` holds every page to the same rules in both languages, at
  phone, tablet and desktop sizes and on both sides of every breakpoint: nothing is cut off,
  covered or outside the window, targets are large enough, the main action is on the first
  screen, a row never needs more lines when it gets wider, and Escape and focus lead back.
  A deliberate exception stands in `EXCEPTIONS` with its reason (`docs/guards.md`).
- Accent labels use dark ink on orange in dark mode and white on graphite in
  light mode. Changing the theme updates Panorama and all learning views and survives
  a reload where storage is available (`App.jsx`, `scripts/panorama.acceptance.mjs`).

- `src/__tests__/designTokens.test.js` fails on any color literal (hex,
  `rgb()`, `hsl()`) outside `src/styles/tokens.css`.
- The browser acceptance (`npm run test:browser`) writes the reference views
  `view-workbench-*` and `view-tampered-*` at 1512 × 860 and 390 px in both
  themes; CI uploads them as the `screenshots` artifact for review. Chain
  content is random per run, so they are compared by eye, not pixel by pixel.

## Deviations

- Compact controls, embedded block displays, transaction details and dense tables
  still use local sizes below the shared type roles. Check legibility, focus and
  target spacing in context; the token guard checks color literals, not these properties.
- The workshop prototype started the right column under the third visible tile
  and gave the Next block card a notch pointing at the candidate; both are not
  built, because the chain band shows a varying number of tiles.

## Findings: product before the redesign (2026-10-27, commit 284c54e)

The finding the redesign answered. Inventory of `web/src` at the time:

| Finding | Measured |
|---|---|
| No leading step: the header has seven text buttons of equal weight | `App.jsx` header |
| Three equal columns compete; the learning goal is not guided | `App.jsx` main layout |
| Emoji used as icons | 68 in 12 components |
| Visual tokens drift | 25 distinct `font-size`, 45 distinct hex colors, 12 distinct `border-radius`, 30 `box-shadow` declarations |
| Design language borrowed from SAP Fiori, not the product's own | 363 `sap` references in `index.css` |
| Hashes dominate cards without explaining what to look at | block cards |

## Verification

Review changed views at 1512 × 860 dark and light, 390 × 664, 320 × 700,
1366 × 657 and 2560 × 1310, and by keyboard. Check page and local overflow,
focus return, the leading action and any error path. Run `npm run check`,
`npm run test:browser` (includes `scripts/design.acceptance.mjs`),
`npm run test:webkit` and `npm run test:quality` in `web/`. For copy also run
`npm run build` then `npm run test:languages`. Compare actual screenshots;
the automated suites sample states, not every combination or assistive technology.

## How design is made

1. **Finding.** A target picture answers a measured finding or Mirko's
   impression at a named place, not taste alone.
2. **Direction.** Workshop rounds in `studies/<workshop>/round-N/`: tile 0
   is the current product, tiles 1–8 are variants or states. Mirko
   prioritizes; the next round narrows.
3. **Target picture and prototype.** The decision lands here, marked as
   target picture, with its prototype in the study.
4. **Review at the prototype.** The lead checks it at the reference size,
   light and dark, at 390 px and at the size extremes.
5. **Rebuild** in steps, one PR per step, each with before and after
   screenshots of the reference views.
6. **Close.** The last PR removes the markers and the prototype.

## Panorama

`/`, `#/` and the existing `#/panorama` bookmark open the same simulator.
`App.jsx` retains `workbench` as the internal mission and analytics ID. In free
play the welcome pairs “Who will mine the next block?” and a full-width name
field with the last sealed block, its display and a sample of its stored hash.
Use a two-column spread up to 1100 px. On phones the block sits below the
headline when height permits. On a short phone in landscape, place the
explanation beside the name and actions when both columns fit
(`Welcome.css`, [narrow-screen checks](#narrow-screen-checks)).
The name label says it is public. Close and Explore first both dismiss
without mining. In the separate name dialog only Done changes the active name;
Escape and Close discard even a valid draft. In Explain mode the name, network
and target give hints instead of opening their controls. Keep the target and
Done clear of the bubble (`scripts/panorama.acceptance.mjs`). One text line below the
actions leads newcomers straight to the Basics course, like "Bitcoin is new to me"
(Mirko, 2026-12-29); the filled button stays **Mine block**. The Starting point
question itself stays in the menu, not on the welcome (`AppStart.test.jsx`). Tight
windows drop the duration before anything scrolls (`Welcome.css`, checked by
`scripts/viewports.acceptance.mjs`). Keep the story as short as it is: in small windows one more
line makes the welcome scroll. The window opens together with its content, never empty, and
reading starts at the question: the heading takes the focus, not the close button
(`Panorama.jsx`, `late-moves` in `scripts/invariants.moves.mjs`). The welcome ends its toolbar with
language, theme and close. Panorama keeps the name in an accent pill, followed by
settings, restart, sound, theme, language and more, with Explain on touch screens
(`Panorama.jsx`, `TopBar.jsx`, `Welcome.jsx`). These actions share the close disc.
`ThemeButton.jsx` fills exactly half the circle without stroking the diameter.
Check alignment in `scripts/panorama.acceptance.mjs`; review the glyphs in both themes.
The theme switch changes the whole desk. A first visit starts dark, also on a device set to
light (Mirko, 2026-12-29; `App.jsx`, `AppStart.test.jsx`); lesson pages, the privacy page and the
page for a missing address follow the device. On a phone the bar of the browser continues the top
bar in both themes (`lib/showTheme.js`), and the home screen shows the orange logo on the dark ground
(`scripts/touch-icon.mjs`, `sharePreview.test.js`). Auto-mining keeps running in a hidden tab (Mirko, 2026-12-29). Don’t show again
persists locally; the menu can reopen it. Nothing mines on arrival. Check
`AppStart.test.jsx`, `scripts/acceptance.mjs` and `scripts/quality.acceptance.mjs`.
At desktop widths the chain spans the race, mempool and wallets, in that order.
On a find, the seal turns once from 180° to its resting angle as it lands.
Neither the slide nor the end of the highlight turns it again (`BlockAssembly.css`).
In free play, a hot rim lands at 545 ms and cools around the stored fingerprint.
The gold sparks cycle by block height: above the seal on #1, a wide left fan
on #2, a high right arc on #3, then repeat. Three bright filings lead the eye;
the seal, timing, pressure wave and glowing rim stay the same. Tapered trails
and glints follow the filings over the lid, lower case and nearby edges; no
particles fly into the ticker (`forge.css`, `forge.js`, `forgeSparks.js`,
`forgeBrush.js`, `sparkReflections.js`). Check the cycle in `forge.test.js`
and review the three strikes together in both themes. If the effects
chunk is late, keep the CSS landing rather than starting another one.
Hover, keyboard focus, explicit selection and the enlarged model share the
same orange halo. It fades over 1.2 s after release (`BlockAssembly.css`).
Light actions follow the slate lid, with white text on the filled action
(`src/styles/tokens.css`, `NextBlockCard.css`). Check the strike, trails,
selection, afterglow and slate in `scripts/panorama.acceptance.mjs`.

**Block detail type.** The full inspector uses its own reading column, not the
inline lesson card. Below 1000 CSS px of column width, labels, full hashes and
header bytes use 15 px, main values 18 px and figures 20 px. At 1000 px and up
these step together to 18, 20 and 24 px. Up to 690 px, figures use the 18 px
body role to make room for the time. The block title stays 24 px; Transactions
and the byte header are peers at 20 px. Stack labels when needed, wrap all 64
digits, and keep the housing visible beside the scrolling details on desktop.
On phones scroll the entire dialog. See `Panorama.css`, `InspectorDetails.css`
and `SelectedBlockCard.jsx`; resize the open dialog in `scripts/panorama.acceptance.mjs`
and check both languages and themes in `scripts/languages.acceptance.mjs`.

**Opening and closing a block.** Zoom a copy from its visible tile or list
miniature once the panel has its contents. Turn the inspector seal half a turn.
Closing early reverses from the current size, position and angle. Network blocks
share the return path. Skip the flight if the source is out of view
(`BlockInspector.jsx`, `Panorama.jsx`, `useBlockZoom.js`, `lessons/NetworkBlocks.jsx`).
On phones the inspector gives the box up to 282 px and keeps the display text
at least 11 px, even if the data below
needs more scrolling (`src/components/workbench/Panorama.css`; check 320 and
390 px in `scripts/panorama.acceptance.mjs`). Reduced motion keeps the same
information without moving the housing, sparks or seal.

**Entering Panorama.** Mining, Explore first and dismissing Welcome all
release the block shown in the dialog. Start mining only on Mine, in the
same click. On a short screen the housing emerges as the panel fades.
Measure after the usage notice moves. Keep the seal still. A warm arc
pulls Genesis into its visible tile through a blue ring, with a brief
spark on contact (536 ms, gone by 860 ms). When resuming, shrink the
last sealed block through the ring toward the start of the chain, left
in the band or down the phone list. Never jump back to Genesis, hide a
recent tile or mark a new find. A fast find can advance the band during
the flight. Interrupt on user input and skip motion entirely for reduced
motion (`Panorama.jsx`, `Welcome.jsx`, `genesisLanding.js`,
`genesisEnergy.js`). Check both starts and a saved chain in
`scripts/panorama-arrivals.acceptance.mjs`. Review the direction in both
layouts and themes, including when Genesis is outside the rendered window.
On a new chain the [introduction](#introduction) begins once the block has landed.

**Feedback on the desk.** Chain details expand to their contents, moving the
cards below with them (`Workbench.jsx`, `ChainBand.css`). A successful manual
payment folds the form and briefly highlights its own row in fee order
(`MempoolCard.jsx`, `moves/payment.js`). Confirmation is a separate event.
Carry a visible wallet initial into the title (`WalletsCard.jsx`,
`ParticipantDetailsModal.jsx`). Return focus when miner details close. Only an
inert copy slides away (`MinerDetails.jsx`, `drawerMotion.js`). Draw the check
once for a new pick (`NextBlockCard.jsx`). Reduced motion uses the same final
states immediately. Check these actions, keyboard focus and interrupted zooms
in `scripts/panorama-motion.acceptance.mjs` in Chromium and WebKit. Review
timing, color and the return to three columns visually.

A pending payment carries its amount into the receipt, revealing the extra
decimal places on arrival (`receiptMotion.js`). Changing the fee rate lights
the fee before the change. Stopping tracking releases the marker and keeps
the same row in sight as the hint replaces the banner (`moves/payment.js`).
Only successful creation sends an initial to the matching wallet or miner.
Reveal the new lane and echo the color on its wallet if visible
(`moves/creation.js`). Switching miners changes the header and body in place.
Missions widen the rail or rise from the phone bar (`railMotion.js`,
`MissionRail.jsx`). The menu unfolds from More. Settings enters separately
(`TopBar.jsx`, `SettingsDialog.jsx`). Leave actions available throughout.
Check these transitions with and without motion in
`scripts/panorama-arrivals.acceptance.mjs` and review the landings in both themes.

In free play the Target pill highlights the leading zeros. For an adjusted
target it also shows the following digits up to position eight
(`TargetInspector.test.jsx`). Hover or focus shows all 64 digits with a
neutral suffix and explains comparison. A click
or tap keeps the explanation open until Escape or a press outside. The pill changes
nothing: challenges are chosen in Settings. Mining and repair lock the choice.
Manual lowering still requires confirmation after a find
(`NextBlockCard.jsx`, `TargetInspector.jsx`, `TargetInspector.css`, `SettingsDialog.jsx`;
check `scripts/panorama.acceptance.mjs`).

In free play both Auto settings start selected for an idle visit. The optional
Step by step setting, missions and the tour start with repeats off and keep the
selected block in view below the same three cards for inspection, edits and
repair (`Workbench.jsx`, `Panorama.jsx`, `scripts/mining-feedback.acceptance.mjs`,
`scripts/tour.acceptance.mjs`). The first search needs a
deliberate start. The first unfunded block contains just its reward. During a
search the moving light crosses one segment per target zero. The sealed strip
counts the actual leading zeros in the stored hash. A find appears immediately
in the ticker. Only verified leaderboard data supplies a rank.

At rest the segments breathe as one over 5.8 seconds, independently per block
(`BlockAssembly.jsx`, `BlockAssembly.css`, `useIdleLight.js`). The stored print
stays visible under an outward ripple or a warm rim with three glints (`IdleSeal.jsx`).
Vary spacing and order, never more than two alike in a row. Review the rhythm
and the handoff to hover, focus and selection visually. No idle light on the
open candidate, during a find or with reduced motion (`scripts/panorama.acceptance.mjs`).

Payment trails start at the mined rows on acceptance. A tapered light ribbon
and two layers of glowing sparks follow the same route, orange for the reward
and sender-coloured for payments (`spark.js`, `walletTrail.js`, `emberBrush.js`;
check `scripts/mining-feedback.acceptance.mjs`). Each spark has a white-hot core
and a coloured halo and cools as it falls behind. The flight lights the cards
below it: a bright spot under the head, small spots under single sparks, a flash
on arrival and a path that glows on, from orange to red, for up to 2.2 s.
Dark ground, hairlines and text brighten; avatars and the main action keep their
colour, because it identifies a wallet. The light theme gets a warm tint instead.
The cards stay unlit without hardware WebGL 2 (`emberLights.js`, `floorLight.js`).
Check the lights in `emberLights.test.js`; review the flight across the whole desk
in both themes. The rows stay visible
for about 400 ms after the last arrival. New and waiting payments remain in the
live ledger through that transition. Replay is a visual action only.
