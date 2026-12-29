// Chooses the release the site goes back to, and waits until the site serves it.
//
// Cloudflare keeps the last versions of the site, each with all its files, and can switch back in
// seconds. `wrangler rollback` alone takes the deployment before the current one: called twice, it
// returns to the broken release. Here the way only leads back, past every release somebody already
// left. The release job writes its commit into the tag of a version; the first step of a release
// (both-releases.mjs) has no tag and is never a target.
//
//   node .github/scripts/rollback.mjs choose <site> <versions.json> <deployments.json> [commit]
//   node .github/scripts/rollback.mjs wait <site> <commit>
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { publishedCommit } from './release-order.mjs';

const COMMIT = /^[0-9a-f]{40}$/;
/** The message of a rollback, by which the next one knows what was left. */
export const MESSAGE = 'Roll back from';
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The releases among the versions, newest first. */
const releasesIn = (versions) => versions.map(({ id, number, annotations }) => ({ id, number, commit: annotations?.['workers/tag'] ?? '' }))
  .filter(({ commit }) => COMMIT.test(commit)).sort((a, b) => b.number - a.number);

/** The release the site shows. A page too broken to name its commit is what this is for: then the deployment tells. */
function currentRelease(releases, deployments, live) {
  if (live) return releases.find(({ commit }) => commit === live);
  const latest = [...deployments].sort((a, b) => a.created_on.localeCompare(b.created_on)).at(-1);
  return releases.find(({ id }) => latest?.versions.some((version) => version.version_id === id)) ?? releases[0];
}

/** @returns {{ id: string, commit: string, from: string }} the version to go back to, and the commit that is left */
export function choose({ versions, deployments, live, wanted = '' }) {
  const releases = releasesIn(versions);
  const current = currentRelease(releases, deployments, live);
  const from = live ?? current?.commit ?? 'unknown';
  const known = releases.map(({ commit }) => commit).join(', ') || 'none';
  if (wanted) {
    if (!COMMIT.test(wanted)) throw new Error(`"${wanted}" is not a full commit hash`);
    if (wanted === from) throw new Error(`the site already serves ${wanted}`);
    const found = releases.find(({ commit }) => commit === wanted);
    if (!found) throw new Error(`Cloudflare's last versions hold no release of ${wanted}. They hold: ${known}`);
    return { ...found, from };
  }
  if (!current) throw new Error(`the site serves ${from}, which is not among the last releases; name the commit to go back to. Known: ${known}`);
  const left = new Set(deployments.map(({ annotations }) => annotations?.['workers/message'] ?? '')
    .filter((message) => message.startsWith(MESSAGE)).map((message) => message.slice(MESSAGE.length).trim()));
  const target = releases.find(({ number, commit }) => number < current.number && commit !== from && !left.has(commit));
  if (!target) throw new Error(`there is no earlier release to go back to. Known: ${known}`);
  return { ...target, from };
}

/** The servers change one after another, so one matching answer is no proof. */
export async function waitForCommit({ commit, read, rounds = 5, pauseMs = 3000, tries = 40, log = console.log }) {
  let complete = 0;
  for (let attempt = 1; attempt <= tries && complete < rounds; attempt += 1) {
    if (attempt > 1) await pause(pauseMs);
    const seen = await Promise.all(Array.from({ length: 4 }, read));
    complete = seen.every((entry) => entry === commit) ? complete + 1 : 0;
    log(complete ? `the site serves ${commit} (${complete}/${rounds})` : `the site still answers with ${[...new Set(seen)].join(', ')}`);
  }
  if (complete < rounds) throw new Error(`the site does not serve ${commit} everywhere`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, site, ...rest] = process.argv.slice(2);
  try {
    if (command === 'choose') {
      const [versions, deployments] = rest.slice(0, 2).map((file) => JSON.parse(readFileSync(file, 'utf8')));
      const { id, commit, from } = choose({ versions, deployments, live: await publishedCommit(site), wanted: rest[2]?.trim() });
      console.log(`The site serves ${from}. It goes to ${commit}.`);
      if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `version=${id}\ncommit=${commit}\nmessage=${MESSAGE} ${from}\n`);
    } else if (command === 'wait') await waitForCommit({ commit: rest[0], read: () => publishedCommit(site) });
    else throw new Error('usage: rollback.mjs choose <site> <versions.json> <deployments.json> [commit] | wait <site> <commit>');
  } catch (error) {
    console.log(`::error::${error.message}`);
    process.exit(1);
  }
}
