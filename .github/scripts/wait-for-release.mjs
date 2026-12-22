// Waits until a freshly published site serves this build everywhere it answers from.
//
// A new version reaches Cloudflare's servers one after another. For some seconds one request
// gets the new index.html and the next one, for a script that page loads, gets a server that
// does not have it yet: the page stays empty. One matching index.html is therefore no proof.
// This check asks for the start page and every asset of the build, each over a new connection
// (so not always from the same server), and needs several complete rounds in a row.
//
// The start page counts by the assets it loads, not by its bytes: in some regions Cloudflare
// adds its analytics script to the HTML. The entry script holds the release, so its name
// changes with every commit.
//
//   node .github/scripts/wait-for-release.mjs https://proofofwork.fyi web/dist
import { readdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const INDEX_REQUESTS = 4;
const PARALLEL = 12;

// One GET without connection reuse. A failed connection counts as a miss, not as a crash.
export function get(url) {
  return new Promise((resolve) => {
    const request = (url.startsWith('https:') ? https : http).get(url, { agent: false, timeout: 10_000 }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, body: Buffer.concat(chunks) }));
      response.on('error', (error) => resolve({ status: error.code ?? 'error' }));
    });
    request.on('timeout', () => request.destroy(Object.assign(new Error('timeout'), { code: 'timeout' })));
    request.on('error', (error) => resolve({ status: error.code ?? 'error' }));
  });
}

// The hashed assets a page loads, in order.
const assetsOf = (html) => html.toString('utf8').match(/\/assets\/[\w.-]+/g) ?? [];
const sameBytes = (expected) => (body) => body.equals(expected);

// The start page and the hashed assets; source maps are never loaded by a visitor.
export function releaseFiles(dist) {
  const assets = readdirSync(path.join(dist, 'assets')).filter((name) => !name.endsWith('.map')).sort();
  if (assets.length === 0) throw new Error(`${dist} holds no assets`);
  const loaded = assetsOf(readFileSync(path.join(dist, 'index.html'))).join();
  if (!loaded) throw new Error(`${dist}/index.html loads no assets`);
  return [
    ...Array.from({ length: INDEX_REQUESTS }, () => ({ url: '/', matches: (body) => assetsOf(body).join() === loaded })),
    ...assets.map((name) => ({ url: `/assets/${name}`, matches: sameBytes(readFileSync(path.join(dist, 'assets', name))) })),
  ];
}

async function missesOf(files, baseURL, fetchFile) {
  const queue = [...files];
  const misses = [];
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      const { status, body } = await fetchFile(new URL(file.url, baseURL).href);
      if (status !== 200) misses.push(`${file.url} answered ${status}`);
      else if (!file.matches(body)) misses.push(`${file.url} differs`);
    }
  }));
  return misses;
}

export async function waitForRelease({ baseURL, dist, rounds = 5, pauseMs = 3000, timeoutMs = 150_000, fetchFile = get, log = console.log }) {
  const files = releaseFiles(dist);
  const started = Date.now();
  let complete = 0;
  let misses = [];
  while (Date.now() - started < timeoutMs) {
    misses = await missesOf(files, baseURL, fetchFile);
    complete = misses.length ? 0 : complete + 1;
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    log(`${seconds}s: ${misses.length ? `${misses.length} of ${files.length} requests miss this build, e.g. ${misses[0]}` : `complete (${complete}/${rounds})`}`);
    if (complete >= rounds) return;
    await new Promise((resolve) => setTimeout(resolve, pauseMs));
  }
  throw new Error(`${baseURL} does not serve this build completely: ${misses.slice(0, 3).join('; ') || `only ${complete} complete rounds`}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [baseURL, dist] = process.argv.slice(2);
  try {
    await waitForRelease({ baseURL, dist });
  } catch (error) {
    console.log(`::error::${error.message}`);
    process.exit(1);
  }
}
