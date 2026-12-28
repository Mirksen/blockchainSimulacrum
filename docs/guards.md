# Guards

Checks that keep a class of past breakages from coming back. They run on every pull request.
Each one describes what always holds and finds its subjects by itself, so a new page, mission,
control or workflow is covered from its first day.

| What | Where | Finds |
|---|---|---|
| Types | `web/tsconfig*.json`, JSDoc in plain JavaScript | Wrong arguments, forgotten cases, coins used as satoshis, zeros used as a target |
| Lint | `web/lint/` | Patterns that broke before: a stale value after `await`, a second home for one rule, text glued together |
| Unit invariants | `web/src/__tests__/invariants/` | Rules of the chain, saving, missions, labs, dialogs and events, tried with generated steps |
| Pages in the browser | `web/scripts/invariants.acceptance.mjs` | Layout, focus, reachability and contrast on every page, in both languages and themes. `presses` uses every control, writes into every field and goes on with what that brings |
| Use of the pages | `web/scripts/invariants.moves.mjs` | What pointer, keys, finger, Back, a new window size and late parts do; one block after the other |
| Repository | `.github/scripts/check-repo.mjs` | Workflows, releases, dependencies and documents |
| Terminal program | `tests/terminal-invariants.test.cjs` | What always holds there, with random steps and a failure at every point |
| Unused code | `web/knip.json` | Exports that only tests use |

## Adding one

Fix the bug, then ask what kind of mistake it was. Take the first line of the table that can see
that kind. A test of the one place that broke is useful, but it does not find the next place.

Show that the guard works: put the old mistake back, see it turn red, take it out again. A guard
that never saw a mistake may look at nothing. For that reason the guards also fail when they find
no subjects.

- **Types.** `tsconfig.strict.json` covers `src/lib`, `src/hooks`, `types`, `shared` and the server.
  Units have their own types: `Coins`, `Satoshis`, `Bits`, `Zeros`, `Seconds`. Convert with the
  functions beside them instead of casting.
- **Lint.** One rule per file in `lint/rules/` or `lint/css/`, with the breakage it stands for in
  its first comment and a test in `lint/__tests__/`. If something may only happen in one place, it
  is a row in `lint/oneHome.js`, not a new rule.
- **Unit invariants.** `world.js`, `mining.js`, `visit.jsx` and `learner.js` build chains, sessions
  and visits. Random steps start from a fixed seed; a failure prints the steps that led to it.
  A test never waits for a fixed time or a single round: `await screen.findBy…`, or with a fake clock
  `await arrived(() => screen.queryBy…)` (`src/__tests__/arrived.js`).
  A file ends only when what it loads on demand has arrived (`src/__tests__/chance.js`), or that code
  runs on a page that is gone.
  No unit test leaves this computer (`src/__tests__/offline.js`). Until that was so, every run put the
  blocks it mined on the real leaderboard.
- **Pages.** A rule in `scripts/page-rules.page.js` looks at the open page and names no component.
  What needs a hand, such as hovering or tabbing, is in `scripts/moves.page.js`.
  A part that loads on demand has a placeholder with `data-loading`; the checks wait until it is gone.
  `moves` lists the controls of every page first (`survey`) and then uses each kind once (`sweep`). A
  page has one language for both, because the list is made of words, and `sweep-blind` reports a control
  that was listed and is not found again: what is skipped in silence is not checked. The clock of the
  page stands on the same day in every run. A rule waits for the page to come to rest, scrolling
  included, not for a fixed time.
  If only one browser or system shows the fault, look for what causes it there: Safari ignores the
  height of a menu in the look of the system, and every browser can tell which menus have that look.
- **Repository.** A rule in `check-repo.mjs` needs its mistake in `check-repo.test.mjs`. Spelling
  is checked by `typos`; a word it does not know goes into `_typos.toml`.

## When one is red

Read the message first: it names the place and usually the way out. Then decide:

- **The code is wrong:** fix it.
- **The rule is too narrow:** change the rule, and keep the case it was made for red.
- **This one case is meant to be so:** write an exception with the reason. In code that is
  `eslint-disable-next-line <rule> -- <reason>`, for a page an entry in
  `web/scripts/invariants.exceptions.mjs`. An exception that no longer matches anything is reported too:
  the job `exceptions` puts the reports of all browser parts together.

Chance is not a reason: keys, winners and payments are drawn from a fixed seed in every unit test
(`src/__tests__/chance.js`) and in every browser script (`scripts/chance.page.js`), so a run can be
repeated.

Do not run a red browser check again and again until it is green. Several of the past breakages
were real faults that only a slow machine showed. The page rules look a second time by themselves,
once the page has come to rest, and report only what is still there.

## Before a merge

A ruleset in the settings of this repository keeps a pull request from being merged until it
contains the current `master` and three checks are green on that state: `repository`, `server` and
`web-ready`. Nobody is exempt. `web-ready` answers for every other job in `web.yml`, whose names
change with their parts, and the release waits for it too.

The names are also in `check-repo.mjs` (rule `required-checks`). To rename one, change both places.
A required check has no path filter: GitHub would wait forever for a check that never starts.

`probe` and `advisories` are not required. They also go red when the live site is down or a new
vulnerability becomes known, and must not hold back the pull request that repairs it.

## Running them

| Command | Time on GitHub |
|---|---|
| `npm --prefix web run check` | about 3 minutes |
| `npm --prefix web run test:invariants`, or `node scripts/invariants.acceptance.mjs <part>` in `web` after `npm run build:checked` | 1 to 5 minutes for each part |
| `node .github/scripts/check-repo.mjs` | under a minute |

The parts are `views`, `breakpoints`, `mining`, `presses`, `contrast`, `moves` and `flows`.
`BROWSER=webkit` looks with Safari's engine. `ONLY='pool'` runs the jobs with that in their name,
`SHARD=1/4` every fourth one. `OUT=file.json` writes the findings to a file.

Every job has a time limit with room above its usual time. `check-repo.mjs` knows that time, and
`node .github/scripts/check-repo.mjs --durations` compares it with the last runs.

## Markers in documents

- `215 KiB <!-- = web/scripts/check-bundle.mjs: ['js', # * 1024] -->`: the number stands in
  that file, where `#` is.
- `twenty missions <!-- = web/src/lib/missions.js, count: chapter: ' -->`: how often that text
  stands in the file.
- `<!-- describes .github/workflows/web.yml deploy 1a2b3c4d -->`: the sentence describes that job.
  When the job changes, read the sentence again and write the new value the check prints.

`check-repo.mjs --write-hashes` accepts pictures and clips as current after you have looked at them.
