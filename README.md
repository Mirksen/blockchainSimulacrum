# proofofwork.fyi

An interactive blockchain learning experiment, originally built for CS50 in 2021. Mine blocks, race two miners, send simulated coins, change the difficulty or halving interval, and tamper with a transaction to see integrity checks fail. Mining runs in your browser; an optional mining pool lets visitors compare verified work on a shared leaderboard.

Transactions are real legacy Bitcoin transactions with inputs, outputs, scripts and signatures, spent from a UTXO set, but this is a teaching model, not a Bitcoin wallet or network client. Coins have no monetary value. Each participant's BIP39 recovery phrase deterministically derives its demo key through BIP32; the phrase restores the key, not the simulated ledger. Never use these demo keys or phrases for real funds. The simulator chain is saved in this browser (`localStorage`, key `proofofwork-chain`): blocks, mempool, participants with their demo recovery phrases, open edits and the chain settings. A reload continues where you were, after checking the saved chain by the same rules as a live one; a save from another genesis, a damaged one or an unedited chain that no longer validates is dropped. **Reset** starts a new chain and replaces the save. The saved ledger and demo recovery phrases stay in this browser. Public leaderboard submissions and optional usage reports are separate (see below). See [demo wallet recovery](web/README.md#demo-wallet-recovery) for the recovery API and derivation details.

## Predict, try, explain

[Bitcoin experiments](https://proofofwork.fyi/lessons/) · [Bitcoin-Experimente auf Deutsch](https://proofofwork.fyi/de/lessons/)

Try [fees](https://proofofwork.fyi/lessons/fees/), [competing blocks](https://proofofwork.fyi/lessons/fork/), [mining power](https://proofofwork.fyi/lessons/power/) or [halving](https://proofofwork.fyi/lessons/halving/). Change which of three computers mines or receives a message next. The network is a local model with symbolic blocks of equal work, not a live network. The simulator, its twenty missions <!-- = web/src/lib/missions.js, count: chapter: ' --> and these pages are available in English and German.

The [challenge](https://proofofwork.fyi/lessons/challenge/) gives everyone the same four predictions. A [classroom view](https://proofofwork.fyi/lessons/classroom/) tallies reported answers without accounts. These independent pages do not load analytics, publish proofs, or persist work. Reloading or switching language restarts the exercise. See the [teacher guide](docs/classroom.md).

## Run locally

Use Node.js 22.22.2+, 24.15+ or 26+ and npm. The web app is React and Vite.

```sh
npm --prefix web ci
npm --prefix web run dev
```

[Panorama](https://proofofwork.fyi/) opens with a welcome. You can keep the generated miner name or change it. On a new chain, choose **See the introduction** to look around before mining, or **Mine block** to start the race. After two blocks, choose **Stay paused** or **Keep mining**. The menu offers **Follow two blocks** to replay the introduction and **Find your way around** to locate the controls. Use the two Auto controls to repeat mining and payments.

For a manual exercise, choose **One block at a time** in the menu and **Start demo** to mine the initial coins and distribute them. Create a transfer in **New transaction**, then choose **Mine block**. Block space is limited like Bitcoin's, scaled down: a block holds at most 1,600 bytes, about five transfers besides its header and coinbase. Each transfer pays a fee rate you choose (1, 5 or 20 satoshis per byte); the simulator compares fee per byte including pending ancestors. A high-fee child can bring its parent into the block, before the child. Payments that do not fit wait. The Mempool card shows the next block's room and why each waiting transfer waits. **Auto-mine** repeats the experiment; **Pause** cancels the active attempt. **Reset** creates fresh wallets and a new genesis block while retaining experiment settings.

Open **Settings** to change difficulty, the coin's display name, target block time or the halving interval. Changes affect future blocks, except that lowering the difficulty by hand starts a new chain after a warning, to keep previous work separate from the easier setting. Do not rank competing valid histories by length alone: compare accumulated target work. Difficulty adapts every ten mined blocks. You choose difficulty in leading hexadecimal zeros, so each additional zero makes a successful hash about sixteen times less likely; every block stores it as Bitcoin's compact `bits`.

Open **Hash lab** and try to get a hash starting with zero. Until the first match, each different nonempty text counts once, including what you type along the way. Try a word followed by a number and press **Number +1** to change just that number. The first match reveals your proof and lets the computer try more numbers.

In **Block header** the number you can change is called the nonce. **Nonce +1** tries one value. **Find a nonce** checks up to 50,000 candidates for a hash with one to three leading zeros. The lab uses an 80-byte Bitcoin header in which the message stands in for the transactions. Switching tabs keeps the two experiments separate. Leaving the lab discards both drafts. Your chain and wallets stay unchanged.

Choose **Chain lab** to experiment with three linked text blocks. Change Block 1's data: its stored hash stays unchanged, while the recomputed fingerprint reveals the edit. Later blocks can still pass their own checks while depending on an invalid earlier block. Re-mine each affected block in order to adopt the preceding stored hash and find a new nonce with one leading hex zero. Repairing one block leaves its successors untouched, so their links need attention next. Each search starts at zero, checks at most 50,000 candidates and can be stopped. Edits, reset and close cancel pending searches; only a successful search replaces a stored block. This isolated demonstration has no signatures, balances or network consensus and never changes the simulator. Choose **Competing branches** inside Chain lab to explore two valid histories. **Competition** starts tied; **Rewrite history** starts an altered toy payment two blocks behind. Allocate nominal hash power, mine one block or run up to twelve new blocks, and observe which history this local model selects. Only strictly more accumulated target work switches branches; a tie keeps the current selection. Stop, power changes, reset and leaving the experiment cancel unfinished work. Each block has the same target and contributes 16 expected-work units, regardless of observed attempts or extra hash zeros. Editing payment text does not forge a signature. Choose **Prove a payment** to check one transaction the way a light client does: with the block header and one sibling hash per Merkle tree level, not the whole block. Pick a block of 4, 16, 256 or 4,096 toy payments and a transaction; the view hashes the path level by level up to the root and compares it with the header's Merkle root, so 4,096 transactions need only 12 hashes. Edit the payment text or a sibling hash and the proof fails at a named level; Reset example restores it. Choose **Double spend** to race an attacker who secretly mines a history without your payment: pick the attacker's hash share (10, 25 or 40 %) and how many confirmations the merchant waits (0, 1, 2, 3 or 6), then run one attempt or a hundred. Each block goes to the attacker with the chance of its share; nothing is hashed. The table compares how often the payment was reversed with the model estimate for an attacker who never gives up (here the attacker gives up 20 blocks behind). Choose **Sign a payment** to sign a payment text with Alice's or Bob's private key (ECDSA on secp256k1 over its SHA-256) and check it with a public key: a changed amount or a signature from the other key fails. The keys are created in the browser for this experiment and never leave it.

Open **Missions** for twenty guided experiments <!-- = web/src/lib/missions.js, count: chapter: ' --> in four chapters (Basics, Proof of work, The simulator, Going deeper), from a coin that can be copied to fee packages, Merkle proofs, double spends, signatures and signed-payment tampering. [Starting point](https://proofofwork.fyi/#/start) lets you skip the Basics scenes you already know. Predict if you like, try the instrument, then apply the idea to a different case. A wrong forecast never blocks exploration. A wrong final answer explains what to check and lets you retry. See the [walkthrough, model limits and primary sources](docs/learning-path.md). Progress stays in this browser. Opening or hiding missions within the page retains earlier missions’ active steps. An unfinished Merkle proof restarts when its experiment is left or guidance is hidden, because its local proof inputs are discarded. Reloading preserves completed missions and pending questions. An unfinished experiment restarts at its first step: the labs start fresh, and its evidence has to come from this visit even though the simulator chain is restored. Progress saved before the Basics course existed keeps its completed missions and rewards; the Basics scenes before them count as skipped. Free play remains available with missions collapsed.

Under **Choose a starting point**, **Try a question** opens a short experiment directly. The fees question opens a pair of waiting payments in your language. When you can resume Basics, the next scene takes its place. **Just let me play** previews your next open mission. In free play, expand **Missions** to see where the course would take you. Closing the preview keeps your current experiment. Free practice in Basics earns no course credit. Use **Copy link** to share a Basics scene or a Chain lab example. Links include the exercise ID. Answers, proofs from Panorama and saved progress stay local.

[Would you ship an unconfirmed order?](https://proofofwork.fyi/#/chain-lab/confirmations) Pick a shipping time and compare two samples of 100 simulated orders with the same attacker share. The outcome varies from run to run. The separate manual controls still let you change the settings.

For a classroom exercise, open [Which seals need replacing?](https://proofofwork.fyi/#/page-challenge) directly or follow the link in **Sealed pages**. Predict the effect of changing the middle page, then compare your explanation with the checks. [Teaching notes](docs/classroom.md) include the answer and a first-visit observation guide. **Chain lab → Two nodes** lets you deliver the same competing blocks in opposite orders and see when both computers choose the same tip; before each delivery you predict which tip a node will select.

## How mining works here

Every hash attempt, in the simulator and in all labs, goes through one search module (`web/src/lib/powSearch.js`). In the browser it runs in a Web Worker, so the page stays responsive while miners race. Every block is an 80-byte Bitcoin header hashed with double SHA-256, so any Bitcoin tool can recompute it; the block details show those bytes. The first 64 bytes are absorbed into SHA-256 once (the midstate); each attempt only hashes the rest with the nonce, then hashes the digest again. Blocks commit to their transactions through a Merkle root, like Bitcoin's block header: change one transaction and the recomputed root, and with it the block hash, no longer match. Why the work stays in your browser, and when a server is used instead, is recorded in [ADR 0001](docs/adr/0001-proof-of-work-runs-in-the-browser.md); the domain terms are in [CONTEXT.md](CONTEXT.md).

## Leaderboard

The leaderboard is shared by every visitor. You start with a generated name from Bitcoin's history, like `Not-Satoshi-4`; type your own in the glowing field at the top of the **Next block** card. Every block your browser mines carries that name in its coinbase, whichever simulated miner wins the race, and goes to the leaderboard. The coinbase also commits to the genesis hash, a recent Bitcoin block and your name, and the block header commits to the coinbase, so the work cannot be mined in advance, reused or credited to another name. The server re-checks the 80-byte header of every block; changed browser code cannot fake work. The smallest hash ranks highest, and **Verify** recomputes any entry in your browser. Faster hardware counts too: that is proof of work. On the **Leaderboard** tab your browser can also keep searching on its own, always for one more zero. Only the chosen name and each name's best block per round are stored; there are no accounts. Choose a name on the board to open its profile: its rank in the last 144 blocks and all time, and every round it has a block in, each with **Verify**. The profile totals and best hash cover all retained rounds, even when only the newest 200 are listed; each round also shows its rank. **Your personal bests** opens the current name directly. **Finished rounds** lists up to 20 recent Bitcoin rounds outside the 144-block window, with the best retained visible name, hash and block count. Totals and winners describe retained entries: weak entries can be evicted by the existing 20,000-row cap. **Share best find** uses the browser share sheet, with text-and-link copying as a fallback; cancellation posts nothing. Names are shared public labels, not accounts. The profile has its own link (`#/pool/<name>`, **Copy link**) to share. If the server is unavailable the simulator keeps working. See [ADR 0003](docs/adr/0003-every-block-counts-on-the-leaderboard.md).

Public names pass a moderation check: the server folds a name (case, accents, ß, digit look-alikes, separators) and refuses it if it contains a blocked term or equals a reserved one; an operator can hide a name later. The blocked terms in `server/data/blocked-names.txt` come from the English and German lists of [List of Dirty, Naughty, Obscene, and Otherwise Bad Words](https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words) by the LDNOOBW contributors, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); this project adds German umlaut spellings when it loads them.

The server lives in `server/` (Node 24, no runtime dependencies, SQLite). `deploy/lab/` builds it into one image and declares a release; a merge to `master` only publishes a checked release candidate, and the live API changes with a separate host update <!-- describes .github/workflows/server.yml publish d9bb5c43 -->; see `deploy/lab/README.md`.

## Verify

```sh
npm --prefix web run check
npm --prefix web run deploy:check
npm --prefix web run test:browser
npm --prefix web run test:webkit
npm --prefix web run preview
npm --prefix server test
```

The tests cover real mainnet transactions and Bitcoin Core signature hashes, invalid transaction values and pending balances, double spends, tampering, the Merkle root against real Bitcoin blocks, block acceptance, the search module (midstate digests, weighted races, stop and limits), wallet initialization, concurrent starts, stopped halving attempts, reset, setting changes and demo distribution. Browser and server hashing are pinned to the same vectors in `shared/block-proof-vectors.json`. The server tests cover forged, expired, duplicate and tampered shares, rate limits and CORS. `test:browser` needs Google Chrome. It starts and stops a local preview, exercises the complete demo/transfer/tamper/reset flow and checks five viewport widths. Set `BASE_URL` to check an already running site instead; screenshots go to the OS temporary directory (override with `SCREENSHOT_DIR`). `test:webkit` checks layout in WebKit, the engine of Safari on iPhone, which Chrome does not show (run `npx playwright install webkit` once).

The deployment check builds the public files and runs a Cloudflare dry run; it does not publish anything or establish live-domain acceptance.

## Hosting on Cloudflare

[Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/) serves only `web/dist`; these are plain files any static host could serve. The simulator needs no database, application server or visitor accounts. The leaderboard API is served separately at `api.proofofwork.fyi` from the lab release in `deploy/lab/`. Optional analytics uses only a public PostHog project ingestion token. The pinned project Wrangler configuration is in `web/wrangler.jsonc`; use the project scripts rather than a global Wrangler installation. `_headers` supplies a same-origin content policy and basic response headers, `_redirects` leads `/de` and `/en` to the app, and an address without a page gets `404.html`. The app loads no remote fonts or tracking scripts. Usage event requests go only to PostHog EU; visitors can opt out.

The default environment uses a separate Worker, **proofofwork-fyi-preview**, without a custom domain; it exists only after somebody has run `npm --prefix web run deploy`. The explicitly selected `production` environment binds **proofofwork.fyi** to the Worker **proofofwork-fyi** in the configured account.

A merge to `master` that changes the site publishes it automatically: after the web checks pass, the `deploy` job in `.github/workflows/web.yml` makes sure that the site does not already serve a newer commit, builds it, publishes it with Wrangler in two steps, waits after each until the domain serves every file in several rounds and runs the browser acceptance against `https://proofofwork.fyi` (PostHog mocked, pool requests refused) <!-- describes .github/workflows/web.yml deploy e3a6cb14 -->. The first step adds the new files and leaves the pages as they are; the second one changes the pages and keeps the files of the release before it. Cloudflare's servers change one after another, for up to a minute, and in a single step visitors met pages whose scripts were not there yet. The files of the published release come from the cache of GitHub Actions. If it dropped them, after a week without a release, the job says so and publishes in one step. It needs two repository secrets: `CLOUDFLARE_API_TOKEN`, a token limited to this account and the `proofofwork.fyi` zone with Workers Scripts, Workers Routes and Workers Observability edit plus the read permissions Wrangler uses; and `VITE_POSTHOG_PROJECT_TOKEN`, the public ingestion token of the proofofwork.fyi EU project. The live acceptance requires usage sharing to be available, so a build without the token fails.

Running the job of an older commit again therefore publishes nothing. If a release is broken for visitors, go back in two moves:

1. **Roll back the site** in the Actions tab, or `gh workflow run rollback.yml`: `.github/workflows/rollback.yml` lets Cloudflare switch to the release before the current one, which it still has with all its files, and waits until the domain serves it <!-- describes .github/workflows/rollback.yml rollback be39891d -->. That takes about two minutes, and the switch itself comes after half a minute. `-f commit=<full hash>` names another of the last releases, also a later one. Called again, it goes further back and never to a release that was left.
2. Revert the merge on `master` at once. The rollback does not change `master`, so until the revert is merged every other merge publishes the fault again. The revert is checked and published like every other change, which takes about half an hour in all.

A chain that a visitor saved with the newer release stays in the browser, even if the older one cannot read it. Cloudflare lists the last ten versions, two for each release. The leaderboard server is not part of this; see `deploy/lab/README.md`.

For a manual release, verify the authenticated account, existing Worker and domain/DNS bindings first. A browser login and Wrangler authentication are separate. Authenticate through a local OAuth flow or a locally supplied scoped token; never put a token in Git or chat.

```sh
# Authenticated account read, then explicit production release:
npm --prefix web exec -- wrangler whoami
VITE_POSTHOG_PROJECT_TOKEN=<public token> VITE_APP_RELEASE="$(git rev-parse HEAD)" npm --prefix web run deploy:production
```

After publication, verify HTTPS, response headers, asset loading and the Start demo → transfer → mine → tamper → reset flow on the actual domain. A successful upload or local dry run alone does not verify the live site.

## Source layout

- `web/src/lib/tx/`: Bitcoin transactions, scripts, the UTXO rules and the transaction view of the UI.
- `web/src/lib/blockchain.js`: participants, spending, the Merkle root, 80-byte block headers, candidate preparation and block acceptance, integrity checks.
- `web/src/lib/powSearch.js` and `powSearch.worker.js`: the one nonce search (midstate, weighted race, Web Worker adapter).
- `web/src/lib/workbenchSession.js`: the simulator run (miner races, Auto-mine, cancellation, demo setup, saving); `web/src/hooks/useWorkbenchSession.js` subscribes React to it.
- `web/src/components/PoolPanel.jsx`, `web/src/hooks/useMinerIdentity.js`, `web/src/lib/poolProof.js` and `web/src/lib/poolApi.js`: the miner name, block proofs and the leaderboard view.
- `server/`: the leaderboard server; `deploy/lab/`: its image and release declaration; `shared/`: block format and proof vectors used by both sides.
- `web/src/components/HashLab.jsx` and `web/src/lib/hashLab.js`: the isolated hashing experiment.
- `web/src/components/`: wallets, chain explorer, controls and detail dialogs.
- `web/src/__tests__/`: deterministic lifecycle and model regression tests.
- Root `main.js`, `blockchain.js`, `config.js`: historical terminal implementation.

[Original video demonstration](https://youtu.be/sYBxClODaJw)


## Optional PostHog EU analytics

Set `VITE_POSTHOG_PROJECT_TOKEN` in `web/.env.production.local` or the build environment, using the **public ingestion token** from the dedicated proofofwork.fyi EU project. See `web/.env.example`. The build rejects personal/secret key formats. A Vite variable is public client configuration: never put management credentials there. Without configuration, the app still works and usage sharing stays unavailable.

Usage sharing is on by default (opt-out). The first-visit notice links to the privacy policy and offers **OK** and **Opt out**. The setting is also available under **Usage sharing** in the menu. GPC and Do Not Track keep sharing off. The preference is the only analytics value saved locally. The random visit ID lives in memory and rotates on reload or opt-out. Analytics uses no cookies, profiles, replay, autocapture, remote scripts, persisted queue or retries. In-flight requests can finish after navigation. Opt-out aborts pending requests in the active page and prevents new ones. Offline or failed requests are dropped.

The transport uses the [PostHog Capture API](https://posthog.com/docs/api/capture) on the EU host. Events have an ID, a schema version and a timestamp. Automated production builds attach the Git commit as `release`. The app uses a field allowlist in [telemetry.js](web/src/lib/telemetry.js).

| Events | Operation data |
| --- | --- |
| `app_opened`, `view_opened`, `start_chosen` | App start, fixed view key or starting point (`new`, `hash`, `play`, `resume`, `question`). Questions include a fixed view and lesson ID. |
| `welcome_closed` | How the visitor left the welcome dialog: `mine` for its **Mine block** button, `close` for every other way. |
| `lesson_link_opened`, `lesson_link_copied` | Document loads at a recognized lesson (including reloads) and successful link copies. No URLs or clipboard contents. |
| `practice_started`, `practice_completed` | First successful step and success in a free Basics scene using the same rules as guidance. Free practice never changes stored mission progress. |
| `mission_started`, `mission_step_completed`, `mission_skipped`, `mission_completed` | Fixed mission and step keys or the choice that automatically skipped a mission (`reason=route`). A single choice may bypass multiple missions. These are not exits. A start is counted when guidance becomes visible or progress advances. In Basics the matching scene must be open for visible guidance. Count the first completed step per visit and mission separately to measure participation. Saved history creates no completion events. |
| `tour_started`, `tour_ended` | Tour start and fixed end reason |
| `introduction_started`, `introduction_ended` | The introduction began by itself (`auto`) or from the menu (`manual`), and how it ended: `done`, `skip`, `stopped` when no block could be found, `left_view` when the visitor went elsewhere, with the last stop reached. |
| `experiment_opened`, `experiment_action` | Fixed lab/view, action and selected aggregate results such as number of attempts, confirmations or correctness. Guided and free play both count. Text hashing counts the first manual proof per reset and automatic search outcomes. Signature checks count signing and validity changes. Merkle checks count selections and changes in validity during edits. The shipping comparison sends only the fixed action and view/experiment IDs. |
| `demo_started`, `demo_completed`, `demo_failed`, `demo_cancelled` | Difficulty, resulting block count or fixed failure reason |
| `mining_*`, `remine_*` | Start, completion, cancellation or failure. Mode (manual, auto, demo or remine), block height, slow-motion flag, elapsed time, attempts, counts and a fixed reason where applicable. Pair a start and its result by visit ID and `operation_id`. A refusal before a search can have a failure event without a start or operation ID. |
| `transaction_created`, `transaction_rejected` | Source, counts or fixed reason. Automatic refills use `auto`. Historical refills used `random`. Rejections count manual attempts only; before 2026-12-25 they included automatic refills without funds. |
| `difficulty_changed`, `settings_changed` | Difficulty or setting key and typed value. Only the visitor's own changes count; before 2026-12-25 Panorama switching on Auto-mine and Auto-transact counted too. |
| `tamper_applied`, `tamper_undone`, `chain_reset` | Block height, restored edit count or previous block count |
| `leaderboard_request_failed`, `leaderboard_proof_accepted` | Fixed operation, error category and status on failure. Cancellations are excluded. |
| `$exception` | Fixed source, browser error type, generic message and positions in observed production JS assets. The publicly served JS files reference their Vite source maps. |

Wallet keys, seed words, participant names, payment text, query strings, and arbitrary messages are excluded. Mining results are sent at operation boundaries. App starts count document loads and re-enabling sharing. Re-enabling also counts the visible view, experiment and active guidance under the new ID. Exclude events marked `synthetic_probe` from product reporting. Daily active people and journeys across reloads cannot be derived from this data.

The browser check intercepts PostHog requests; it never sends test data to a real dataset. The script builds the site with a synthetic public token and requires the default-on notice, the opt-out and the opt-in path. To run that path locally:

```sh
npm --prefix web run test:browser
```

This produces a test build. Before release, rebuild through the normal production command with the real public project token. Actual acceptance also requires locating a uniquely generated synthetic event in the correct EU project's stored events; a successful capture response alone is insufficient. Authentication and that live evidence remain separate from mock coverage and CI.

The manually dispatched **Production acceptance** workflow checks the fixed public domain from a hosted runner. Supply the checked release source and four asset SHA-256 digests as `release_manifest`, and only the SHA-256 fingerprint of the public ingestion token as `token_fingerprint`. Browser checks and expected headers come from that declared release commit, so newer unpublished features do not change its acceptance criteria. The workflow checks normal TLS, published bytes/headers and the full simulator/hash-lab flow. Explicitly enabling its synthetic probe then sends nine anonymous usage/error events; its artifact contains the exact event IDs for separate stored-data verification. It has no deployment permissions, management credentials or automatic production trigger. Anonymous test events have no person profile; resolve the synthetic error issue after checking it, and do not delete unrelated project data.
