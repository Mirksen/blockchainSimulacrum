# Guards

Checks that keep a class of past breakages from coming back. They run on every pull request.

- **Lint** (`web/lint/`): one configuration for the whole repository. Our own rules live in
  `web/lint/rules/` and `web/lint/css/`, one file each, named after the rule; the file says which breakage it is there
  for. Every rule needs a test in `web/lint/__tests__/` and has to be on.
- **Repository rules** (`.github/scripts/check-repo.mjs`): workflows, releases, dependencies and
  documents. A rule finds its subjects in the repository and is an error when it finds none.
  `.github/scripts/check-repo.test.mjs` shows each mistake a rule is there for.
- **Terminal program** (`tests/terminal-invariants.test.cjs`): what always holds, tried with
  random steps, a failure at every point and every field changed.
- **Unused code** (`web/knip.json`): exports that only tests use.

Markers in documents:

- `215 KiB <!-- = web/scripts/check-bundle.mjs: sizes.js <= # * 1024 -->`: the number stands in
  that file, where `#` is.
- `twenty missions <!-- = web/src/lib/missions.js, count: chapter: ' -->`: how often that text
  stands in the file.
- `<!-- describes .github/workflows/web.yml deploy 1a2b3c4d -->`: the sentence describes that job. When the job
  changes, read the sentence again and write the new value the check prints.

`check-repo.mjs --write-hashes` accepts pictures and clips as current after you have looked at them.
