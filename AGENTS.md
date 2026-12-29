# proofofwork.fyi: agent instructions

Public repository. Keep secrets, private infrastructure details and personal data
out of code, commits, issues and PRs.

## Read first

- Domain terms: `CONTEXT.md`. Decisions: `docs/adr/`.
- Any visible change: `web/DESIGN.md`. UI text (English and German): `web/README.md`.
- Server or release: `deploy/lab/README.md`.

## Boundaries

- `web/` is the app, `server/` the leaderboard API, `shared/` the block format and
  proof rules both use. Do not copy a rule from `shared/`.
- Root `main.js`, `blockchain.js` and `config.js` are the historical terminal version.
- Every mined block counts on the leaderboard (ADR 0003). Do not add a minimum difficulty.
- `npm ci` in the root changes tracked files in `node_modules/`. Never commit them.

## Verify

- Web: `npm --prefix web run check`. For visible changes also `test:browser` and
  `test:webkit`; for text changes `build`, then `test:languages`.
- Server: `npm --prefix server test`. For `shared/`, run the server and web checks.
- Workflows, releases, dependencies and documents: `node .github/scripts/check-repo.mjs`.
- After a bug, add a guard for its kind, not only a test of the one place: `docs/guards.md`.
- If tests time out on a busy machine, retry with
  `npm --prefix web test -- --maxWorkers=4` before calling it a regression.
- Never mine on the live site: every block lands on the real leaderboard.

## Merge and release

- The default branch is `master`. Use merge commits.
- Before merging, the branch must contain the current `origin/master` and CI must be
  green on that head. GitHub enforces this for everyone, except for the checks that also
  look outside this repository (`docs/guards.md`, "Before a merge"): read those yourself.
- The startup CSS has little room left (limits in `web/scripts/check-bundle.mjs`).
  A pull request has to leave a reserve, so that the next one still fits beside it.
- A merge that touches `web/` or `shared/` publishes the website <!-- describes .github/workflows/web.yml deploy e3a6cb14 -->.
  An older run started again publishes nothing. If a release is broken for visitors:
  `gh workflow run rollback.yml`, then revert the merge at once
  (`README.md`, "Hosting on Cloudflare").
  Server changes only produce a release candidate; the live API needs a separate host
  update <!-- describes .github/workflows/server.yml publish 9ef06c71 -->.
- `npm --prefix web run deploy:production` publishes directly. Run it only when explicitly asked.
