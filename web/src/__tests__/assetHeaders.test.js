import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assetHeaders } from '../../scripts/asset-headers.mjs';

const base = '/*\n  X-Content-Type-Options: nosniff\n/lessons/*\n  Cache-Control: no-transform\n';
const main = 'assets/index-aBCd12_3.js';
const css = 'assets/index-12345-xY.css';
const worker = 'assets/powSearch.worker-A1b2c3d4.js';
const lesson = 'assets/lessons-abcde123.js';
const rules = text => text.split('\n').filter(line => line.startsWith('/assets/'));
let root;
const put = (path, contents = '') => writeFileSync(join(root, path), contents);

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'cache-rules-'));
  for (const dir of ['public', 'dist/.vite', 'dist/assets']) mkdirSync(join(root, dir), { recursive: true });
  put('public/_headers', base);
  put('dist/.vite/manifest.json', JSON.stringify({ app: { isEntry: true, file: main, css: [css], assets: [worker] } }));
  put('dist/.vite/lessons.json', JSON.stringify({ lessons: { isEntry: true, file: lesson } }));
  for (const file of [main, css, worker, lesson, main + '.map', 'index.html', 'vite.svg']) put('dist/' + file);
});
afterEach(() => { vi.restoreAllMocks(); rmSync(root, { recursive: true }); });

describe('immutable asset headers', () => {
  it('only caches the exact versioned outputs of both builds, including workers', () => {
    const headers = assetHeaders(root);
    expect(headers.startsWith(base)).toBe(true);
    expect(rules(headers).sort()).toEqual([main, css, worker, lesson].map(path => '/' + path).sort());
    expect(headers.match(/max-age=31536000, immutable/g)).toHaveLength(4);
  });

  it('rejects copied, unversioned, extra and missing files', () => {
    mkdirSync(join(root, 'public/assets'));
    put('public/assets/copied-A1b2C3d4.js');
    expect(() => assetHeaders(root)).toThrow(/Only Vite/);
    rmSync(join(root, 'public/assets'), { recursive: true });
    put('dist/assets/plain.js');
    expect(() => assetHeaders(root)).toThrow(/content hash/);
    rmSync(join(root, 'dist/assets/plain.js'));
    put('dist/assets/copied-A1b2C3d4.js');
    expect(() => assetHeaders(root)).toThrow(/manifests/);
    rmSync(join(root, 'dist/assets/copied-A1b2C3d4.js'));
    rmSync(join(root, 'dist', lesson));
    expect(() => assetHeaders(root)).toThrow(/manifests/);
  });

  it('keeps both entry points when only the first 100 rules fit', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const extra = Array.from({ length: 100 }, (_, i) => ({ file: `assets/chunk-${String(i).padStart(8, '0')}.js` }));
    for (const chunk of extra) put('dist/' + chunk.file);
    put('dist/.vite/lessons.json', JSON.stringify([{ isEntry: true, file: lesson }, ...extra]));
    const paths = rules(assetHeaders(root));
    expect(paths).toHaveLength(98);
    expect(paths).toContain('/' + lesson);
    expect(paths).toContain('/' + main);
    expect(warn).toHaveBeenCalledOnce();
  });
});
