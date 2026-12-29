// Checks the repository itself: workflows, documents, dependencies, build output. Each rule
// stands for a class of breakages this project had; it derives what it looks at from the
// repository (every workflow, every job, every path in a document), so a new file is on it
// without being added to a list. A rule that finds nothing to look at is an error.
//
//   node .github/scripts/check-repo.mjs [rule ...]    the working tree, no network
//     --ref <commit>       another state of the repository
//     --dist web/dist      also the HTML files of a finished build
//     --advisories [lock file ...]  instead: the lock files against npm's list of known vulnerabilities (network)
//     --durations          instead: how long the jobs really take, from GitHub (needs `gh`)
//     --write-hashes       after looking at them: accept the recorded pictures and clips as current
//
// Every rule takes the repository and returns findings { file, line, message }.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { lineOf, parseYaml } from './workflow-yaml.mjs';

const { posix } = path;
const GENERATED = '.github/scripts/generated-files.json';
/** This script and its tests are full of examples; what they name proves nothing. */
const OWN = /^\.github\/scripts\/check-repo\./;

// ---------------------------------------------------------------- the repository

/** @typedef {{ files: string[], gitlinks: string[], text: (file: string) => string, bytes: (file: string) => Buffer, ignored: (file: string) => boolean }} Repo */

/** The tracked and the new files below `root`, or the files of a commit. @returns {Repo} */
export function gitRepo(root, ref) {
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { maxBuffer: 1e9 });
  const entries = git(...(ref ? ['ls-tree', '-r', '-z', ref] : ['ls-files', '-s', '-z'])).toString().split('\0').filter(Boolean)
    .map((entry) => { const [meta, file] = entry.split('\t'); return { file, link: meta.startsWith('160000') }; });
  if (!ref) for (const file of git('ls-files', '-o', '--exclude-standard', '-z').toString().split('\0').filter(Boolean)) entries.push({ file, link: false });
  const files = entries.filter(({ file, link }) => !link && !/(^|\/)node_modules\//.test(file) && (ref || existsSync(path.join(root, file)))).map(({ file }) => file).sort();
  const cache = new Map();
  const bytes = (file) => {
    if (!cache.has(file)) cache.set(file, ref ? git('show', `${ref}:${file}`) : readFileSync(path.join(root, file)));
    return cache.get(file);
  };
  const ignored = (file) => { try { git('check-ignore', '-q', '--no-index', file); return true; } catch { return false; } };
  return { files, gitlinks: entries.filter(({ link }) => link).map(({ file }) => file), bytes, text: (file) => bytes(file).toString('utf8'), ignored };
}

/** A repository made of texts, for the tests. @returns {Repo} */
export function textRepo(contents, { gitlinks = [], ignored = [] } = {}) {
  return { files: Object.keys(contents).sort(), gitlinks, text: (file) => contents[file], bytes: (file) => Buffer.from(contents[file]), ignored: (file) => ignored.includes(file) };
}

/** Nothing to look at means that the rule looks in the wrong place. */
function some(list, what) {
  if (list.length === 0) throw new Error(`nothing to check: ${what}`);
  return list;
}
const lineAt = (text, index) => text.slice(0, index).split('\n').length;
const inside = (file, dir) => dir === '.' || file === dir || file.startsWith(`${dir}/`);
const isDir = (repo, dir) => dir === '.' || repo.files.some((file) => file.startsWith(`${dir}/`));
const clean = (file) => posix.normalize(file).replace(/\/$/, '') || '.';
const plain = (text) => text.replace(/[.+^$()|[\]\\{}?*]/g, '\\$&');
const NOT_IN_GLOB = /(\*\*\/|\*\*|\*|\?|\{[^}]*\})/;
export function globToRegExp(glob) {
  const parts = glob.split(NOT_IN_GLOB).map((part) => ({ '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*', '?': '[^/]' }[part]
    ?? (/^\{.*\}$/.test(part) ? `(?:${part.slice(1, -1).split(',').map(plain).join('|')})` : plain(part))));
  return new RegExp(`^${parts.join('')}$`);
}

// ---------------------------------------------------------------- workflows

/** Splits a shell script into its commands: words without quotes, the working directory left to the caller. */
export function shell(script, firstLine = 1) {
  const found = [];
  const waiting = [];
  let words = [];
  let word = null;
  let line = firstLine;
  let start = firstLine;
  let quote = '';
  const endWord = () => { if (word !== null) words.push(word); word = null; };
  const end = () => {
    endWord();
    while (/^(if|then|else|elif|do|while|until|!|\{|\}|fi|done|time|sudo|exec)$/.test(words[0])) words.shift();
    const env = [];
    while (/^\w+=/.test(words[0])) env.push(words.shift());
    if (words.length) found.push({ words, env, line: start, input: '' });
    words = [];
  };
  for (let i = 0; i < script.length; i += 1) {
    const c = script[i];
    if (c === '\n') line += 1;
    if (quote) {
      if (c === quote) quote = ''; else if (c === '\\' && quote === '"' && i + 1 < script.length) word += script[++i]; else if (quote === '"' && script.startsWith('$(', i)) {
        // A command inside the text has quotes of its own; it stays part of the word.
        const from = i;
        for (let depth = 0; i < script.length; i += 1) if (script[i] === '(') depth += 1; else if (script[i] === ')' && (depth -= 1) === 0) break;
        word += script.slice(from, i + 1);
      } else word += c;
      continue;
    }
    if (words.length === 0 && word === null) start = line;
    if (c === '"' || c === "'") { quote = c; word ??= ''; } else if (c === '\\') {
      if (script[i + 1] === '\n') line += 1; else word = (word ?? '') + (script[i + 1] ?? '');
      i += 1;
    } else if (c === '#' && word === null) { while (i + 1 < script.length && script[i + 1] !== '\n') i += 1; } else if (script.startsWith('<<', i)) {
      const tag = /^<<-?\s*(['"]?)(\w+)\1/.exec(script.slice(i)) ?? ['<<'];
      if (tag[2]) waiting.push(tag[2]);
      i += tag[0].length - 1;
    } else if ('\n;&|()'.includes(c)) {
      if (c === '&' && /[<>]$/.test(word ?? '')) { word += c; continue; }
      end();
      if (c === '(' || c === ')') found.push({ words: [c], env: [], line, input: '' });
      if (c === '\n') for (const tag of waiting.splice(0)) {
        const rest = script.slice(i + 1);
        const stop = new RegExp(`^[ \\t]*${tag}[ \\t]*$`, 'm').exec(rest);
        const body = rest.slice(0, stop?.index);
        const reader = found.findLast(({ words: [name] }) => !/^[()]$/.test(name));
        if (reader) reader.input += body;
        line += body.split('\n').length - 1 + (stop ? 1 : 0);
        i += body.length + (stop?.[0].length ?? 0) + 1;
      }
    } else if (/\s/.test(c)) endWord(); else word = (word ?? '') + c;
  }
  end();
  return found;
}

/** Every workflow with its jobs, and every job with the commands it runs; npm scripts are followed. */
export function workflowsOf(repo) {
  return some(repo.files.filter((file) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(file)), 'workflows').map((file) => {
    let data;
    try { data = parseYaml(repo.text(file)); } catch (error) { throw new Error(`${file}: ${error.message}`, { cause: error }); }
    const on = typeof data.on === 'string' ? { [data.on]: null } : Array.isArray(data.on) ? Object.fromEntries(data.on.map((name) => [name, null])) : data.on ?? {};
    const jobs = some(Object.entries(data.jobs ?? {}), `jobs in ${file}`).map(([name, job]) => {
      const steps = job.steps ?? [];
      const result = { name, job, file, line: lineOf(data.jobs, name), steps, onPullRequest: 'pull_request' in on && !/event_name\s*==\s*'push'|refs\/heads\//.test(job.if ?? '') };
      result.commands = steps.flatMap((step) => {
        if (!step.run) return [];
        const isBlock = /^\s*(?:- )?run:\s*[|>]/.test(repo.text(file).split('\n')[lineOf(step, 'run') - 1] ?? '');
        const dir = step['working-directory'] ?? job.defaults?.run?.['working-directory'] ?? data.defaults?.run?.['working-directory'] ?? '.';
        const cwd = clean(String(dir).replace(/\$\{\{\s*github\.workspace\s*\}\}/, '.'));
        const env = { ...data.env, ...job.env, ...step.env };
        return withScripts(repo, shell(step.run, lineOf(step, 'run') + (isBlock ? 1 : 0)), cwd).map((command) => ({ ...command, stepEnv: env, step }));
      });
      return result;
    });
    const watch = (event) => (event in on ? { paths: on[event]?.paths ?? null } : null);
    return { file, data, on, jobs, watch };
  });
}
const optionValue = (words, ...names) => {
  const at = words.findIndex((word) => names.some((name) => word === name || word.startsWith(`${name}=`)));
  return at < 0 ? undefined : words[at].includes('=') ? words[at].slice(words[at].indexOf('=') + 1) : words[at + 1];
};
/** Adds the working directory (`cd` counts) and puts the commands of an npm script behind its call. */
function withScripts(repo, commands, cwd, trail = []) {
  let dir = cwd;
  const outer = [];
  return commands.flatMap((command) => {
    let { words } = command;
    if (words[0] === '(') { outer.push(dir); return []; }
    if (words[0] === ')') { dir = outer.pop() ?? dir; return []; }
    if (words[0] === 'cd') { dir = clean(posix.join(dir, words[1] ?? '.')); return []; }
    if (words[0] === 'npx') words = words.slice(1 + words.slice(1).findIndex((word) => !word.startsWith('-')));
    const own = { ...command, words, cwd: dir, trail };
    if (words[0] !== 'npm') return [own];
    const prefix = optionValue(words, '--prefix', '-C');
    const args = words.slice(1).filter((word, index, all) => !word.startsWith('-') && !/^(--prefix|-C)$/.test(all[index - 1] ?? ''));
    const name = /^(run|run-script)$/.test(args[0]) ? args[1] : /^(test|start)$/.test(args[0]) ? args[0] : null;
    own.package = clean(posix.join(dir, prefix ?? '.'));
    if (!name) return [own];
    own.script = name;
    const script = scriptsOf(repo, own.package)?.[name];
    if (!script || trail.includes(`${own.package}:${name}`)) return [own];
    return [own, ...withScripts(repo, shell(script).map((item) => ({ ...item, line: command.line })), own.package, [...trail, `${own.package}:${name}`])];
  });
}
const packageFile = (dir) => clean(posix.join(dir, 'package.json'));
function scriptsOf(repo, dir) {
  return repo.files.includes(packageFile(dir)) ? JSON.parse(repo.text(packageFile(dir))).scripts ?? {} : null;
}
const nodeFiles = ({ words }) => (words[0] === 'node' && !words.some((word) => /^(-e|-p|--eval|--print|-)$/.test(word)) ? words.slice(1).filter((word) => !word.startsWith('-')) : []);
const isNodeTest = ({ words }) => words[0] === 'node' && words.includes('--test');
const show = ({ words }) => { const text = words.join(' ').replace(/\s+/g, ' '); return text.length > 70 ? `${text.slice(0, 67)}...` : text; };

const JS = /\.(?:[cm]?js|jsx)$/;
const TEST_FILE = /\.(?:test|spec)\.[cm]?jsx?$|\.acceptance\.mjs$|(?:^|\/)test_[^/]+\.py$/;
/** The files a script loads, directly or through others. */
function loadedBy(repo, start, { lazy = true } = {}) {
  const files = new Set(repo.files);
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    if (!JS.test(file)) return;
    const pattern = lazy ? /(?:\bfrom|\bimport|\brequire)\s*\(?\s*['"](\.[^'"]+)['"]|new URL\(\s*['"`](\.[^'"`$]+)['"`]/g : /^\s*(?:import|export)\b[^'"]*?['"](\.[^'"]+)['"]/gm;
    for (const [, imported, url] of repo.text(file).matchAll(pattern)) {
      const base = posix.join(posix.dirname(file), (imported ?? url).replace(/[?#].*/, ''));
      const hit = ['', '.js', '.jsx', '.mjs', '/index.js'].map((end) => base + end).find((name) => files.has(name));
      if (hit) visit(hit);
    }
  };
  start.forEach(visit);
  return [...seen];
}
/** The test files a command runs. */
function testsOf(repo, command) {
  const { words, cwd } = command;
  const below = (pattern) => repo.files.filter((file) => globToRegExp(clean(posix.join(cwd, pattern))).test(file));
  if (words[0] === 'vitest') return repo.files.filter((file) => inside(file, cwd) && /\.(?:test|spec)\.[cm]?jsx?$/.test(file));
  if (isNodeTest(command)) return nodeFiles(command).flatMap(below);
  if (/^python3?$/.test(words[0]) && words.includes('unittest')) {
    const dir = clean(posix.join(cwd, optionValue(words, '-s') ?? '.'));
    return repo.files.filter((file) => posix.dirname(file) === dir && globToRegExp(optionValue(words, '-p') ?? 'test*.py').test(posix.basename(file)));
  }
  return nodeFiles(command).slice(0, 1).flatMap((file) => loadedBy(repo, below(file)).filter((name) => TEST_FILE.test(name)));
}
/** The files a check looks at. */
function inputsOf(repo, command) {
  const { words, cwd } = command;
  const paths = words.slice(1).filter((word) => !word.startsWith('-') && !/[$]/.test(word)).map((word) => clean(posix.join(cwd, word)));
  if (words[0] === 'eslint') return repo.files.filter((file) => JS.test(file) && paths.some((dir) => inside(file, dir)));
  if (words[0] === 'stylelint') return repo.files.filter((file) => paths.some((glob) => globToRegExp(glob).test(file)));
  if (words[0] === 'tsc') {
    const config = clean(posix.join(cwd, optionValue(words, '-p', '--project') ?? 'tsconfig.json'));
    const { include = [], files = [] } = JSON.parse(repo.text(config).replace(/^\s*\/\/.*$/gm, ''));
    const wanted = some([...include, ...files], `the files of ${config}`).map((entry) => clean(posix.join(posix.dirname(config), entry)));
    return repo.files.filter((file) => /\.[cm]?[jt]sx?$/.test(file) && wanted.some((entry) => inside(file, entry) || globToRegExp(entry).test(file)));
  }
  const tests = testsOf(repo, command);
  if (tests.length) return loadedBy(repo, tests);
  if (words[0] === 'node') return loadedBy(repo, paths.filter((file) => repo.files.includes(file)));
  return repo.files.filter((file) => paths.includes(file));
}

/** A folder recorded as a link to another repository, without its address, breaks every checkout that cleans up. */
export function gitlinks(repo) {
  some(repo.files, 'files');
  const modules = repo.files.includes('.gitmodules') ? repo.text('.gitmodules') : '';
  const known = modules.split(/^\[submodule/m).filter((part) => /^\s*url\s*=\s*\S/m.test(part)).map((part) => /^\s*path\s*=\s*(\S+)/m.exec(part)?.[1]);
  return repo.gitlinks.filter((file) => !known.includes(file)).map((file) => ({ file, line: 1,
    message: 'is recorded as a submodule, but .gitmodules has no path and url for it; remove it (`git rm --cached`) or add the entry' }));
}

/** Every file, folder and npm script a step calls exists, and `node --test` gets files: Node 22 cannot run a folder. */
export function workflowFiles(repo) {
  const findings = [];
  for (const { file, jobs } of workflowsOf(repo)) for (const { commands, steps, job } of jobs) {
    const report = (line, message) => findings.push({ file, line, message });
    // Folders that only exist in the run: cloned, created, or unpacked by an action.
    const made = [...commands.filter(({ words }) => /^(git|mkdir)$/.test(words[0])).flatMap(({ words }) => words.slice(1)), ...steps.filter(({ uses }) => uses).map((step) => clean(step.with?.path ?? '.'))];
    for (const command of commands) {
      const { words, cwd, line } = command;
      if (!isDir(repo, cwd)) {
        if (!made.includes(cwd.split('/')[0])) report(line, `the folder ${cwd} does not exist`);
        continue;
      }
      if (command.script && !scriptsOf(repo, command.package)?.[command.script]) report(line, `${packageFile(command.package)} has no script "${command.script}"`);
      const called = isNodeTest(command) ? nodeFiles(command) : [
        ...nodeFiles(command).slice(0, 1),
        ...(/^(bash|sh|python3?)$/.test(words[0]) && !/^-/.test(words[1] ?? '-') ? [words[1]] : []),
        ...(words[0] === 'docker' && words[1] === 'build' ? [optionValue(words, '-f', '--file') ?? 'Dockerfile'] : []),
        ...(words.includes('unittest') ? [optionValue(words, '-s') ?? '.'] : []),
        ...[...command.input.matchAll(/^\s*import\s[^'"]*['"](\.[^'"]+)['"]/gm)].map((match) => match[1]),
      ];
      for (const name of called.filter((item) => !item.includes('$'))) {
        const target = clean(posix.join(cwd, name));
        const folder = isDir(repo, target);
        if (isNodeTest(command) && folder) report(line, `\`node --test ${name}\` names a folder, which Node 22 cannot run; name the files`);
        else if (!folder && !repo.files.some((item) => globToRegExp(target).test(item))) report(line, `\`${show(command)}\` calls ${target}, which does not exist`);
      }
      if (words.includes('unittest') && testsOf(repo, command).length === 0) report(line, `\`${show(command)}\` finds no test`);
    }
    for (const step of steps) for (const key of ['cache-dependency-path', 'node-version-file']) {
      for (const name of String(step.with?.[key] ?? '').split('\n').filter(Boolean)) if (!repo.files.includes(clean(name))) report(lineOf(step.with, key), `${name} does not exist`);
    }
    some(job.uses ? [job.uses] : steps, `steps in ${file}`);
  }
  return findings;
}

const watches = (watch, file) => {
  if (!watch) return false;
  if (!watch.paths) return true;
  return watch.paths.reduce((yes, glob) => (globToRegExp(glob.replace(/^!/, '')).test(file) ? !glob.startsWith('!') : yes), false);
};
/** A change of a workflow starts the tests of the package it works in, on the pull request. */
export function workflowIsChecked(repo) {
  const all = workflowsOf(repo);
  const packages = repo.files.filter((file) => /^[^/]+\/package\.json$/.test(file)).map((file) => posix.dirname(file));
  return all.flatMap(({ file, jobs }) => {
    const used = packages.filter((dir) => jobs.some(({ commands }) => commands.some((command) => inside(command.package ?? command.cwd, dir))));
    return (used.length ? used : ['.']).filter((dir) => !all.some((other) => watches(other.watch('pull_request'), file) && (other.file === file
      || dir === '.' || other.jobs.some((job) => job.onPullRequest && job.commands.some((command) => inside(command.cwd, dir) && (command.words[0] === 'vitest' || isNodeTest(command))))))
    ).map((dir) => ({ file, line: 1, message: `works in ${dir}/, but a pull request that only changes this workflow does not start the checks there; add it to \`paths\` of the workflow that tests ${dir}/` }));
  });
}

const SELF_CHECKS = /^(eslint|stylelint|tsc|vitest|node|python3?)$/;
/** What a check looks at also starts it: otherwise a change breaks a check that never ran on it. */
export function inputsAreWatched(repo) {
  const all = workflowsOf(repo);
  const checks = new Map();
  for (const workflow of all) for (const job of workflow.jobs.filter(({ onPullRequest }) => onPullRequest)) for (const command of job.commands) {
    if (!SELF_CHECKS.test(command.words[0]) || !isDir(repo, command.cwd)) continue;
    const key = `${command.cwd}> ${command.words.join(' ')}`;
    const entry = checks.get(key) ?? { command, file: workflow.file, watch: [] };
    entry.watch.push(workflow.watch('pull_request'));
    checks.set(key, entry);
  }
  return some([...checks.values()], 'checks on pull requests').flatMap(({ command, file, watch }) => {
    const missed = inputsOf(repo, command).filter((input) => !watch.some((one) => watches(one, input)));
    const places = missed.length < 4 ? missed : [...new Set(missed.map((name) => (name.includes('/') ? `${name.split('/').slice(0, name.startsWith('deploy/') ? 2 : 1).join('/')}/**` : name)))];
    return places.length ? [{ file, line: command.line, message: `\`${show(command)}\` also checks ${places.join(', ')}, but a pull request that only changes these does not start it` }] : [];
  });
}

/** A test that no pull request runs protects nothing. */
export function testsRun(repo) {
  const run = new Set(workflowsOf(repo).flatMap(({ jobs }) => jobs.filter(({ onPullRequest }) => onPullRequest))
    .flatMap(({ commands }) => commands.filter(({ cwd }) => isDir(repo, cwd)).flatMap((command) => testsOf(repo, command))));
  return some(repo.files.filter((file) => TEST_FILE.test(file)), 'test files').filter((file) => !run.has(file))
    .map((file) => ({ file, line: 1, message: 'is a test, but no workflow runs it on a pull request' }));
}

/** The checks GitHub waits for before a merge: the ruleset of `master` in the settings holds the same names. */
export const REQUIRED_CHECKS = { 'repository.yml': 'repository', 'server.yml': 'server', 'web.yml': 'web-ready' };
/** A required check comes on every pull request and answers for every job beside it: a missing one blocks the merge for good, a skipped one lets it through. */
export function requiredChecks(repo, required = REQUIRED_CHECKS) {
  const all = workflowsOf(repo);
  return Object.entries(required).flatMap(([base, name]) => {
    const file = `.github/workflows/${base}`;
    const workflow = all.find((one) => one.file === file);
    const gate = workflow?.jobs.find((job) => (job.job.name ?? job.name) === name);
    if (!gate) return [{ file, line: 1, message: `GitHub waits for the check "${name}", but no job has that name; change it here and in the ruleset of master together` }];
    const at = (message) => ({ file, line: gate.line, message });
    const filters = Object.keys(workflow.on.pull_request ?? {}).filter((key) => /^(paths|branches)/.test(key));
    const needs = [gate.job.needs ?? []].flat();
    const beside = workflow.jobs.filter((job) => job !== gate && job.onPullRequest && !needs.includes(job.name));
    return [
      ...(!gate.onPullRequest ? [at(`GitHub waits for "${name}", but it does not run on pull requests`)] : []),
      ...filters.map((key) => at(`GitHub waits for "${name}" on every pull request; without \`${key}\` under pull_request it also comes`)),
      ...beside.map((job) => at(`a pull request can be merged while "${job.name}" is red; add it to the \`needs\` of "${name}"`)),
      ...(needs.length && (gate.job.if !== 'always()' || !JSON.stringify(gate.steps).includes('toJSON(needs)')) ? [at(`"${name}" is skipped when an earlier job fails, and GitHub counts that as passed; give it \`if: always()\` and read \`toJSON(needs)\``)] : []),
    ];
  });
}

const PREPARES = ({ words }) => /^(apt|apt-get|dpkg|pip3?|gem|brew|snap|systemctl|service|add-apt-repository)$/.test(words[0]) && !/^--compare/.test(words[1] ?? '')
  || (/^(npm|pnpm|yarn)$/.test(words[0]) && words.some((word) => /^(-g|--global)$/.test(word)));
/** What a job after the merge installs or changes on its machine was tried on the pull request, on the same machine. */
export function preparedOnPullRequests(repo) {
  const jobs = some(workflowsOf(repo).flatMap((workflow) => workflow.jobs), 'jobs');
  return jobs.filter(({ onPullRequest }) => !onPullRequest).flatMap(({ file, name, job, commands }) => {
    const tried = jobs.filter((other) => other.onPullRequest && String(other.job['runs-on']) === String(job['runs-on'])).flatMap((other) => other.commands.map(({ words }) => words.join(' ')));
    return commands.filter((command) => PREPARES(command) && !tried.includes(command.words.join(' '))).map((command) => ({ file, line: command.line,
      message: `the job "${name}" runs \`${show(command)}\` only after the merge; run the same command in a job on ${job['runs-on']} that pull requests start` }));
  });
}

/** Whoever publishes reads the published thing back and compares all of it; a green upload proves nothing. */
const READ_BACK = [
  { what: 'an image', publishes: ({ words }) => words[0] === 'docker' && words[1] === 'push', // the last word is the tag
    proof: (command, later) => {
      const tag = command.words.at(-1);
      const pull = later.findIndex(({ words, env }) => words[0] === 'docker' && words[1] === 'pull' && words.includes(tag) && env.some((entry) => entry.startsWith('DOCKER_CONFIG=')));
      return pull >= 0 && later.slice(pull).some(({ words }) => words[0] === 'test' && words.join(' ').includes(tag));
    },
    how: 'pull the same tag without credentials (own DOCKER_CONFIG) and `test` its id against the checked one' },
  { what: 'the site', publishes: ({ words }) => words[0] === 'wrangler' && words[1] === 'deploy' && !words.includes('--dry-run'),
    proof: (command, later) => later.some((next) => nodeFiles(next)[0]?.endsWith('wait-for-release.mjs')),
    how: 'wait with .github/scripts/wait-for-release.mjs, which compares every asset in several rounds; one matching page is no proof' },
  { what: 'an earlier release of the site', publishes: ({ words }) => words[0] === 'wrangler' && words[1] === 'rollback',
    proof: (command, later) => later.some((next) => nodeFiles(next)[0]?.endsWith('rollback.mjs') && next.words.includes('wait')),
    how: 'wait with .github/scripts/rollback.mjs, which reads the commit of the site in several rounds' },
];
export function publishedIsReadBack(repo) {
  const found = workflowsOf(repo).flatMap(({ file, jobs }) => jobs.flatMap(({ commands }) => commands.flatMap((command, index) => READ_BACK
    .filter(({ publishes }) => publishes(command)).map(({ what, proof, how }) => ({ ok: proof(command, commands.slice(index + 1)), file, line: command.line, message: `publishes ${what} and never reads it back: ${how}` })))));
  return some(found, 'publishing commands').filter(({ ok }) => !ok).map(({ file, line, message }) => ({ file, line, message }));
}

/** Checks of two merges end in any order: a release waits its turn, asks whether the site is already further, and then does nothing. */
export function publishedInOrder(repo) {
  const isSite = READ_BACK.find(({ what }) => what === 'the site').publishes;
  const releases = workflowsOf(repo).flatMap(({ file, jobs }) => jobs.filter(({ commands }) => commands.some(isSite)).map((job) => ({ file, ...job })));
  return some(releases, 'jobs that publish the site').flatMap(({ file, line, job, steps, commands }) => {
    const findings = [];
    if (!job.concurrency?.group || job.concurrency.queue !== 'max') findings.push({ file, line, message: 'publishes the site without a place in line; give the job a concurrency group with `queue: max`, or a waiting release is cancelled by an older one' });
    const gate = commands.find((command) => nodeFiles(command)[0]?.endsWith('release-order.mjs'))?.step;
    if (!gate?.id) return [...findings, { file, line, message: 'publishes the site without asking whether a newer commit is live; run .github/scripts/release-order.mjs in a step with an id first' }];
    const asks = `steps.${gate.id}.outputs.publish == 'true'`;
    return [...findings, ...steps.slice(steps.indexOf(gate) + 1).filter((step) => step.if !== asks)
      .map((step) => ({ file, line: lineOf(step, step.run ? 'run' : 'uses'), message: `runs although a newer commit may be live; add \`if: ${asks}\`` })),
    ...commands.filter((command) => isSite(command) && steps.indexOf(command.step) < steps.indexOf(gate)).map((command) => ({ file, line: command.line, message: 'publishes the site before asking whether a newer commit is live' }))];
  });
}

/** The longest of the recent successful runs of each job, in minutes (`--durations` measures them again). */
export const USUAL_MINUTES = {
  // repository.yml and advisories.yml: an estimate until they have run, then the measured value.
  'repository.yml': { repository: 3 }, 'advisories.yml': { advisories: 1 },
  'live-browser.yml': { live_browser: 6.8 }, 'monitor.yml': { probe: 0.5 }, 'production.yml': { production: 4.1 },
  'server.yml': { server: 1.8, publish: 0.9 }, 'web.yml': { languages: 1.3, web: 14, invariants: 6, exceptions: 0.3, webkit: 14, 'web-ready': 0.1, deploy: 10 },
  'rollback.yml': { rollback: 3 }, // an estimate until it has run
};
const ROOM = 1.5;
/** A job has a limit, and room below it: a job at its limit is cancelled although every check is green. */
export function jobTimeouts(repo, usual = USUAL_MINUTES) {
  const jobs = workflowsOf(repo).flatMap((workflow) => workflow.jobs);
  const findings = jobs.flatMap(({ file, name, job, line }) => {
    const limit = job['timeout-minutes'];
    const minutes = usual[posix.basename(file)]?.[name];
    if (job.uses) return [];
    if (!limit) return [{ file, line, message: `the job "${name}" has no timeout-minutes; a hanging job runs for six hours` }];
    if (!minutes) return [{ file, line, message: `add how long the job "${name}" usually takes to USUAL_MINUTES in check-repo.mjs` }];
    return limit < ROOM * minutes ? [{ file, line: lineOf(job, 'timeout-minutes'), message: `the job "${name}" takes up to ${minutes} of its ${limit} minutes; give it at least ${Math.ceil(ROOM * minutes)}` }] : [];
  });
  for (const [workflow, names] of Object.entries(usual)) for (const name of Object.keys(names)) {
    if (!jobs.some((job) => posix.basename(job.file) === workflow && job.name === name)) findings.push({ file: `.github/workflows/${workflow}`, line: 1, message: `USUAL_MINUTES in check-repo.mjs names a job "${name}" that is gone` });
  }
  return findings;
}

/** Packages of the operating system come with an exact version, and a browser comes in its own image. */
export function noAptInJobs(repo) {
  const jobs = some(workflowsOf(repo).flatMap((workflow) => workflow.jobs), 'jobs');
  return jobs.flatMap(({ file, commands }) => commands.flatMap(({ words, line }) => {
    if (words[0] === 'playwright' && (words.includes('--with-deps') || words[1] === 'install-deps')) return [{ file, line, message: 'installs hundreds of megabytes of system packages on every run; use the image mcr.microsoft.com/playwright for this engine' }];
    if (!/^apt(-get)?$/.test(words[0]) || !words.includes('install')) return [];
    const loose = words.slice(words.indexOf('install') + 1).filter((word) => !word.startsWith('-') && !word.includes('='));
    return loose.length ? [{ file, line, message: `installs ${loose.join(', ')} without a version; name one (name=version) or use an image that brings it` }] : [];
  }));
}

/** Each Node version stands in one file, and every job and image uses it from there. */
export function nodeVersion(repo) {
  const findings = [];
  const used = [];
  for (const { file, jobs } of workflowsOf(repo)) for (const { steps } of jobs) for (const step of steps) {
    if (!/^actions\/setup-node@/.test(step.uses ?? '')) continue;
    const from = step.with?.['node-version-file'];
    if (from) used.push(clean(from)); else findings.push({ file, line: lineOf(step, 'with'), message: `the version ${step.with?.['node-version'] ?? ''} is written here; write it once in a .node-version file and name that with node-version-file` });
  }
  const versions = repo.files.filter((file) => /(^|\/)\.node-version$/.test(file)).map((file) => ({ file, version: repo.text(file).trim() }));
  for (const { file, version } of versions) if (!/^\d+(\.\d+\.\d+)?$/.test(version)) findings.push({ file, line: 1, message: `"${version}" is not a version` });
  for (const file of repo.files.filter((name) => posix.basename(name) === 'Dockerfile')) for (const [index, line] of repo.text(file).split('\n').entries()) {
    const version = /^FROM\s+(?:--\S+\s+)*node:(\d+(?:\.\d+)*)/i.exec(line)?.[1];
    if (version && !versions.some((entry) => entry.version === version)) findings.push({ file, line: index + 1, message: `runs Node ${version}, which no .node-version file names${versions.length ? ` (${versions.map((entry) => `${entry.file}: ${entry.version}`).join(', ')})` : ''}` });
    if (version) used.push(...versions.filter((entry) => entry.version === version).map((entry) => entry.file));
  }
  for (const { file } of versions) if (!used.includes(file)) findings.push({ file, line: 1, message: 'no workflow and no image uses this version' });
  some([...used, ...findings], 'Node versions');
  return findings;
}

/** The browser image and the locked Playwright package are one version. */
export function playwrightImage(repo) {
  const locks = repo.files.filter((file) => posix.basename(file) === 'package-lock.json').map((file) => JSON.parse(repo.text(file)).packages['node_modules/playwright']?.version).filter(Boolean);
  const images = workflowsOf(repo).flatMap(({ file, jobs }) => jobs.flatMap(({ job }) => {
    const container = typeof job.container === 'string' ? job.container : job.container?.image;
    const tag = /mcr\.microsoft\.com\/playwright:v([\d.]+)/.exec(container ?? '')?.[1];
    return tag ? [{ file, line: lineOf(job, 'container'), tag }] : [];
  }));
  return images.filter(({ tag }) => !some(locks, 'a locked playwright').includes(tag)).map(({ file, line, tag }) => ({ file, line, message: `uses the browsers of Playwright ${tag}, but the lock file has ${locks.join(', ')}` }));
}

// ---------------------------------------------------------------- releases and builds

const isProductionDeploy = ({ words }) => words[0] === 'wrangler' && words[1] === 'deploy' && !words.includes('--dry-run') && optionValue(words, '--env', '-e') === 'production';
/** A variable the site needs is checked before the site goes out; a missing one only switches a feature off, silently. */
export function productionEnv(repo) {
  const sources = repo.files.filter((file) => JS.test(file) && inside(file, 'web/src') && !file.includes('__tests__'));
  // A variable with a default in the code may be missing.
  const needed = [...new Set(sources.flatMap((file) => [...repo.text(file).matchAll(/import\.meta\.env\??\.(VITE_\w+)\b(?!\s*(?:\|\||\?\?)\s*['"`][^'"`])/g)].map((match) => match[1])))];
  some(needed, 'variables the site reads');
  const checks = (command, name) => (command.words[0] === 'test' && command.words.join(' ').includes(name))
    || nodeFiles(command).slice(0, 1).some((file) => { const target = clean(posix.join(command.cwd, file)); return repo.files.includes(target) && repo.text(target).includes(name) && /\bthrow\b|\bassert\b|process\.exit/.test(repo.text(target)); });
  const runs = [
    ...workflowsOf(repo).flatMap(({ file, jobs }) => jobs.map(({ commands }) => ({ file, commands }))),
    ...repo.files.filter((file) => posix.basename(file) === 'package.json').flatMap((file) => Object.entries(scriptsOf(repo, posix.dirname(file))).map(([name, script]) => ({
      file, script: name, commands: withScripts(repo, shell(script), posix.dirname(file)).map((command) => ({ ...command, line: lineAt(repo.text(file), repo.text(file).indexOf(`"${name}":`)) })) }))),
  ].flatMap((run) => { const at = run.commands.findIndex(isProductionDeploy); return at < 0 ? [] : [{ ...run, before: run.commands.slice(0, at), deploy: run.commands[at] }]; });
  return some(runs, 'production deployments').flatMap(({ file, script, before, deploy }) => needed
    .filter((name) => !before.some((command) => checks(command, name) || /^\$\{\{\s*github\.(sha|ref_name|run_id)\s*\}\}$/.test(command.stepEnv?.[name] ?? '')))
    .map((name) => ({ file, line: deploy.line, message: `${script ? `"${script}"` : 'the job'} publishes the site without checking ${name}, which the source reads; the feature behind it would be off without a word` })));
}

/** The site that is checked on GitHub is the one anybody can build: a fixed value for it stands in the npm script. */
export function sameBuild(repo) {
  const steps = workflowsOf(repo).flatMap(({ file, data, jobs }) => jobs.flatMap(({ job, steps }) => [data, job, ...steps].flatMap((part) => Object.entries(part.env ?? {}).map(([name, value]) => ({ file, part, name, value: String(value) })))));
  return some(steps, 'variables in workflows').filter(({ name, value }) => name.startsWith('VITE_') && !value.includes('${{'))
    .map(({ file, part, name }) => ({ file, line: lineOf(part.env, name), message: `sets a fixed ${name}, so only GitHub checks this version of the site; set it in the npm script that builds it` }));
}

/** The image holds everything the server loads, and the site built from the same commit. */
export function imageContents(repo) {
  return some(repo.files.filter((file) => posix.basename(file) === 'Dockerfile'), 'Dockerfiles').flatMap((file) => {
    const lines = repo.text(file).replace(/\\\n/g, '  ').split('\n');
    const copies = lines.flatMap((line) => { const words = /^COPY\s/i.test(line) ? line.trim().split(/\s+/).slice(1).filter((word) => !word.startsWith('--')) : []; return words.slice(0, -1).map((from) => ({ from: clean(from), to: clean(words.at(-1)) })); });
    const has = (name) => copies.some(({ from }) => inside(name, from));
    const start = /^CMD\s*\[\s*"node",\s*"([^"]+)"/im.exec(repo.text(file))?.[1];
    const entry = some(repo.files.filter((name) => start && copies.some(({ from, to }) => inside(name, from) && `/${posix.join(to, posix.relative(from, name))}`.endsWith(`/${start}`))), `the program ${file} starts`);
    const missing = loadedBy(repo, entry).filter((name) => !has(name)).map((name) => `${name}, which the server loads,`);
    if (isDir(repo, 'web') && !has('web/dist/index.html')) missing.push('the built site (web/dist)');
    return missing.map((what) => ({ file, line: 1, message: `does not copy ${what} into the image; it would run with another version of it, or with none` }));
  });
}

/** Whether a list of patterns leaves a file out: the last line that fits decides, `!` takes the file back in. */
function leavesOut(patterns, file, { anywhere = false } = {}) {
  const parts = file.split('/');
  const above = parts.map((_, index) => parts.slice(0, index + 1).join('/'));
  let out = false;
  for (const line of patterns.split('\n').map((text) => text.trim()).filter((text) => text && !text.startsWith('#'))) {
    const pattern = line.replace(/^!/, '').replace(/\/$/, '');
    // Git looks for a name without a folder everywhere, Docker only at the top.
    const glob = globToRegExp(anywhere && !pattern.includes('/') ? `**/${pattern}` : pattern.replace(/^\//, ''));
    if (above.some((name) => glob.test(name))) out = !line.startsWith('!');
  }
  return out;
}
/** What only exists on one machine: the files the `.example` files stand for or name, and databases with what SQLite writes beside them. */
export function localFiles(repo) {
  const listed = (file) => (repo.files.includes(file) ? repo.text(file) : '');
  const examples = repo.files.filter((file) => file.endsWith('.example')).map((file) => file.slice(0, -'.example'.length));
  // A template can stand for a file with another name, and says so in its first lines or in the guide beside it.
  const told = repo.files.filter((file) => file.endsWith('.example') || /^deploy\/.*\.(?:md|ya?ml|sh)$/.test(file)).flatMap((file) => [...repo.text(file).matchAll(/(?<![\w./-])[\w-]+\.env\b(?!\.\w)/g)]
    .map(([name]) => posix.join(examples.some((one) => posix.dirname(one) === posix.dirname(file)) ? posix.dirname(file) : examples.map((one) => posix.dirname(one)).find((dir) => dir.startsWith(`${posix.dirname(file)}/`)) ?? posix.dirname(file), name)));
  const databases = repo.files.filter((file) => /^(server|deploy)\//.test(file) && !TEST_FILE.test(file)).flatMap((file) => repo.text(file).match(/[\w-]+\.sqlite3?\b/g) ?? []);
  const local = [...new Set([...examples, ...told, ...examples.filter((file) => posix.basename(file) === '.env').map((file) => `${file}.local`), ...databases.flatMap((name) => ['', '-wal', '-shm'].map((end) => name + end))])];
  const findings = some(local, 'local files').filter((file) => !leavesOut(listed('.gitignore'), file, { anywhere: true }))
    .map((file) => ({ file: '.gitignore', line: 1, message: `does not name ${file}, which belongs to one machine; the next \`git add\` would publish it` }));
  for (const file of repo.files.filter((name) => posix.basename(name) === 'Dockerfile')) {
    const copied = repo.text(file).split('\n').flatMap((line) => (/^COPY\s/i.test(line) ? line.trim().split(/\s+/).slice(1, -1).filter((word) => !word.startsWith('--')) : [])).map(clean).filter((from) => isDir(repo, from) || from === 'web/dist');
    for (const name of new Set(local.map((entry) => posix.basename(entry)))) {
      // Also where a later line takes one folder back in.
      const back = [...listed('.dockerignore').matchAll(/^\s*!(\S+)/gm)].map(([, file]) => clean(file)).filter((file) => posix.basename(file) === name);
      const open = copied.filter((from) => [name, `folder/${name}`].map((inner) => posix.join(from, inner)).concat(back.filter((entry) => inside(entry, from))).some((entry) => !leavesOut(listed('.dockerignore'), entry)));
      if (open.length) findings.push({ file: '.dockerignore', line: 1, message: `lets ${name} into the image when it lies in ${open.join(', ')} (${file} copies the whole folder)` });
    }
  }
  return findings;
}

/** Pages whose HTML the edge may change. */
const EDGE_MAY_CHANGE = { 'index.html': 'wait-for-release.mjs compares the start page by its assets, so a script added by the edge does not stop a release' };
/** Every other HTML page forbids the edge to add its own scripts to it. */
export function htmlHeaders(repo, dist = []) {
  const rules = [];
  for (const line of repo.text('web/public/_headers').split('\n')) {
    if (/^[^\s#]/.test(line)) rules.push({ pattern: globToRegExp(line.trim().replaceAll('*', '**')), headers: '' }); else if (rules.length) rules.at(-1).headers += `${line}\n`;
  }
  const pages = [...new Set([...repo.files.filter((file) => /^web\/(?!src\/).*\.html$/.test(file)).map((file) => file.replace(/^web\/(public\/)?/, '')), ...dist])];
  const findings = some(pages, 'HTML pages').filter((page) => !EDGE_MAY_CHANGE[page]).flatMap((page) => {
    const url = `/${page}`.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
    return rules.some(({ pattern, headers }) => pattern.test(url) && /^\s*Cache-Control:.*\bno-transform\b/im.test(headers)) ? []
      : [{ file: 'web/public/_headers', line: 1, message: `no rule sends "Cache-Control: … no-transform" for ${url}; Cloudflare may add its analytics script to that page` }];
  });
  for (const page of Object.keys(EDGE_MAY_CHANGE)) if (!pages.includes(page)) findings.push({ file: 'web/public/_headers', line: 1, message: `EDGE_MAY_CHANGE in check-repo.mjs names ${page}, which is gone` });
  return findings;
}

/** What the first page loads besides the workbench. Everything else has to be loaded on demand. */
const FIRST_PAGE = ['AnalyticsControl', 'AppErrorBoundary', 'CloseButton', 'HintLayer', 'LanguageSwitch', 'Modal', 'ThemeButton', 'UsageConsent'];
export function firstPageImports(repo) {
  const loaded = loadedBy(repo, some(repo.files.filter((file) => file === 'web/src/main.jsx'), 'web/src/main.jsx'), { lazy: false });
  const views = loaded.filter((file) => /^web\/src\/components\/(?!workbench\/).*\.jsx$/.test(file));
  return some(views, 'components of the first page').filter((file) => !FIRST_PAGE.includes(posix.basename(file, '.jsx'))).map((file) => ({ file, line: 1,
    message: 'is part of the first page load; import it with lazy(() => import(…)) where it is opened, or add it to FIRST_PAGE in check-repo.mjs if every visitor sees it at once' }));
}

/** Members that only tests use and that hold no rule of their own, each with its reason. */
const ONLY_TESTS = {
  'Blockchain.getActiveMiner': 'names the miner in a test; reads the same list as getActiveMiners()',
  'Blockchain.calculateConfirmedBalance': 'a sum over coinsOf(), which the program uses',
};
/** Tests check the code the app runs. A method only tests call is a second version that drifts from the first. */
export function unusedMembers(repo, known = ONLY_TESTS) {
  const program = repo.files.filter((file) => JS.test(file) && /^(?:web\/src|server\/src|shared)\//.test(file) && !/__tests__|\.test\./.test(file));
  const code = new Map(program.map((file) => [file, repo.text(file).replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, (note) => note.replace(/[^\n]/g, ' '))]));
  const all = [...code.values()].join('\n');
  // What a base class calls is not visible here, so a class that extends another is left out.
  const members = [...code].flatMap(([file, text]) => [...text.matchAll(/^( *)(?:export (?:default )?)?class ([\w$]+) \{\n([\s\S]*?)^\1\}/gm)].flatMap(({ index, 1: indent, 2: owner, 3: body }) => {
    const first = lineAt(text, index) + 1;
    return body.split('\n').flatMap((line, at) => { const name = new RegExp(`^${indent}  (?:static |async |get |set |\\*)*([A-Za-z_$][\\w$]*)\\s*[(=]`).exec(line)?.[1]; return name && name !== 'constructor' ? [{ file, line: first + at, owner, name }] : []; });
  }));
  const unused = some(members, 'classes of the program').filter(({ name }) => !new RegExp(`[.]${plain(name)}(?![\\w$])|['"]${plain(name)}['"]|[{,]\\s*${plain(name)}\\s*[,}:=]`).test(all));
  return [
    ...unused.filter(({ owner, name }) => !known[`${owner}.${name}`]).map(({ file, line, owner, name }) => ({ file, line, message: `${owner}.${name} is not used by the program, at most by tests; test what the program runs and remove it` })),
    ...Object.keys(known).filter((entry) => !unused.some(({ owner, name }) => entry === `${owner}.${name}`)).map((entry) => ({ file: '.github/scripts/check-repo.mjs', line: 1, message: `ONLY_TESTS names ${entry}, which is gone or in use` })),
  ];
}

const MEDIA = /\.(?:png|jpe?g|gif|webp|avif|mp4|webm|mov|woff2?)$/;
/** Comments and spaces do not change a picture. */
function sourceHash(repo, sources) {
  const hash = createHash('sha256');
  for (const source of sources) for (const file of some(repo.files.filter((name) => globToRegExp(source).test(name)), source)) {
    hash.update(`${file}\0`).update(MEDIA.test(file) ? repo.bytes(file) : repo.text(file).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '').replace(/\s+/g, ' '));
  }
  return hash.digest('hex').slice(0, 16);
}
/** A picture or clip made from the app names its sources and is looked at again when they change. */
export function generatedFiles(repo) {
  const declared = Object.entries(JSON.parse(repo.text(GENERATED)));
  const media = some(repo.files.filter((file) => MEDIA.test(file)), 'pictures and clips');
  const findings = media.filter((file) => !declared.some(([glob]) => globToRegExp(glob).test(file))).map((file) => ({ file, line: 1, message: `add it to ${GENERATED}: drawn by hand, or made from which sources` }));
  for (const [glob, { sources, hash, how, original }] of declared) {
    const line = lineAt(repo.text(GENERATED), repo.text(GENERATED).indexOf(JSON.stringify(glob)));
    if (!media.some((file) => globToRegExp(glob).test(file))) findings.push({ file: GENERATED, line, message: `${glob} matches no file` });
    else if (!original && sourceHash(repo, sources) !== hash) findings.push({ file: GENERATED, line, message: `the sources of ${glob} have changed since it was made. Compare it with the app; if it no longer fits: ${how}. Then run check-repo.mjs --write-hashes` });
  }
  return findings;
}

/** What the server writes to its log about a request, and the words both privacy policies use for it. */
const LOGGED = {
  'new Date(started).toISOString()': ['the time', 'Zeitpunkt'], 'new Date(now()).toISOString()': ['the time', 'Zeitpunkt'],
  method: ['the requested path', 'aufgerufener Pfad'], routeName: ['the requested path', 'aufgerufener Pfad'],
  'res.statusCode': ['the result', 'Ergebnis'], 'now() - started': ['the result', 'Ergebnis'], category: ['the result', 'Ergebnis'],
};
export function loggedFields(repo) {
  const logs = some(repo.files.filter((file) => /^server\/src\/.*\.js$/.test(file)).flatMap((file) => [...repo.text(file).matchAll(/(?<![\w.])log\(`((?:[^`\\]|\\.)*)`/g)]
    .map((match) => ({ file, line: lineAt(repo.text(file), match.index), fields: [...match[1].matchAll(/\$\{([^}]*)\}/g)].map((field) => field[1].trim()) }))), 'log lines of the server');
  const policies = [['web/public/privacy.html', 0, /[^.>]*\blog\b[^.<]*/g], ['web/public/de/privacy.html', 1, /[^.>]*Protokoll[^.<]*/g]]
    .map(([file, language, sentence]) => ({ file, language, text: (repo.text(file).match(sentence) ?? []).join(' ') }));
  return logs.flatMap(({ file, line, fields }) => fields.flatMap((field) => {
    if (!LOGGED[field]) return [{ file, line, message: `logs \${${field}} about a request; say so in both privacy policies and add the words to LOGGED in check-repo.mjs` }];
    return policies.filter(({ language, text }) => !text.includes(LOGGED[field][language])).map((policy) => ({ file: policy.file, line: 1, message: `does not say that the server's log keeps "${LOGGED[field][policy.language]}" (${file}:${line})` }));
  }));
}

/** Packages that demand each other's versions are updated in one pull request, major versions too. */
export function dependabotGroups(repo) {
  const file = '.github/dependabot.yml';
  const updates = parseYaml(repo.text(file)).updates.filter((entry) => entry['package-ecosystem'] === 'npm');
  return some(updates, 'npm in dependabot.yml').flatMap((entry) => {
    const dir = clean(entry.directory.replace(/^\//, '') || '.');
    const { dependencies = {}, devDependencies = {} } = JSON.parse(repo.text(packageFile(dir)));
    const locked = JSON.parse(repo.text(clean(posix.join(dir, 'package-lock.json')))).packages;
    const names = Object.keys({ ...dependencies, ...devDependencies });
    const links = names.flatMap((name) => Object.keys(locked[`node_modules/${name}`]?.peerDependencies ?? {}).filter((peer) => names.includes(peer)).map((peer) => [name, peer]));
    const groups = Object.entries(entry.groups ?? {}).map(([name, group]) => ({ name, major: !group['update-types'] || group['update-types'].includes('major'),
      fits: (item) => group.patterns.some((glob) => globToRegExp(glob.replaceAll('*', '**')).test(item)) && !(group['exclude-patterns'] ?? []).some((glob) => globToRegExp(glob.replaceAll('*', '**')).test(item)) }));
    // Dependabot puts a package into the first group that takes it.
    const groupOf = (name) => groups.find((group) => group.major && group.fits(name))?.name;
    const apart = some(links, `packages with peer ranges in ${dir}`).filter(([name, peer]) => !groupOf(name) || groupOf(name) !== groupOf(peer));
    return [...new Set(apart.map(([, peer]) => peer))].map((peer) => ({ file, line: lineOf(entry, 'groups'),
      message: `a major update of ${peer} comes alone, but ${apart.filter((link) => link[1] === peer).map(([name]) => name).join(', ')} must fit its version; put them into one group for all update types` }));
  });
}

// ---------------------------------------------------------------- documents

const documents = (repo) => some(repo.files.filter((file) => file.endsWith('.md')), 'documents');
const isRecord = (file) => file.startsWith('docs/adr/'); // a decision of its day; only its links have to work
/** The text with code blocks and shown markers blanked out, so that lines stay lines. */
const prose = (text) => text.replace(/^```[\s\S]*?^```|`[^`]+`/gm, (code) => (/^```|<!--/.test(code) ? code.replace(/[^\n]/g, ' ') : code));
const codeSpans = (text) => [...prose(text).matchAll(/`([^`]+)`/g)].map((match) => ({ code: match[1], line: lineAt(text, match.index), index: match.index }));
const FILE_NAME = /^(?:[\w@.*-]+\/)*[\w@.*-]+\.(?:mjs|cjs|jsx?|ts|jsonc?|css|html|md|ya?ml|sh|py|txt|mp4|png|webp)(?::\d+(?:-\d+)?)?$|^(?:[\w@.-]+\/)+$|^(?:web|server|shared|deploy|docs|tests|\.github)\/[\w@./*-]+$/;

/** Every file and folder a document names exists, and so does every link and every ADR. */
export function docPaths(repo) {
  const slug = (title) => title.trim().toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replaceAll(' ', '-');
  const exists = (name) => { const pattern = new RegExp(`(?:^|/)${globToRegExp(name.replace(/\/$/, '')).source.slice(1, -1)}(?:$|/)`); return repo.files.some((file) => pattern.test(file)); };
  const known = new Map();
  return some(documents(repo).flatMap((file) => {
    const text = repo.text(file);
    const named = codeSpans(text).flatMap(({ code, line }) => code.split(/[\s,;]+/).filter((word) => FILE_NAME.test(word) && !(isRecord(file) && !word.includes('/'))).map((word) => ({ word, line })));
    const paths = named.map(({ word, line }) => {
      const [name, , last] = /^(.*?)(?::(?:\d+-)?(\d+))?$/.exec(word.replace(/^\.\//, '')).flatMap((part, index) => (index === 1 ? [part, ''] : index ? [part] : []));
      if (!known.has(name)) known.set(name, exists(name) || repo.ignored(name) || repo.ignored(posix.join(posix.dirname(file), name)));
      const short = last && known.get(name) && repo.files.filter((item) => item.endsWith(name)).every((item) => repo.text(item).split('\n').length < Number(last));
      return { ok: known.get(name) && !short, file, line, message: short ? `${word} is beyond the end of the file` : `names ${name}, which does not exist` };
    });
    const links = [...prose(text).matchAll(/\]\((?!https?:|mailto:)([^)\s#]*)(?:#([^)\s]*))?\)/g)].map(([, target, anchor], index, all) => {
      const to = target ? clean(posix.join(posix.dirname(file), target)) : file;
      const there = repo.files.includes(to) || isDir(repo, to);
      const headings = there && anchor && to.endsWith('.md') ? [...prose(repo.text(to)).matchAll(/^#+\s+(.+)$/gm)].map((match) => slug(match[1])) : null;
      return { ok: there && (!headings || headings.includes(anchor)), file, line: lineAt(text, text.indexOf(`](${all[index][0].slice(2)}`)), message: `links to ${target}${anchor ? `#${anchor}` : ''}, which does not exist` };
    });
    const decisions = [...prose(text).matchAll(/\bADR (\d{4})\b/g)].map((match) => ({ ok: repo.files.some((name) => name.startsWith(`docs/adr/${match[1]}-`)), file, line: lineAt(text, match.index), message: `names ADR ${match[1]}, which docs/adr/ does not have` }));
    return [...paths, ...links, ...decisions];
  }), 'paths in documents').filter(({ ok }) => !ok).map(({ file, line, message }) => ({ file, line, message }));
}

/** The same for the files that comments in the code point to. */
export function commentPaths(repo) {
  const pattern = /(?:\/\/|\/\*|^\s*\*|#)[^\n]*?(?<![\w/.-])((?:\.\.\/)*(?:web|server|shared|deploy|docs|tests|\.github)\/[\w./-]+\.(?:md|mjs|cjs|jsx?|json|css|yml|sh|py)\b)/gm;
  return some(repo.files.filter((file) => /\.(?:[cm]?jsx?|css|ya?ml|py|sh)$|(?:^|\/)Dockerfile$/.test(file) && !OWN.test(file)).flatMap((file) => [...repo.text(file).matchAll(pattern)]
    .map((match) => ({ file, line: lineAt(repo.text(file), match.index + match[0].length), name: match[1].replace(/^(?:\.\.\/)+/, '') }))), 'files named in comments')
    .filter(({ name }) => !repo.files.some((file) => file === name || file.endsWith(`/${name}`)) && !repo.ignored(name)).map(({ file, line, name }) => ({ file, line, message: `points to ${name}, which does not exist` }));
}

/** Every npm script a document tells the reader to run exists. */
export function docScripts(repo) {
  const packages = repo.files.filter((file) => posix.basename(file) === 'package.json').map((file) => posix.dirname(file));
  const all = packages.flatMap((dir) => Object.keys(scriptsOf(repo, dir)));
  const families = new Set(all.filter((name) => name.includes(':')).map((name) => name.split(':')[0]));
  return some(documents(repo).filter((file) => !isRecord(file)).flatMap((file) => {
    const text = repo.text(file);
    const blocks = [...text.matchAll(/^```sh\n([\s\S]*?)^```/gm)].map((match) => ({ code: match[1], line: lineAt(text, match.index) + 1 }));
    return [...blocks, ...codeSpans(text)].flatMap(({ code, line }) => [
      ...withScripts({ ...repo, files: [] }, shell(code.replace(/<[^>]*>/g, 'x'), line), '.').filter((command) => command.script).map((command) => ({ name: command.script, dir: command.package, line: command.line })),
      ...(/^[a-z]+:[a-z-]+$/.test(code) && families.has(code.split(':')[0]) ? [{ name: code, dir: '.', line }] : []),
    ]).map(({ name, dir, line }) => ({ ok: dir === '.' ? all.includes(name) : Object.hasOwn(scriptsOf(repo, dir) ?? {}, name), file, line, message: `names the npm script "${name}", which ${dir === '.' ? 'no package.json' : packageFile(dir)} has` }));
  }), 'npm scripts in documents').filter(({ ok }) => !ok).map(({ file, line, message }) => ({ file, line, message }));
}

const CODE_FILE = /\.(?:[cm]?jsx?|ts|css|html|jsonc?|ya?ml|py|sh|example)$|(?:^|\/)(?:Dockerfile|_headers)$/;
/** Every function, constant, variable and CSS token a document names exists in the code. */
export function docIdentifiers(repo) {
  const code = repo.files.filter((file) => CODE_FILE.test(file) && !/package-lock\.json$/.test(file) && !OWN.test(file));
  const words = new Set(code.flatMap((file) => repo.text(file).match(/--[\w-]+|[A-Za-z_$][\w$]*/g) ?? []));
  const has = (name) => (name.endsWith('*') ? [...words].some((word) => word.startsWith(name.slice(0, -1))) : words.has(name));
  return some(documents(repo).filter((file) => !isRecord(file)).flatMap((file) => {
    const text = repo.text(file);
    const lines = text.split('\n');
    return codeSpans(text).filter(({ line }) => !/https:\/\/github\.com\//.test(lines[line - 1])).flatMap(({ code: span, line }) => span.split(/[\s,;]+/)
      .filter((word) => !FILE_NAME.test(word) && !/^[/#~]|^https?:|[<…]/.test(word))
      .flatMap((word) => word.match(/(?<![\w-])--[a-z][\w-]*\*?|[A-Za-z_$][\w$]*/g) ?? [])
      .filter((name) => (name.startsWith('--') ? !/\bnpm\b|\bnode\b|\bdocker\b|\.mjs\b/.test(span) : /[a-z][A-Z]|_[A-Z]|^[A-Z]{2}[A-Z0-9_]{2,}$/.test(name)))
      .map((name) => ({ name, file, line })));
  }), 'names in documents').filter(({ name }) => !has(name)).map(({ name, file, line }) => ({ file, line, message: `names ${name}, which the code does not have` }));
}

// A label may hold changing parts: numbers, names, a placeholder.
const CHANGING = /\{[^}]*\}|#?\b[NkK]\b|#?\d[\d.,/]*(?:\s?(?:s|B|min|h|d)\b)?|<[^>]*>|[·→↑½…+/×]|\b(?:Alice|Bob|Chris|Hal|Dorian|Laszlo|RogerThat\w*)\b/;
/** Every label a document quotes stands in the app. The texts of the app are the keys of its German catalogs and the lessons. */
export function docLabels(repo) {
  const catalogs = repo.files.filter((file) => /^web\/src\/i18n\/[a-z]{2}\/.*\.json$/.test(file));
  const sources = catalogs.length ? catalogs.flatMap((file) => Object.keys(JSON.parse(repo.text(file)))) : repo.files.filter((file) => /^web\/src\/.*\.jsx?$/.test(file) && !file.includes('__tests__')).map(repo.text);
  const others = repo.files.filter((file) => /^web\/(?!src\/).*\.html$|^web\/src\/lessons\/|^\.github\/workflows\//.test(file) && !MEDIA.test(file)).map(repo.text);
  const texts = [...sources, ...others].join('\n').replace(/\s+/g, ' ');
  // "Next: {title}" stands for "Next: Sealed pages": what fills the slot is a text of the app itself.
  const keys = new Set(catalogs.length ? sources : []);
  const slots = [...keys].filter((key) => /\{[^}]*\}/.test(key)).map((key) => new RegExp(`^${key.split(/\{[^}]*\}/).map(plain).join('(.+)')}$`));
  const isFilled = (label) => slots.some((slot) => slot.exec(label)?.slice(1).every((value) => keys.has(value) || !/\p{L}/u.test(value)));
  return some(documents(repo).filter((file) => !isRecord(file)).flatMap((file) => {
    const text = repo.text(file);
    const flat = prose(text).replace(/`[^`]*`/g, (span) => ' '.repeat(span.length)).replace(/<!--[\s\S]*?-->/g, (note) => note.replace(/[^\n]/g, ' '));
    const quoted = [...flat.matchAll(/"([^"\n]{2,}(?:\n[^"\n]+){0,2})"/g)].filter(({ index }) => !notALabel(flat, index));
    // Bold text in a sentence is a label when it starts like one; at the start of a paragraph it is a heading.
    const bold = [...flat.matchAll(/(?<=[\w,;:.)(“] ?\n? {0,4})\*\*([A-Z][^*]*?[^*.:!?])\*\*/g)].filter(({ index }) => !/(?:^|\n)\s*(?:[-*]|\d+\.|\|)?\s*$/.test(flat.slice(0, index)));
    // A document may also quote its own headings and terms.
    const own = [...text.matchAll(/^(?:#+ (.+)|\s*(?:[-*]|\d+\.) \*\*([^*]+)\*\*)/gm)].map((match) => (match[1] ?? match[2]).replace(/\s+/g, ' ')).join('\n');
    return [...quoted, ...bold].map((match) => ({ file, line: lineAt(flat, match.index), label: match[1].replace(/\s+/g, ' ').trim() })).filter(({ label }) => !own.includes(label));
  }), 'labels in documents').flatMap(({ file, line, label }) => {
    const said = (part) => !/\p{L}{2}/u.test(part) || texts.includes(part);
    const missing = isFilled(label) ? [] : label.split(/(?<=[.!?]) /).filter((sentence) => !isFilled(sentence)).flatMap((sentence) => sentence.split(CHANGING))
      .map((part) => part.trim()).filter((part) => !said(part) && !part.split(',').every((piece) => said(piece.trim())));
    return missing.length ? [{ file, line, message: `quotes "${label}", but the app does not say "${missing[0]}"` }] : [];
  });
}
/** A bad example: the column "Instead of", or a quote after "not", "no" or "never". */
function notALabel(text, index) {
  if (/\b(?:not|no|never(?:\s+\w+){0,4})\s+$/i.test(text.slice(0, index))) return true;
  const start = text.lastIndexOf('\n', index) + 1;
  if (text[start] !== '|') return false;
  const header = /(?:^|\n)(\|[^\n]*)\n\|[-| :]+\n(?:\|[^\n]*\n)*$/.exec(text.slice(0, start))?.[1] ?? '';
  return header.split('|')[text.slice(start, index).split('|').length - 1]?.trim() === 'Instead of';
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const NUMBER = `(?:\\d[\\d,._]*|${WORDS.join('|')})`;
const toNumber = (text) => (WORDS.includes(text.toLowerCase()) ? WORDS.indexOf(text.toLowerCase()) : Number(text.replace(/[,_]|\.$/g, '')));
/** Numbers that repeat something from the code: they say where it stands, in a comment behind them. */
const COUNTED = new RegExp(`\\b(${NUMBER})(?:[ -]+)(?:KiB|MiB|missions?\\b|guided experiments|course scenes)`, 'gi');
/**
 * `215 KiB <!-- = web/scripts/check-bundle.mjs: ['js', # * 1024] -->`: # is the number in that file.
 * `twenty missions <!-- = web/src/lib/missions.js, count: chapter: ' -->`: how often that text stands there.
 * `MAX_MINERS` (6) needs no comment, the constant has a name.
 */
export function docNumbers(repo) {
  const constants = new Map();
  for (const file of repo.files.filter((name) => JS.test(name) && !name.includes('__tests__'))) for (const [, name, value] of repo.text(file).matchAll(/^(?:export )?const ([A-Z][A-Z0-9_]+) = ([^;\n]+);/gm)) constants.set(name, value);
  const valueOf = (name) => { const sum = (constants.get(name) ?? '').replace(/\b[A-Z][A-Z0-9_]+\b/g, valueOf).replaceAll('_', ''); return /^[\d\s.+*-]+$/.test(sum) ? sum.replaceAll('-', '+-1*').split('+').reduce((all, part) => all + part.split('*').reduce((product, factor) => product * Number(factor), 1), 0) : NaN; };
  return some(documents(repo).filter((file) => !isRecord(file)).flatMap((file) => {
    const text = repo.text(file);
    const flat = prose(text);
    const found = [];
    for (const match of flat.matchAll(/`([A-Z][A-Z0-9_]+)`(?:\s+\(|\s*=\s*)(\d[\d,._]*)/g)) if (!Number.isNaN(valueOf(match[1]))) found.push({ index: match.index, says: match[2], is: valueOf(match[1]), where: match[1] });
    for (const match of flat.matchAll(/<!-- = (\S+?)(?:: (.+?)|, count: (.+?)) -->/g)) {
      const says = [...flat.slice(0, match.index).slice(-120).matchAll(new RegExp(`\\b${NUMBER}\\b`, 'gi'))].at(-1)?.[0];
      const source = repo.files.includes(match[1]) ? repo.text(match[1]) : '';
      const is = match[3] ? source.split(match[3]).length - 1 : toNumber(new RegExp(plain(match[2]).replace('#', '(\\d[\\d_,.]*)')).exec(source)?.[1] ?? '');
      found.push({ index: match.index, says: says ?? '', is: is || NaN, where: match[1] });
    }
    for (const match of flat.matchAll(COUNTED)) if (!/^[^.|]{0,80}?<!-- = /s.test(flat.slice(match.index + match[0].length))) found.push({ index: match.index, says: match[1], where: null });
    return found.map((item) => ({ ...item, file, line: lineAt(text, item.index) }));
  }), 'numbers in documents').flatMap(({ file, line, says, is, where }) => {
    if (!where) return [{ file, line, message: `says ${says}, a number from the code; write behind it where it comes from: <!-- = file: text with # for the number --> or <!-- = file, count: text -->` }];
    if (Number.isNaN(is)) return [{ file, line, message: `the number behind ${says} is no longer found in ${where}` }];
    return toNumber(says) === is ? [] : [{ file, line, message: `says ${says}, but it is ${is} in ${where}` }];
  });
}

/** Nobody writes that the site is "in English" and forgets the other languages it has. */
export function docLanguages(repo) {
  const codes = [...new Set(repo.files.map((file) => /^web\/src\/i18n\/([a-z]{2})\//.exec(file)?.[1]).filter(Boolean))];
  const others = some(codes, 'translations of the app').map((code) => new Intl.DisplayNames(['en'], { type: 'language' }).of(code));
  return documents(repo).filter((file) => !isRecord(file)).flatMap((file) => {
    const text = repo.text(file);
    const flat = prose(text).replace(/`[^`]*`/g, (span) => ' '.repeat(span.length));
    // "English" as a language of its own, not as an adjective ("an English phrase").
    return [...flat.matchAll(/(?<=^|[.!?:|]\s|\n\s*\n)[^.!?|]*?\bEnglish(?:[ -](?:only|language|interface|site|app|simulator))?(?=\s*(?:[.,;:!?)|]|$|\n\s*\n))[^.!?|]*/gm)]
      .filter(([sentence]) => !others.every((name) => sentence.includes(name))).map((match) => ({ file, line: lineAt(text, match.index + match[0].indexOf('English')), message: `speaks of English alone, but the app is also in ${others.join(' and ')}` }));
  });
}

const publishes = ({ commands }) => commands.some((command) => READ_BACK.some((kind) => kind.publishes(command)));
/** What a publishing job does, without versions and comments. */
function jobHash({ job, steps, commands }) {
  const facts = [job.if, job.needs, job['runs-on'], ...steps.map((step) => step.uses?.replace(/@.*/, '')), ...commands.filter(({ trail }) => trail.length === 0).map(({ words }) => words.join(' '))];
  return createHash('sha256').update(JSON.stringify(facts)).digest('hex').slice(0, 8);
}
/**
 * A sentence about what a merge publishes names the job it describes and is read again when that job changes:
 * `<!-- describes .github/workflows/web.yml deploy 1a2b3c4d -->`.
 */
export function docReleases(repo) {
  const jobs = some(workflowsOf(repo).flatMap((workflow) => workflow.jobs).filter(publishes), 'publishing jobs');
  const findings = [];
  const described = new Set();
  for (const file of documents(repo).filter((name) => !isRecord(name))) {
    const text = repo.text(file);
    for (const match of prose(text).matchAll(/<!-- describes (\S+) (\S+) (\S+) -->/g)) {
      const target = jobs.find((job) => job.file === match[1] && job.name === match[2]);
      const line = lineAt(text, match.index);
      if (!target) findings.push({ file, line, message: `describes the job "${match[2]}" in ${match[1]}, which publishes nothing or is gone; correct the text` });
      else if (jobHash(target) !== match[3]) findings.push({ file, line, message: `the job "${match[2]}" in ${match[1]} has changed since this was written; read the text again, then write ${jobHash(target)}` });
      if (target) described.add(target);
    }
    for (const match of prose(text).matchAll(/(?:^|\n\s*\n|\n(?=- ))((?:(?!\n\s*\n|\n- )[\s\S])*?\b(?:[Aa]|[Ee]very|[Ee]ach)\s+(?:successful push run|merge)\b(?:(?!\n\s*\n|\n- )[\s\S])*)/g)) {
      if (/publish|\blive\b|release|artifact/i.test(match[1]) && !match[1].includes('<!-- describes ')) findings.push({ file, line: lineAt(text, match.index + match[0].search(/\b(?:successful push run|merge)\b/)),
        message: `says what a merge publishes; name the job behind it: ${jobs.map((job) => `<!-- describes ${job.file} ${job.name} ${jobHash(job)} -->`).join(' or ')}` });
    }
  }
  for (const job of jobs) if (!described.has(job)) findings.push({ file: job.file, line: job.line, message: `the job "${job.name}" publishes something, but no document describes it` });
  return findings;
}

export const RULES = {
  gitlinks, 'workflow-files': workflowFiles, 'workflow-is-checked': workflowIsChecked, 'inputs-are-watched': inputsAreWatched, 'tests-run': testsRun, 'required-checks': requiredChecks,
  'prepared-on-pull-requests': preparedOnPullRequests, 'published-is-read-back': publishedIsReadBack, 'published-in-order': publishedInOrder, 'job-timeouts': jobTimeouts, 'no-apt-in-jobs': noAptInJobs,
  'node-version': nodeVersion, 'playwright-image': playwrightImage, 'production-env': productionEnv, 'same-build': sameBuild, 'image-contents': imageContents, 'local-files': localFiles, 'html-headers': htmlHeaders,
  'first-page-imports': firstPageImports, 'unused-members': unusedMembers, 'generated-files': generatedFiles, 'logged-fields': loggedFields, 'dependabot-groups': dependabotGroups,
  'doc-paths': docPaths, 'comment-paths': commentPaths, 'doc-scripts': docScripts, 'doc-identifiers': docIdentifiers, 'doc-labels': docLabels, 'doc-numbers': docNumbers,
  'doc-languages': docLanguages, 'doc-releases': docReleases,
};

/** Runs one rule. A rule that cannot look is a finding of its own. */
export function check(name, repo, ...options) {
  try { return RULES[name](repo, ...options).map((finding) => ({ rule: name, ...finding })); } catch (error) { return [{ rule: name, file: '', line: 0, message: `cannot check: ${error.message}` }]; }
}

// ---------------------------------------------------------------- with the network

/** Accepted advisories, each for one lock file. After that day, or in another part of the repository, the finding is back. */
export const ACCEPTED_ADVISORIES = [
  { id: 'GHSA-848j-6mx2-7j84', file: 'package-lock.json', until: '2027-06-30', reason: 'elliptic in the historical terminal program: keys of a demo on the reader\'s own machine, no fixed version' },
];
/** What reaches visitors has no open advisory, fixed or not; a tool has no serious one that an update would solve. */
export function advisories(reports, today, accepted = ACCEPTED_ADVISORIES) {
  return some(reports, 'lock files').flatMap(({ file, runtime, all }) => {
    const open = (report, wanted) => Object.values(report.vulnerabilities).filter(wanted).flatMap(({ name, via, severity, fixAvailable }) => via.filter((cause) => typeof cause === 'object')
      .map((cause) => ({ id: /GHSA-[\w-]+/.exec(cause.url)?.[0] ?? cause.url, message: `${name}: ${cause.title} (${severity}, ${cause.url}); ${fixAvailable ? 'an update fixes it' : 'no fix, replace the package'}` })));
    const found = new Map([...open(runtime, () => true), ...open(all, ({ severity, fixAvailable }) => /high|critical/.test(severity) && fixAvailable)].map((entry) => [entry.id, entry]));
    return [...found.values()].filter(({ id }) => !accepted.some((entry) => entry.id === id && entry.file === file && entry.reason && entry.until >= today)).map(({ message }) => ({ rule: 'advisories', file, line: 1, message }));
  });
}
function auditReports(root, repo, wanted) {
  const audit = (dir, ...args) => { try { return JSON.parse(execFileSync('npm', ['audit', '--json', '--package-lock-only', ...args], { cwd: path.join(root, dir), stdio: ['ignore', 'pipe', 'ignore'] })); } catch (error) { return JSON.parse(error.stdout); } };
  return repo.files.filter((file) => posix.basename(file) === 'package-lock.json' && (!wanted.length || wanted.includes(file))).map((file) => {
    const [runtime, all] = [audit(posix.dirname(file), '--omit=dev'), audit(posix.dirname(file))];
    if (!runtime.vulnerabilities || !all.vulnerabilities) throw new Error(`npm audit gave no answer for ${file}`);
    return { file, runtime, all };
  });
}
/** The longest successful run of each job among its last ten. */
function measuredMinutes(root, repo) {
  const gh = (route, query) => execFileSync('gh', ['api', `repos/{owner}/{repo}/actions/${route}`, '--jq', query], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  return Object.fromEntries(workflowsOf(repo).map(({ file, jobs }) => {
    const usual = {}, ids = new Map(jobs.map(({ name, job }) => [job.name ?? name, name]));
    for (const id of gh(`workflows/${posix.basename(file)}/runs?status=success&per_page=10`, '.workflow_runs[].id')) {
      for (const row of gh(`runs/${id}/jobs?per_page=100`, '.jobs[] | select(.conclusion == "success") | [.name, ((.completed_at | fromdate) - (.started_at | fromdate)) / 60] | @tsv')) {
        const [shown, minutes] = row.split('\t');
        // The parts of one job are called "job (moves, 2/3)"; the longest of them counts.
        const name = ids.get(shown) ?? ids.get(shown.replace(/ \(.*\)$/, '')) ?? shown;
        usual[name] = Math.max(usual[name] ?? 0, Math.round(Number(minutes) * 10) / 10);
      }
    }
    // A job without a recent success keeps the time that is written down.
    return [posix.basename(file), { ...USUAL_MINUTES[posix.basename(file)], ...usual }];
  }));
}

function main(args) {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const option = (name) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : undefined);
  const flag = (name) => (args.includes(name) ? Boolean(args.splice(args.indexOf(name), 1)) : false);
  const [ref, dist, write] = [option('--ref'), option('--dist'), flag('--write-hashes')];
  const [withAdvisories, withDurations] = [flag('--advisories'), flag('--durations')];
  const lockFiles = withAdvisories ? args.splice(0) : [];
  const names = args.length || withAdvisories || withDurations ? args : Object.keys(RULES);
  const unknown = names.filter((name) => !RULES[name]);
  if (unknown.length) throw new Error(`no such rule: ${unknown.join(', ')}`);
  const repo = gitRepo(root, ref);
  if (write) {
    const declared = JSON.parse(repo.text(GENERATED));
    for (const entry of Object.values(declared)) if (entry.sources) entry.hash = sourceHash(repo, entry.sources);
    writeFileSync(path.join(root, GENERATED), `${JSON.stringify(declared, null, 2)}\n`);
    return;
  }
  const pages = dist ? some(readdirSync(path.resolve(dist), { recursive: true }).map(String).filter((file) => file.endsWith('.html')), `HTML files in ${dist}`) : [];
  const findings = names.flatMap((name) => check(name, repo, ...(name === 'html-headers' ? [pages] : [])));
  if (withAdvisories) findings.push(...advisories(auditReports(root, repo, lockFiles), new Date().toISOString().slice(0, 10)));
  if (withDurations) findings.push(...jobTimeouts(repo, measuredMinutes(root, repo)).map((finding) => ({ rule: 'job-timeouts, measured', ...finding })));
  for (const { rule, file, line, message } of findings) console.log(process.env.GITHUB_ACTIONS ? `::error file=${file},line=${line},title=${rule}::${message}` : `${file}:${line}  ${rule}: ${message}`);
  console.log(findings.length ? `${findings.length} findings` : `${[...names, ...(withAdvisories ? ['advisories'] : []), ...(withDurations ? ['durations'] : [])].length} rules, ${repo.files.length} files: nothing to report`);
  process.exitCode = findings.length ? 1 : 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
