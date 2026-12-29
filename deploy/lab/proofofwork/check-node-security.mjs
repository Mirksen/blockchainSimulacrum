// The image pins one Node version, so a security release reaches the public server only when
// somebody raises it. Dependabot proposes every new version; this says when one cannot wait.
//
//   node deploy/lab/proofofwork/check-node-security.mjs    (network: nodejs.org, GitHub)
import { readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const RELEASES = 'https://nodejs.org/dist/index.json';
const SCHEDULE = 'https://raw.githubusercontent.com/nodejs/Release/main/schedule.json';

/** The Node version the image runs. */
export function nodeOf(/** @type {string} */ dockerfile) {
  const version = /^FROM node:(\d+\.\d+\.\d+)-alpine@sha256:[0-9a-f]{64}$/m.exec(dockerfile)?.[1];
  if (!version) throw new Error('the Dockerfile names no full Node version with its digest');
  return version;
}

const numbers = (/** @type {string} */ version) => version.replace(/^v/, '').split('.').map(Number);

/**
 * Why this version must not stay, or nothing. A version or line the sources do not know is an
 * error: a check that finds nothing to compare must not pass.
 * @param {string} version
 * @param {{ releases: { version: string, date: string, security: boolean }[], schedule: Record<string, { end: string }>, today: string }} known
 */
export function reasonsToUpdate(version, { releases, schedule, today }) {
  const [major, minor, patch] = numbers(version);
  const line = releases.filter((release) => numbers(release.version)[0] === major);
  const end = schedule[`v${major}`]?.end;
  if (!line.some((release) => release.version === `v${version}`) || !end) throw new Error(`Node ${version} is not in the lists of nodejs.org`);
  const fixes = line.filter((release) => {
    const [, itsMinor, itsPatch] = numbers(release.version);
    return release.security && (itsMinor > minor || (itsMinor === minor && itsPatch > patch));
  });
  return [
    ...fixes.map((release) => `Node ${version} lacks the security release ${release.version} of ${release.date}`),
    ...(end <= today ? [`Node ${major} gets no security releases since ${end}`] : []),
  ];
}

async function json(/** @type {string} */ url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}

// The real path: called through a link, the script would otherwise check nothing and pass.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const version = nodeOf(readFileSync(new URL('./Dockerfile', import.meta.url), 'utf8'));
  const [releases, schedule] = await Promise.all([json(RELEASES), json(SCHEDULE)]);
  const reasons = reasonsToUpdate(version, { releases, schedule, today: new Date().toISOString().slice(0, 10) });
  for (const reason of reasons) console.error(`::error file=deploy/lab/proofofwork/Dockerfile::${reason}`);
  if (reasons.length) process.exitCode = 1; else console.log(`Node ${version} has every security release of its line`);
}
