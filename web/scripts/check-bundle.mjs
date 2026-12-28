import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = resolve(process.argv[2] || fileURLToPath(new URL('../dist', import.meta.url)));
const manifest = JSON.parse(await readFile(`${dist}/.vite/manifest.json`, 'utf8'));
const entries = Object.keys(manifest).filter(key => manifest[key].isEntry);
assert.ok(entries.length, 'Build manifest has no entry');
const files = new Set();
const visited = new Set();
function collect(key) {
  if (visited.has(key)) return;
  visited.add(key);
  const chunk = manifest[key];
  assert.ok(chunk, `Missing static dependency ${key}`);
  files.add(chunk.file);
  for (const css of chunk.css || []) files.add(css);
  for (const dependency of chunk.imports || []) collect(dependency);
}
entries.forEach(collect);
const sizes = { js: 0, css: 0 };
for (const file of files) {
  const kind = file.endsWith('.js') ? 'js' : file.endsWith('.css') ? 'css' : null;
  if (kind) sizes[kind] += gzipSync(await readFile(resolve(dist, file))).length;
}
// 202,993 bytes JS (gzip) with one curve library and no Node polyfills. A second one adds about 58,000.
// Two pull requests that each fit can exceed the limit together, and then the website is not published.
// So a pull request leaves room for the next one.
const reserve = process.env.GITHUB_EVENT_NAME === 'pull_request' ? { js: 3 * 1024, css: 512 } : { js: 0, css: 0 };
for (const [kind, limit] of /** @type {const} */ ([['js', 215 * 1024], ['css', 25 * 1024]])) {
  assert.ok(sizes[kind] <= limit - reserve[kind], `The ${kind} that every visitor loads first has ${sizes[kind]} bytes (gzip), the limit is ${limit}${reserve[kind] ? `, and a pull request leaves ${reserve[kind]} free` : ''}`);
}
const scripts = (await readdir(resolve(dist, 'assets'))).filter(file => file.endsWith('.js'));
assert.ok(scripts.length, 'Build has no JavaScript assets');
for (const file of scripts) {
  const script = await readFile(resolve(dist, 'assets', file), 'utf8');
  assert.ok(script.trimEnd().endsWith(`//# sourceMappingURL=${file}.map`), `Missing source map reference in ${file}`);
  const map = JSON.parse(await readFile(resolve(dist, 'assets', `${file}.map`), 'utf8'));
  assert.ok(map.sources?.length && map.mappings, `Invalid source map for ${file}`);
}
console.log(JSON.stringify({ initialGzipBytes: sizes, files: [...files], sourceMaps: scripts.length }));
