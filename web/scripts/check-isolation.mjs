// Static check that the browser scripts never reach the live pool or the analytics host
// (issue #112). Rules:
// (a) a script under web/scripts that creates a browser context or page calls isolateNetwork;
// (b) only workbench.helpers.mjs spells the pool or analytics host (also checked in the
//     live-browser workflow, whose inline script imports the helper);
// (c) the helper's POOL_HOST is the default pool host of src/lib/poolApi.js.
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { POOL_HOST, TELEMETRY_HOST } from './workbench.helpers.mjs';

const web = fileURLToPath(new URL('..', import.meta.url));
const repo = join(web, '..');
const scripts = join(web, 'scripts');
const HELPER = join(scripts, 'workbench.helpers.mjs');
const SELF = fileURLToPath(import.meta.url);
const WORKFLOW = join(repo, '.github', 'workflows', 'live-browser.yml');
const POOL_MODULE = join(web, 'src', 'lib', 'poolApi.js');

// Host names to search for, taken from the helper so this file spells neither. The analytics
// needle drops the region label (eu.) so that any PostHog ingestion region is caught.
const poolHostname = new URL(POOL_HOST).hostname;
const telemetryHostname = new URL(TELEMETRY_HOST).hostname.split('.').slice(1).join('.');
const HOSTS = [poolHostname, telemetryHostname];

const failures = [];
const fail = (rule, file, message) => failures.push(`rule (${rule}) ${relative(repo, file)}: ${message}`);

const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const path = join(dir, entry.name);
  return entry.isDirectory() ? walk(path) : [path];
});

const files = walk(scripts);
let creators = 0;

// (a) Whoever creates a page or context isolates it.
for (const file of files.filter(path => path.endsWith('.mjs') && path !== HELPER && path !== SELF)) {
  const text = readFileSync(file, 'utf8');
  if (!text.includes('newContext(') && !text.includes('newPage(')) continue;
  creators += 1;
  if (!text.includes('isolateNetwork(')) {
    fail('a', file, 'creates a browser context or page (newContext/newPage) but never calls isolateNetwork(');
  }
}

// (b) No host literal outside the helper. Backslashes are dropped first so that a regular
// expression such as api\.example\.org counts as a literal too.
for (const file of [...files.filter(path => path !== HELPER), WORKFLOW]) {
  const text = readFileSync(file, 'utf8');
  const plain = text.replaceAll('\\', '');
  for (const host of HOSTS) {
    if (text.includes(host) || plain.includes(host)) {
      fail('b', file, `spells the host ${host}; import POOL_HOST/TELEMETRY_HOST or call isolateNetwork from ${basename(HELPER)} instead`);
    }
  }
}

// (c) The helper isolates the host the app actually talks to. poolApi.js reads import.meta.env
// and cannot be imported in Node, so its default is read from the source text.
const poolSource = readFileSync(POOL_MODULE, 'utf8');
const match = /VITE_POOL_API\s*\|\|\s*(['"`])([^'"`]+)\1/.exec(poolSource);
if (!match) {
  fail('c', POOL_MODULE, 'no default pool host found (expected `VITE_POOL_API || \'<url>\'`)');
} else {
  const appHost = match[2].replace(/\/+$/, '');
  if (appHost !== POOL_HOST) {
    fail('c', HELPER, `POOL_HOST is ${POOL_HOST} but ${relative(repo, POOL_MODULE)} defaults to ${appHost}`);
  }
}

if (failures.length) {
  console.error(`Network isolation check failed (see issue #112):\n${failures.map(line => `  ${line}`).join('\n')}`);
  process.exit(1);
}
console.log(`Network isolation check passed: ${creators} scripts create a page or context and isolate it; no host literal outside ${basename(HELPER)}; POOL_HOST matches ${basename(POOL_MODULE)}.`);
