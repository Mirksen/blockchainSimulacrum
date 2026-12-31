# Proof of Work web app

See the [project README](../README.md) for local setup, simulation behavior, checks and Cloudflare deployment.

From this directory: `npm ci`, then `npm run dev`. Run `npm run check` before release and `npm run deploy:check` to validate the production package without publishing it.

## English and German

The language button shows the language you can switch **to**. `?lang=de` or `?lang=en` before the hash overrides `proofofwork-language`, then the browser preference applies (German for `de` and `de-*`, otherwise English). Storage is optional. Standalone lessons use the language of their path, including when opened from a shared link. Their switch changes the URL and the exercise props without restarting the experiment.

The simulator uses English source messages and a separate, on-demand German chunk. `src/i18n.js` publishes a new language only when the catalog is ready. `App` subscribes once; independently memoized components that render copy should also call `useLanguage()`. Do not key the app, a form, or a list item by its translated text. Keep IDs, submitted values, errors, mining results and mission progression language independent. Format them at render time. In particular, never translate the bytes of a transaction or hash input.

- Write `t('Mine block #{height}', { height })` and add `"Mine block #{height}": "Block #{height} finden"` to the appropriate file in `src/i18n/de/`. Use complete sentences and named slots; a slot may contain a React element. A key belongs to one catalog only.
- Resolve labels in render functions, getters or hint factories, not in top-level expressions or React state. For counts, translate the singular and plural separately. Use `locale()` for display numbers, not stored values.
- `npm run check:languages` checks the source, catalogs, interpolation and lesson parity. `npm run build && npm run test:languages` checks rendered text, hints, accessible labels, language switching and layout in Chrome in both themes and viewport sizes, with pool and telemetry requests isolated. Both checks are part of the web workflow.

## Decision labs

Open a pending payment in Panorama to follow it into a block. You can predict whether the next block will include it. The marker and prediction last for this visit. A matching accepted block keeps the original selection reasons. When the proposal differs, only the observed outcome is shown.

The fee exercise at `/lessons/fee-boost/` and `/de/lessons/fee-boost/` uses the same block selection function with a fixed set of payments. Compare the bids for Y and try using different coins. Copy exercise link shares a fresh round in the current language. It is separate from the four scored predictions in the classroom.

Run `npm run dev`, then open `/lessons/` or `/de/lessons/`. Static HTML and live exercises share `src/lessons/catalog.js`. `scripts/lesson-pages.mjs` handles both dev paths and production HTML, including reciprocal language links and a sitemap. The second Vite build (`vite.lessons.js`) adds these documents to the simulator build without changing its four-file release manifest. Run `npm run build` rather than `vite build` alone. `node scripts/quality.acceptance.mjs` checks both builds, all lesson routes, keyboard predictions, scoring, video metadata, responsive layouts, accessibility and isolation.

Choose **Network** in Panorama's chain header to try a split and reunion. Press **Play** or start from Genesis with **Free play**. Open a block in a node's local chain or its side blocks to see which nodes know it and where its payment ended up. The lid marks the miner's position, not a proof of work. Opening Network pauses mining without changing your ledger. Close the dialog to return; reopening it on the same desk retains the model and its clock, paused. The model never reads or writes your wallets or chain.

After a prediction on the fee or fork page, **Play network** runs a separate, interactive split. At 9 s, A and B have found competing blocks. Compare the third find at A versus B, or seek to a point and intervene. **Try free play** uses the question's setup instead. Select a node to mine, isolate it or send a payment. Play advances the queued messages; a manual delivery brings one forward. A delay change restarts that link and recalculates the scheduled inputs. Other interventions replace subsequent inputs. Compare before editing to keep the original alongside the variant. Both use the same clock, holding the earlier finish at its final state. Restarting or leaving the lesson discards the runs.

`src/lessons/network.js` owns the shared equal-work rules; `networkTime.js` adds a deterministic scheduler in tenths of a model second. Each pair shares one bidirectional lane. A cut suspends traffic and reconnection restarts the held snapshots in order. This models neither Bitcoin's wire protocol nor measured latencies. All payments are independent and eligible, including those learned from side blocks; real mempool admission and reorg processing involve additional checks.

After changing a network trace or its visible text, regenerate the silent walk-throughs from a local build with `node scripts/lesson-clips.mjs <empty-output-directory>` (Chrome and ffmpeg with libx264 required). Review the clips and replace the four files under `public/clips/` together. The written steps beside each video are the same captions used by the interactive trace.

## Diagram playback and ticker

**Show sequence** revisits a Chain lab diagram without changing results, answers or progress. With reduced motion it jumps straight to the result. **Hide ticker** keeps the leaderboard link and your own finds visible. The preference uses `proofofwork-ticker-hidden` in localStorage. If storage is unavailable, the choice lasts until reload.

## Optional missions and storage

The site opens Panorama. On a new chain, **See the introduction** starts a
walk through two blocks. The first card waits until you choose to mine.
**Mine block** starts the search immediately. On the final card choose
**Stay paused** or **Keep mining**. The introduction preserves your Auto-mine
setting. Replay it from **Follow two blocks** in the menu. **Find your way
around** shows the parts of the simulator. **One block at a time** turns
automatic repeats off and shows block details below the cards.

**Choose a starting point** (`#/start`) offers three ways in. **Bitcoin is new
to me** and **I know what a hash is** open Basics with missions. **Just let
me play** opens Panorama with missions collapsed. If the first welcome is
still due, **Go straight to free play** skips the introduction. Its link
lets you opt in instead. The card previews which mission you would start
with. You can change your answer later and keep completed missions. The fee
question opens a standalone experiment in the current language. **Resume
Basics** takes precedence when a course is in progress.

Collapse the desktop rail or use **Hide missions** on smaller screens to
practice without earning course credit. In free play, **Missions** previews
the course. Its action names the destination, for example **Go to Basics**.
If you have text in Hash lab, the preview warns that switching will discard
it. Close the preview to keep the draft. Once in the course, **Show me**
points to the relevant control.

The browser stores the visibility choice (`proofofwork-rail-collapsed`), the starting
point (`proofofwork-start`), welcome dismissal (`proofofwork-panorama-intro`), the introduction already seen (`proofofwork-introduction-seen`), light theme (`proofofwork-light`), step preference (`proofofwork-step-by-step`), a coin name chosen in Settings (`proofofwork-coin-name`) and mission progress (`proofofwork-missions`) in
localStorage. Opening or hiding missions does not erase progress. Completed missions
survive a reload; unfinished hash/chain-lab steps restart because the experiments'
state is temporary. These values are
local to this browser and site: clearing site data or using another browser/device
does not recover them. If storage is blocked, controls still work for the current
visit, but the choice and progress cannot survive a reload.

The public miner name starts generated, can be changed from the welcome or the chain title and is
remembered separately as `proofofwork-pool-name`. On your own profile, editing that
name creates a draft. **Start mining** uses it once the server accepts it.
Cancel or Escape keeps your previous name. The leaderboard server stores
each name's best block per round in SQLite.
Names are not unique: people using the same name share a leaderboard entry.
The name is not a login or a protected account, and it does not identify or sync
mission progress. Simulated wallets are separate from both.

## Demo wallet recovery

Each participant receives a new English [BIP39](https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki) phrase: 128 bits from the browser's cryptographic random-number generator, encoded as 12 words with a checksum from the complete 2,048-word list. Missing secure randomness fails rather than falling back to `Math.random`.

Both creation and recovery require Web Crypto (`crypto.getRandomValues`): the BIP32 library also uses secure randomness for scalar-multiplication blinding. This protection does not change the deterministic key. Neither operation has an insecure fallback.

The phrase is converted to a BIP39 seed with an **empty passphrase**, then [BIP32](https://github.com/bitcoin/bips/blob/master/bip-0032.mediawiki) derives the secp256k1 key at **`m/44'/0'/0'/0/0`** using `@scure/bip39` and `@scure/bip32`. Wallets use the compressed public key and pay to its mainnet-format P2PKH address.

`Participant.fromSeedPhrase(name, phrase, isMiner = false)` restores the same private/public key pair in memory. Recovery accepts valid English BIP39 phrases of 12, 15, 18, 21 or 24 words; it applies Unicode NFKD, trims surrounding whitespace and collapses whitespace between words. Unknown words, incorrect checksums, wrong word counts, uppercase words and non-string input are rejected. Names and miner settings do not affect key derivation. Additional BIP39 passphrases are not supported.

The participant details' **Verify recovery** button derives a fresh in-memory key from its displayed phrase and compares its public key with the current participant. This leaves the participant, settings and ledger unchanged. It is a recovery demonstration, not a wallet-import flow.

Phrases and private keys are never sent to telemetry or the leaderboard. The phrases are saved with the simulator chain in this browser (`localStorage`, key `proofofwork-chain`; a chain beyond 2,000,000 characters in the IndexedDB database of the same name), so a reload restores participants and history. **Restart chain** replaces both; a phrase alone recovers the key, not that history. Old decorative demo words cannot recover old keys. Use this application only for simulation, never with real funds or a real wallet's recovery phrase.

A release removes the code parts of the version before it. A tab that was open meanwhile notices this when it loads a part on demand: `src/lib/staleTab.js` asks the server for its version and reloads once if it is newer. Without a newer version the error screen appears and the error is reported.
