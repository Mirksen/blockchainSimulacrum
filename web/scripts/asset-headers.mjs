// Workers applies path rules even on a 404. List the exact files of this release so
// a missing chunk or a page can never inherit a year of caching from a wildcard.
// https://developers.cloudflare.com/workers/static-assets/headers/
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_RULES = 100;
const CACHE = '  Cache-Control: public, max-age=31536000, immutable';

export function assetHeaders(root) {
  const dist = join(root, 'dist');
  const base = readFileSync(join(root, 'public', '_headers'), 'utf8');
  assert.ok(!existsSync(join(root, 'public', 'assets')), 'Only Vite may add files to /assets/');
  assert.doesNotMatch(base, /^\s*Cache-Control:.*\bimmutable\b/im, 'Only the generated rules may mark assets immutable');
  const listed = new Set();
  const first = new Set();
  for (const name of ['manifest.json', 'lessons.json']) {
    const manifest = JSON.parse(readFileSync(join(dist, '.vite', name), 'utf8'));
    const chunks = Object.values(manifest);
    assert.ok(chunks.some(chunk => chunk.isEntry), `Missing entry in ${name}`);
    for (const chunk of chunks) {
      for (const path of [chunk.file, ...chunk.css ?? [], ...chunk.assets ?? []]) {
        if (!path.startsWith('assets/')) continue;
        listed.add(path);
        if (chunk.isEntry) first.add(path);
      }
    }
  }

  // Maps follow the JS filename. Editing just a comment can change the map alone.
  const files = new Set();
  for (const entry of readdirSync(join(dist, 'assets'), { withFileTypes: true })) {
    assert.ok(entry.isFile(), `Unexpected asset ${entry.name}`);
    if (entry.name.endsWith('.map')) continue;
    assert.match(entry.name, /^[\w.-]+-[\w-]{8}\.(?!html?$)[a-z0-9]+$/i, 'Expected a Vite content hash');
    files.add(`assets/${entry.name}`);
  }
  assert.ok(files.size, 'Build has no fingerprinted assets');
  assert.deepEqual(files, listed, 'The built assets and both Vite manifests must agree');

  // Reserve room for the original rules and both entry points. Excess files keep
  // their normal ETag revalidation if the site ever outgrows the header limit.
  const room = MAX_RULES - base.split('\n').filter(line => /^[^\s#]/.test(line)).length;
  assert.ok(room >= first.size, 'No room for the entry points in _headers');
  const paths = [...new Set([...first, ...[...files].sort()])];
  if (paths.length > room) console.warn('Assets left on revalidation:', paths.slice(room));
  return base.trimEnd() + '\n' + paths.slice(0, room).map(path => `\n/${path}\n${CACHE}\n`).join('');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const web = fileURLToPath(new URL('..', import.meta.url));
  writeFileSync(join(web, 'dist', '_headers'), assetHeaders(web));
}
