// Every rule gets a repository made of a few texts: one it accepts, and one with the mistake it
// is there for. The mistakes are the ones that got through before the rule existed.
import assert from 'node:assert/strict';
import test from 'node:test';
import { advisories, check, globToRegExp, RULES, shell, textRepo } from './check-repo.mjs';
import { lineOf, parseYaml } from './workflow-yaml.mjs';

const WEB = '.github/workflows/web.yml';
/** A workflow with one job; `steps` are the lines of its steps. */
const workflow = (steps, { on = 'pull_request:', job = '' } = {}) => `on:\n  ${on}\njobs:\n  web:\n    runs-on: ubuntu-24.04\n    timeout-minutes: 20\n${job}    steps:\n${steps.map((step) => `      - ${step}\n`).join('')}`;
const run = (...commands) => commands.map((command) => `run: ${command}`);
const MERGE = "on:\n  push:\njobs:\n";
const merged = (name, steps, lines = '') => `  ${name}:\n    if: github.event_name == 'push'\n    runs-on: ubuntu-24.04\n${lines}    steps:\n${steps.map((step) => `      - ${step}\n`).join('')}`;
/** A job, and the one that answers for it. */
const gated = ({ on, needs = 'web', when = '    if: always()\n', reads = '${{ toJSON(needs) }}' } = {}) => `${workflow(run('node a.mjs'), { on })}  ready:\n    needs: ${needs}\n${when}    runs-on: ubuntu-24.04\n    steps:\n      - run: echo "$NEEDS"\n        env:\n          NEEDS: ${reads}\n`;
const DEPLOY = 'npx wrangler deploy --env production';
const ORDER = 'id: order\n        run: node .github/scripts/release-order.mjs https://example.org "$SHA" owner/repo';
const NEWEST = "steps.order.outputs.publish == 'true'";
const QUEUE = '    concurrency:\n      group: site\n      queue: max\n';
const scripts = (list) => JSON.stringify({ scripts: list });

const HEADERS = '# comment\n/lessons/*\n  Cache-Control: public, max-age=0, no-transform\n';
const SITE = { 'web/public/_headers': HEADERS, 'web/index.html': '', 'web/lessons/index.html': '' };
const CHAIN = 'export class Chain {\n  accept(block) {\n    return this.check(block);\n  }\n  check(block) {\n    return block;\n  }\n}\n';
const PRIVACY = { 'web/public/privacy.html': '<p>The server keeps a log: the time, the requested path and the result.</p>', 'web/public/de/privacy.html': '<p>Der Server führt ein Protokoll: Zeitpunkt, aufgerufener Pfad und Ergebnis.</p>' };
const LOG = 'log(`${new Date(started).toISOString()} ${method} ${routeName} ${res.statusCode} ${now() - started}`);';
const peers = (groups) => ({
  '.github/dependabot.yml': `updates:\n  - package-ecosystem: npm\n    directory: /web\n    groups:\n${groups}`,
  'web/package.json': JSON.stringify({ dependencies: { react: '1', 'react-dom': '1' } }),
  'web/package-lock.json': JSON.stringify({ packages: { 'node_modules/react': {}, 'node_modules/react-dom': { peerDependencies: { react: '1' } } } }),
});
const SERVER = { 'server/src/index.js': "import { listen } from './app.js';", 'server/src/app.js': "import '../../shared/proof.mjs';", 'shared/proof.mjs': '', 'web/index.html': '' };
const LOCAL = { 'web/.env.example': '', 'server/src/main.js': "open('blocks.sqlite');", Dockerfile: 'COPY server/src/ /app/src/\n' };
const IGNORED = { '.gitignore': '*.env\n.env.*\n!.env.example\n*.sqlite\n*.sqlite-*\n', '.dockerignore': '**\n!server/src/**\n**/*.env\n**/.env.*\n**/*.sqlite\n**/*.sqlite-*\n', ...LOCAL };
const LABELS = { 'web/src/i18n/de/app.json': JSON.stringify({ 'Not sure yet': '', 'Mine block': '', 'Next: {title}': '', 'Sealed pages': '' }) };

/** For each rule: repositories without a finding, and repositories with the finding they must give. */
const CASES = {
  gitlinks: {
    good: [textRepo({ a: '' }), textRepo({ '.gitmodules': '[submodule "x"]\n  path = lib/x\n  url = https://example.org/x\n' }, { gitlinks: ['lib/x'] })],
    bad: [[textRepo({ a: '' }, { gitlinks: ['app'] }), /^app:1 .*submodule/]],
  },
  'workflow-files': {
    good: [textRepo({ [WEB]: workflow(run('npm --prefix web run test', 'node --test tests/*.test.mjs')), 'web/package.json': scripts({ test: 'node a.mjs' }), 'web/a.mjs': '', 'tests/b.test.mjs': '' })],
    bad: [
      [textRepo({ [WEB]: workflow(run('node --test tests')), 'tests/b.test.mjs': '' }), /names a folder/],
      [textRepo({ [WEB]: workflow(run('node scripts/gone.mjs')) }), /calls scripts\/gone\.mjs, which does not exist/],
      [textRepo({ [WEB]: workflow(run('npm --prefix web run gone')), 'web/package.json': scripts({}) }), /has no script "gone"/],
      [textRepo({ [WEB]: workflow(run('cd app && node a.mjs')) }), /the folder app does not exist/],
    ],
  },
  'workflow-is-checked': {
    good: [textRepo({ [WEB]: workflow(run('npm --prefix web test'), { on: `pull_request:\n    paths: ['web/**', ${WEB}]` }), 'web/package.json': scripts({ test: 'vitest run' }) })],
    bad: [[textRepo({ [WEB]: workflow(run('npm --prefix web test'), { on: "pull_request:\n    paths: ['web/**']" }), 'web/package.json': scripts({ test: 'vitest run' }) }), /works in web\/, but a pull request that only changes this workflow/]],
  },
  'inputs-are-watched': {
    good: [textRepo({ [WEB]: workflow(run('node --test shared/a.test.mjs'), { on: "pull_request:\n    paths: ['shared/**']" }), 'shared/a.test.mjs': "import './b.mjs';", 'shared/b.mjs': '' })],
    bad: [
      [textRepo({ [WEB]: workflow(run('node --test web/a.test.mjs'), { on: "pull_request:\n    paths: ['web/**']" }), 'web/a.test.mjs': "import '../shared/b.mjs';", 'shared/b.mjs': '' }), /also checks shared\/b\.mjs, but/],
      [textRepo({ [WEB]: workflow(run('npm --prefix web run types'), { on: "pull_request:\n    paths: ['web/**']" }), 'web/package.json': scripts({ types: 'tsc -p tsconfig.terminal.json' }), 'web/tsconfig.terminal.json': '{ "include": ["../*.js"] }', 'main.js': '' }), /also checks main\.js, but/]],
  },
  'tests-run': {
    good: [textRepo({ [WEB]: workflow(run('node --test tests/*.test.cjs')), 'tests/a.test.cjs': '' })],
    bad: [
      [textRepo({ [WEB]: workflow(run('node --test tests/a.test.cjs')), 'tests/a.test.cjs': '', 'tests/b.test.cjs': '' }), /^tests\/b\.test\.cjs:1 .*no workflow runs it/],
      [textRepo({ [WEB]: `${MERGE}${merged('web', run('node --test tests/a.test.cjs'))}`, 'tests/a.test.cjs': '' }), /^tests\/a\.test\.cjs/],
    ],
  },
  'required-checks': {
    options: [{ 'web.yml': 'ready' }],
    good: [textRepo({ [WEB]: gated() }), textRepo({ [WEB]: workflow(run('node a.mjs')).replace('  web:', '  ready:') })],
    bad: [
      [textRepo({ [WEB]: workflow(run('node a.mjs')) }), /waits for the check "ready", but no job has that name/],
      [textRepo({ [WEB]: gated({ on: "pull_request:\n    paths: ['web/**']" }) }), /without `paths` under pull_request it also comes/],
      [textRepo({ [WEB]: gated({ needs: '[]' }) }), /can be merged while "web" is red/],
      [textRepo({ [WEB]: gated({ when: '' }) }), /is skipped when an earlier job fails/],
      [textRepo({ [WEB]: gated({ reads: 'nothing' }) }), /read `toJSON\(needs\)`/],
      [textRepo({ [WEB]: gated({ on: 'push:' }) }), /does not run on pull requests/],
    ],
  },
  'prepared-on-pull-requests': {
    good: [textRepo({ [WEB]: `${workflow(run('sudo apt-get install --yes tool=1.2'))}${merged('publish', run('sudo apt-get install --yes tool=1.2'))}` })],
    bad: [[textRepo({ [WEB]: `${workflow(run('node a.mjs'))}${merged('publish', run('sudo apt-get install --yes docker-ce'))}` }), /"publish" runs `apt-get install --yes docker-ce` only after the merge/]],
  },
  'published-is-read-back': {
    good: [
      textRepo({ [WEB]: workflow(run(DEPLOY, 'node .github/scripts/wait-for-release.mjs https://example.org dist')) }),
      textRepo({ [WEB]: workflow(run('npx wrangler rollback "$VERSION"', 'node .github/scripts/rollback.mjs wait https://example.org "$COMMIT"')) }),
      textRepo({ [WEB]: workflow(['run: |\n          docker push "registry/image:$SHA"\n          DOCKER_CONFIG="$(mktemp -d)" docker pull "registry/image:$SHA"\n          test "$(docker image inspect --format \'{{.Id}}\' "registry/image:$SHA")" = "$ID"']) }),
    ],
    bad: [
      [textRepo({ [WEB]: workflow(run(DEPLOY, 'curl --fail https://example.org')) }), /publishes the site and never reads it back/],
      [textRepo({ [WEB]: workflow(run('node .github/scripts/rollback.mjs choose https://example.org', 'npx wrangler rollback "$VERSION"')) }), /publishes an earlier release of the site and never reads it back/],
      [textRepo({ [WEB]: workflow(run('docker push "registry/image:$SHA"', 'docker pull "registry/image:$SHA"')) }), /publishes an image and never reads it back/],
    ],
  },
  'published-in-order': {
    good: [textRepo({ [WEB]: workflow([ORDER, `run: ${DEPLOY}\n        if: ${NEWEST}`], { job: QUEUE }) })],
    bad: [
      [textRepo({ [WEB]: workflow(run(DEPLOY), { job: QUEUE }) }), /without asking whether a newer commit is live/],
      [textRepo({ [WEB]: workflow([ORDER, `run: ${DEPLOY}`], { job: QUEUE }) }), /runs although a newer commit may be live; add `if: steps\.order/],
      [textRepo({ [WEB]: workflow([`run: ${DEPLOY}\n        if: ${NEWEST}`, ORDER], { job: QUEUE }) }), /before asking whether/],
      [textRepo({ [WEB]: workflow([ORDER, `run: ${DEPLOY}\n        if: ${NEWEST}`], { job: QUEUE.replace('      queue: max\n', '') }) }), /without a place in line/],
    ],
  },
  'job-timeouts': {
    options: [{ 'web.yml': { web: 8 } }],
    good: [textRepo({ [WEB]: workflow(run('node a.mjs')) })],
    bad: [
      [textRepo({ [WEB]: workflow(run('node a.mjs')).replace('minutes: 20', 'minutes: 10') }), /takes up to 8 of its 10 minutes; give it at least 12/],
      [textRepo({ [WEB]: workflow(run('node a.mjs')).replace('    timeout-minutes: 20\n', '') }), /has no timeout-minutes/],
      [textRepo({ [WEB]: workflow(run('node a.mjs')).replace('  web:', '  other:') }), /add how long the job "other" usually takes[\s\S]*names a job "web" that is gone/],
    ],
  },
  'no-apt-in-jobs': {
    good: [textRepo({ [WEB]: workflow(run('sudo apt-get install --yes tool=1.2', 'npx playwright install webkit')) })],
    bad: [
      [textRepo({ [WEB]: workflow(run('npx playwright install --with-deps webkit')) }), /use the image mcr\.microsoft\.com\/playwright/],
      [textRepo({ [WEB]: workflow(run('sudo apt-get update && sudo apt-get install -y ffmpeg')) }), /installs ffmpeg without a version/],
    ],
  },
  'node-version': {
    good: [textRepo({ [WEB]: workflow(['uses: actions/setup-node@1\n        with:\n          node-version-file: web/.node-version']), 'web/.node-version': '22\n', Dockerfile: 'FROM node:22-slim\n' })],
    bad: [
      [textRepo({ [WEB]: workflow(["uses: actions/setup-node@1\n        with:\n          node-version: '22'"]) }), /the version 22 is written here/],
      [textRepo({ [WEB]: workflow(['uses: actions/setup-node@1\n        with:\n          node-version-file: web/.node-version']), 'web/.node-version': '22\n', Dockerfile: 'FROM node:24.1.0-slim\n' }), /^Dockerfile:1 .*runs Node 24\.1\.0/],
    ],
  },
  'playwright-image': {
    good: [textRepo({ [WEB]: workflow(run('node a.mjs'), { job: '    container: mcr.microsoft.com/playwright:v1.2.3-noble\n' }), 'web/package-lock.json': '{"packages":{"node_modules/playwright":{"version":"1.2.3"}}}' })],
    bad: [[textRepo({ [WEB]: workflow(run('node a.mjs'), { job: '    container: mcr.microsoft.com/playwright:v1.2.3-noble\n' }), 'web/package-lock.json': '{"packages":{"node_modules/playwright":{"version":"1.3.0"}}}' }), /uses the browsers of Playwright 1\.2\.3, but the lock file has 1\.3\.0/]],
  },
  'production-env': {
    good: [textRepo({ 'web/src/a.js': 'const token = import.meta.env.VITE_TOKEN; const api = import.meta.env.VITE_API || "https://example.org";', [WEB]: workflow([`run: |\n          test -n "$VITE_TOKEN" || exit 1\n          ${DEPLOY}`]) })],
    bad: [
      [textRepo({ 'web/src/a.js': 'const token = import.meta.env.VITE_TOKEN;', [WEB]: workflow(run(DEPLOY)) }), /the job publishes the site without checking VITE_TOKEN/],
      [textRepo({ 'web/src/a.js': 'const token = import.meta.env.VITE_TOKEN;', [WEB]: workflow(run('node a.mjs')), 'web/package.json': scripts({ 'deploy:production': 'npm run build && wrangler deploy --env production' }) }), /"deploy:production" publishes the site without checking VITE_TOKEN/],
    ],
  },
  'same-build': {
    good: [textRepo({ [WEB]: workflow(['run: npm run build\n        env:\n          VITE_TOKEN: ${{ secrets.TOKEN }}\n          OUT: dist']) })],
    bad: [[textRepo({ [WEB]: workflow(['run: npm run test:browser\n        env:\n          VITE_TOKEN: phc_synthetic']) }), /web\.yml:\d+ .*sets a fixed VITE_TOKEN/]],
  },
  'image-contents': {
    good: [textRepo({ ...SERVER, Dockerfile: 'WORKDIR /app\nCOPY server/src ./src\nCOPY shared /shared\nCOPY --chown=node web/dist ./public\nCMD ["node", "src/index.js"]\n' })],
    bad: [[textRepo({ ...SERVER, Dockerfile: 'WORKDIR /app\nCOPY server/src ./src\nCMD ["node", "src/index.js"]\n' }), /does not copy shared\/proof\.mjs, which the server loads[\s\S]*does not copy the built site/]],
  },
  'local-files': {
    good: [textRepo(IGNORED)],
    bad: [
      [textRepo({ '.gitignore': 'node_modules/\n', ...LOCAL }), /\.gitignore:1 .*web\/\.env,[\s\S]*\.env\.local[\s\S]*blocks\.sqlite,[\s\S]*blocks\.sqlite-wal/],
      [textRepo({ '.gitignore': '*.env\n.env.*\n*.sqlite\n*.sqlite-*\n', ...LOCAL }), /\.dockerignore:1 .*lets \.env into the image when it lies in server\/src/],
      [textRepo({ '.gitignore': '*.env\n.env.*\n*.sqlite\n*.sqlite-*\n', '.dockerignore': '*.env\n.env.*\n*.sqlite\n*.sqlite-*\n', ...LOCAL }), /lets blocks\.sqlite into the image/],
      [textRepo({ ...IGNORED, 'lab/.env.example': '# The real one is called app.env.\n', '.gitignore': `${IGNORED['.gitignore']}!lab/app.env\n` }), /\.gitignore:1 .*does not name lab\/app\.env,/],
      [textRepo({ ...IGNORED, '.dockerignore': '**\n!server/src/**\n*.env\n**/.env.*\nserver/src/*.env\n**/*.sqlite\n**/*.sqlite-*\n' }), /lets \.env into the image/],
    ],
  },
  'html-headers': {
    good: [textRepo(SITE)],
    bad: [
      [textRepo({ ...SITE, 'web/public/privacy.html': '' }), /for \/privacy; /],
      [textRepo({ ...SITE, 'web/public/_headers': '/assets/*\n  Cache-Control: no-transform\n/lessons/*\n  Cache-Control: public\n' }), /for \/lessons\/; /],
    ],
  },
  'first-page-imports': {
    good: [textRepo({ 'web/src/main.jsx': "import Modal from './components/Modal';\nconst Lab = lazy(() => import('./components/Lab'));", 'web/src/components/Modal.jsx': '', 'web/src/components/Lab.jsx': '' })],
    bad: [[textRepo({ 'web/src/main.jsx': "import App from './App';", 'web/src/App.jsx': "import {\n  Lab,\n} from './components/Lab';", 'web/src/components/Lab.jsx': '' }), /^web\/src\/components\/Lab\.jsx:1 .*part of the first page load/]],
  },
  'unused-members': {
    options: [{}],
    good: [textRepo({ 'web/src/chain.js': CHAIN, 'web/src/app.js': 'chain.accept(block);' })],
    bad: [[textRepo({ 'web/src/chain.js': CHAIN, 'web/src/__tests__/chain.test.js': 'chain.accept(block);' }), /^web\/src\/chain\.js:2 .*Chain\.accept is not used by the program/]],
  },
  'generated-files': {
    good: [textRepo({ 'web/a.png': '', '.github/scripts/generated-files.json': '{"web/*.png":{"original":"drawn"}}' })],
    bad: [
      [textRepo({ 'web/a.png': '', 'web/b.mp4': '', '.github/scripts/generated-files.json': '{"web/*.png":{"original":"drawn"}}' }), /^web\/b\.mp4:1 .*add it to/],
      [textRepo({ 'web/a.mp4': '', 'web/Block.jsx': '<img />', '.github/scripts/generated-files.json': '{"web/*.mp4":{"sources":["web/*.jsx"],"how":"record it","hash":"0"}}' }), /the sources of web\/\*\.mp4 have changed/],
    ],
  },
  'logged-fields': {
    good: [textRepo({ ...PRIVACY, 'server/src/index.js': LOG })],
    bad: [
      [textRepo({ ...PRIVACY, 'server/src/index.js': LOG.replace('${method}', '${ip}') }), /logs \$\{ip\} about a request/],
      [textRepo({ ...PRIVACY, 'server/src/index.js': LOG, 'web/public/privacy.html': '<p>The server keeps a log of the result.</p>' }), /^web\/public\/privacy\.html:1 .*"the time"/],
    ],
  },
  'dependabot-groups': {
    good: [textRepo(peers('      react:\n        patterns: [react, react-dom]\n'))],
    bad: [
      [textRepo(peers("      minor:\n        patterns: ['*']\n        update-types: [minor, patch]\n")), /major update of react comes alone, but react-dom must fit/],
      [textRepo(peers("      dom:\n        patterns: [react-dom]\n      all:\n        patterns: ['*']\n")), /major update of react comes alone, but react-dom must fit/],
    ],
  },
  'doc-paths': {
    good: [textRepo({ 'README.md': '# Start\n`web/a.js:2`, [start](#start) and ADR 0001', 'web/a.js': 'a\nb', 'docs/adr/0001-first.md': '' })],
    bad: [
      [textRepo({ 'README.md': 'See `shared/share-vectors.json`.' }), /^README\.md:1 .*names shared\/share-vectors\.json, which does not exist/],
      [textRepo({ 'README.md': 'a\n`web/a.js:14-32`', 'web/a.js': 'a\nb' }), /^README\.md:2 .*beyond the end of the file/],
      [textRepo({ 'README.md': '[guide](docs/guide.md) and [start](#gone), ADR 0002' }), /links to docs\/guide\.md[\s\S]*links to #gone[\s\S]*names ADR 0002/],
    ],
  },
  'comment-paths': {
    good: [textRepo({ 'web/a.js': '// see docs/a.md\nimport "x";', 'docs/a.md': '' })],
    bad: [[textRepo({ 'web/a.js': 'let a;\n/* the rules are in\n * docs/guide.md */' }), /^web\/a\.js:3 .*points to docs\/guide\.md/]],
  },
  'doc-scripts': {
    good: [textRepo({ 'README.md': '```sh\nnpm --prefix web run build\n```\nand `test:webkit`', 'web/package.json': scripts({ build: '', 'test:webkit': '' }) })],
    bad: [[textRepo({ 'README.md': 'a\n```sh\nnpm --prefix web run built\n```\n`test:safari`', 'web/package.json': scripts({ build: '', 'test:webkit': '' }) }), /^README\.md:3 .*"built"[\s\S]*^README\.md:5 .*"test:safari"/m]],
  },
  'doc-identifiers': {
    good: [textRepo({ 'README.md': '`useSession` and `--panel`', 'web/a.js': 'const useSession = 1;', 'web/a.css': ':root { --panel: #000; }' })],
    bad: [[textRepo({ 'README.md': 'No `useBlockchain` call, no `--panel-9`', 'web/a.js': 'const useSession = 1;' }), /names useBlockchain[\s\S]*names --panel-9/]],
  },
  'doc-labels': {
    good: [textRepo({ ...LABELS, 'README.md': 'Choose **Mine block** or "Not sure yet", then "Next: Sealed pages". Never "Click here".' })],
    bad: [
      [textRepo({ ...LABELS, 'README.md': 'The dialog offers "Not now".' }), /quotes "Not now", but the app does not say/],
      [textRepo({ ...LABELS, 'README.md': 'Choose **Back to simulator** there.' }), /quotes "Back to simulator"/],
    ],
  },
  'doc-numbers': {
    good: [textRepo({ 'README.md': 'At most 5 KiB <!-- = web/a.js: size <= # * 1024 -->, two missions <!-- = web/b.js, count: chapter: -->, `MAX_MINERS` (6)', 'web/a.js': 'assert(size <= 5 * 1024);\nconst MAX_MINERS = 2 * 3;', 'web/b.js': 'chapter: 1, chapter: 2' })],
    bad: [
      [textRepo({ 'README.md': 'It has nine missions.' }), /says nine, a number from the code/],
      [textRepo({ 'README.md': 'At most 255 KiB <!-- = web/a.js: size <= # * 1024 -->', 'web/a.js': 'assert(size <= 265 * 1024);' }), /says 255, but it is 265/],
      [textRepo({ 'README.md': '`MAX_MINERS` (5)', 'web/a.js': 'const MAX_MINERS = 6;' }), /says 5, but it is 6/],
      [textRepo({ 'README.md': 'At most 5 KiB <!-- = web/a.js: size <= # * 1024 -->', 'web/a.js': '' }), /no longer found/],
    ],
  },
  'doc-languages': {
    good: [textRepo({ ...LABELS, 'README.md': 'The app is in English and German. An English phrase stays.' })],
    bad: [[textRepo({ ...LABELS, 'README.md': 'Fine.\n\nThe interface stays in English.' }), /^README\.md:3 .*also in German/]],
  },
  'doc-releases': {
    good: [],
    bad: [
      [textRepo({ [WEB]: workflow(run(DEPLOY)), 'README.md': 'A merge publishes the website.' }), /says what a merge publishes; name the job[\s\S]*no document describes it/],
      [textRepo({ [WEB]: workflow(run(DEPLOY)), 'README.md': `A merge publishes the website <!-- describes ${WEB} web 00000000 -->.` }), /has changed since this was written/],
      [textRepo({ [WEB]: workflow(run(DEPLOY)), 'README.md': `A merge publishes it <!-- describes ${WEB} gone 00000000 -->.` }), /publishes nothing or is gone/],
    ],
  },
};
const found = (rule, repo, options = []) => check(rule, repo, ...options).map(({ file, line, message }) => `${file}:${line} ${message}`).join('\n');

test('every rule has a case it accepts and one it reports, and is an error without its subject', () => {
  assert.deepEqual(Object.keys(CASES), Object.keys(RULES).filter((rule) => CASES[rule]));
  for (const rule of Object.keys(RULES)) {
    assert.ok(CASES[rule]?.bad.length, `${rule} has no test`);
    assert.match(found(rule, textRepo({})), /cannot check/, `${rule} passes on an empty repository`);
  }
});
for (const [rule, { good, bad, options }] of Object.entries(CASES)) {
  test(rule, () => {
    for (const repo of good) assert.equal(found(rule, repo, options), '');
    for (const [repo, message] of bad) assert.match(found(rule, repo, options), message);
  });
}
test('doc-releases accepts the text once it carries the present state of the job', () => {
  const files = { [WEB]: workflow(run(DEPLOY)), 'README.md': 'A merge publishes the website.' };
  const marker = /<!-- describes .*? -->/.exec(found('doc-releases', textRepo(files)))[0];
  const described = { ...files, 'README.md': `A merge publishes the website ${marker}.` };
  assert.equal(found('doc-releases', textRepo(described)), '');
  // A new version of an action is no change of what the job does; another command is.
  assert.match(found('doc-releases', textRepo({ ...described, [WEB]: workflow(run('npm test', DEPLOY)) })), /has changed since/);
});
test('html-headers also checks the pages of a build', () => {
  assert.match(found('html-headers', textRepo(SITE), [['lessons/fees/index.html', 'de/new/index.html']]), /^web\/public\/_headers:1 no rule sends .* for \/de\/new\/;[^\n]*$/);
});

const report = (name, severity, fixAvailable) => ({ vulnerabilities: { [name]: { name, severity, fixAvailable, via: [{ title: 'weak', url: `https://github.com/advisories/GHSA-aaaa-bbbb-${name}` }] } } });
const NONE = { vulnerabilities: {} };
test('an advisory counts when it reaches visitors, or when a tool has a serious one with an update', () => {
  const messages = (runtime, all, accepted) => advisories([{ file: 'package-lock.json', runtime, all }], '2027-01-31', accepted).map(({ message }) => message);
  assert.match(messages(report('cccc', 'low', false), NONE)[0], /cccc: weak \(low.*no fix, replace/);
  assert.match(messages(NONE, report('cccc', 'high', true))[0], /an update fixes it/);
  assert.deepEqual(messages(NONE, report('cccc', 'high', false)), []);
  assert.deepEqual(messages(NONE, report('cccc', 'moderate', true)), []);
  const accepted = (until, reason = 'demo only', file = 'package-lock.json') => [{ id: 'GHSA-aaaa-bbbb-cccc', file, until, reason }];
  assert.deepEqual(messages(report('cccc', 'low', false), NONE, accepted('2027-01-31')), []);
  assert.equal(messages(report('cccc', 'low', false), NONE, accepted('2027-01-30')).length, 1, 'the acceptance has ended');
  assert.equal(messages(report('cccc', 'low', false), NONE, accepted('2027-12-31', '')).length, 1, 'an acceptance needs a reason');
  assert.equal(messages(report('cccc', 'low', false), NONE, accepted('2027-12-31', 'demo only', 'web/package-lock.json')).length, 1, 'accepted elsewhere is not accepted here');
  assert.throws(() => advisories([], '2027-01-31'), /nothing to check/);
});

test('reads the YAML that workflows are written in', () => {
  const data = parseYaml("on:\n  push: { branches: [master] }\n# note\nenv:\n  A: 'x # y' # note\n  B: >-\n    one\n    two\nsteps:\n  - run: |\n      a\n\n      b\n    name: \"q\"\n  - uses: z\n");
  assert.deepEqual(JSON.parse(JSON.stringify(data)), { on: { push: { branches: ['master'] } }, env: { A: 'x # y', B: 'one two' }, steps: [{ run: 'a\n\nb\n', name: 'q' }, { uses: 'z' }] });
  assert.equal(lineOf(data.steps[0], 'name'), 14);
  assert.throws(() => parseYaml('a: &anchor 1\n'));
});
test('splits a shell script into its commands', () => {
  const words = (script) => shell(script).map((command) => command.words);
  assert.deepEqual(words('A=1 npm test && echo "a; b" # note\nif test -n "$X"; then node a.mjs; fi'), [['npm', 'test'], ['echo', 'a; b'], ['test', '-n', '$X'], ['node', 'a.mjs']]);
  assert.deepEqual(words('test "$(docker inspect "a b")" = "c" || \\\n  exit 1'), [['test', '$(docker inspect "a b")', '=', 'c'], ['exit', '1']]);
  assert.deepEqual(words('(cd out && ls)'), [['('], ['cd', 'out'], ['ls'], [')']]);
  const [heredoc, after] = shell("node --input-type=module - <<'EOF'\nimport './a.mjs';\nEOF\necho done");
  assert.match(heredoc.input, /a\.mjs/);
  assert.deepEqual([after.words, after.line], [['echo', 'done'], 4]);
});
test('understands the path patterns of workflows', () => {
  for (const [glob, file, fits] of [['web/**', 'web/a/b.js', true], ['*.js', 'a/b.js', false], ['**/*.md', 'a.md', true], ['a/{b,c}.png', 'a/c.png', true], ['a.js', 'abjs', false]]) assert.equal(globToRegExp(glob).test(file), fits, `${glob} ${file}`);
});
