// Decides whether a release job may publish its commit: never an older one over a newer one.
//
// The checks of two merges run side by side and take minutes, and a failed run can be started
// again days later. So the job of an older commit can come last. This asks the site which
// commit it serves, and GitHub whether that one already contains the commit of this run.
//
// A newer commit that is not live does not count: it may not touch the site, or its checks may
// have failed, and then this release is still the best one there is.
//
//   GITHUB_TOKEN=… node .github/scripts/release-order.mjs https://proofofwork.fyi <commit> <owner/repo>
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { get } from './wait-for-release.mjs';

const TRIES = 3;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The commit is the only text of 40 hex digits in the start script (VITE_APP_RELEASE).
export const commitIn = (script) => {
  const found = new Set([...script.matchAll(/(["'`])([0-9a-f]{40})\1/g)].map((match) => match[2]));
  return found.size === 1 ? [...found][0] : null;
};

/** The commit the site serves, or null if it does not say. */
export async function publishedCommit(baseURL, { fetchFile = get, pauseMs = 3000 } = {}) {
  for (let attempt = 1; attempt <= TRIES; attempt += 1) {
    const page = await fetchFile(new URL('/', baseURL).href);
    const entry = page.status === 200 && /\/assets\/index-[\w-]+\.js/.exec(page.body.toString('utf8'))?.[0];
    const script = entry && await fetchFile(new URL(entry, baseURL).href);
    const commit = script && script.status === 200 ? commitIn(script.body.toString('utf8')) : null;
    if (commit) return commit;
    if (attempt < TRIES) await pause(pauseMs);
  }
  return null;
}

/** How `published` stands to `commit` for GitHub: ahead, behind, identical, diverged, or unknown to the repository. */
export async function compareOnGitHub(repository, commit, published, { fetchImpl = fetch, token, pauseMs = 3000 } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    let problem;
    try {
      const answer = await fetchImpl(`https://api.github.com/repos/${repository}/compare/${commit}...${published}?per_page=1`, {
        headers: { accept: 'application/vnd.github+json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, signal: AbortSignal.timeout(20_000),
      });
      if (answer.status === 404) return 'unknown';
      if (answer.ok) return (await answer.json()).status;
      problem = `GitHub answered ${answer.status}`;
    } catch (error) { problem = error.message; }
    if (attempt === TRIES) throw new Error(`cannot tell whether ${published} is newer than ${commit}: ${problem}. Start this job again.`);
    await pause(pauseMs);
  }
}

/**
 * Only a site that is certainly ahead stops the release. One that does not name its commit may
 * be broken, and one from outside this history was published by hand: the release replaces both.
 * @returns {Promise<{ publish: boolean, message: string }>}
 */
export async function decide({ commit, published, compare }) {
  if (!published) return { publish: true, message: '::warning::The site does not say which commit it serves; publishing this one.' };
  const relation = await compare(commit, published);
  if (relation === 'ahead') return { publish: false, message: `::notice::Not published: the site already serves ${published}, which contains this commit (${commit}). To go back to an older state, revert the merge.` };
  if (relation === 'identical' || relation === 'behind') return { publish: true, message: `The site serves ${published}; this commit is ${relation === 'identical' ? 'the same' : 'newer'}.` };
  if (relation === 'diverged' || relation === 'unknown') return { publish: true, message: `::warning::The site serves ${published}, which is not part of this history; publishing ${commit}.` };
  throw new Error(`unexpected comparison "${relation}"`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [baseURL, commit, repository] = process.argv.slice(2);
  try {
    if (!/^[0-9a-f]{40}$/.test(commit ?? '') || !repository) throw new Error('usage: release-order.mjs <site> <commit> <owner/repo>');
    const published = await publishedCommit(baseURL);
    const { publish, message } = await decide({ commit, published,
      compare: (own, live) => compareOnGitHub(repository, own, live, { token: process.env.GITHUB_TOKEN }) });
    console.log(message);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `publish=${publish}\npublished=${published ?? ''}\n`);
  } catch (error) {
    console.log(`::error::${error.message}`);
    process.exit(1);
  }
}
