/**
 * Which texts of the app arrive only with a part that is loaded on demand. Read from the
 * sources: what a file imports is there at once, what it gets through `import('…')` is not.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const files = new Map();

function read(file) {
  if (!files.has(file)) {
    const source = readFileSync(file, 'utf8');
    const targets = pattern => [...source.matchAll(pattern)].map(([, path]) => locate(dirname(file), path)).filter(Boolean);
    files.set(file, { source, now: targets(/^(?:import|export)\b[^;'"]*['"](\.[^'"]+)['"]/gm), later: targets(/\bimport\(\s*['"](\.[^'"]+)['"]/g) });
  }
  return files.get(file);
}

function locate(folder, path) {
  const base = resolve(folder, path);
  return ['', '.js', '.jsx'].map(end => base + end).find(file => /\.jsx?$/.test(file) && existsSync(file)) ?? null;
}

/** Every file reached from `start`, through `import` statements and with `later` also on demand. */
function reach(start, { later = false } = {}) {
  const seen = new Set(start);
  for (const file of seen) {
    for (const next of [...read(file).now, ...(later ? read(file).later : [])]) seen.add(next);
  }
  return seen;
}

const parts = new Map();

/** Whether the parts that `imports` (paths as in the test at `file`) load on demand bring `text`, and nothing else does. */
export function comesLater(file, imports, text) {
  const start = imports.map(path => locate(dirname(file), path)).filter(Boolean).sort();
  const key = start.join();
  if (!parts.has(key)) {
    const now = reach(start);
    const all = reach(start, { later: true });
    parts.set(key, { now: [...now], later: [...all].filter(part => !now.has(part)) });
  }
  const { now, later } = parts.get(key);
  // The text as a whole, in quotes or between tags; `{}` stands for a value filled in.
  const whole = text.split('{}').map(part => part.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&')).join(String.raw`\$?\{[^}]+\}`);
  const written = new RegExp(String.raw`['"\`>]\s*${whole}\s*['"\`<]`);
  const has = part => written.test(read(part).source);
  return later.some(has) && !now.some(has);
}
