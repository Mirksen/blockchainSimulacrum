// Puts the files of two releases together, so that the site can change from one to the other
// without a gap.
//
// Cloudflare's servers get a new version one after another. For up to a minute a page from one
// server asks another for a script that is not there yet, or not any more: the visitor sees an
// empty page. A release therefore goes out in two steps, and every file a page can ask for is on
// every server in both of them:
//   1. <bridge>: the pages of the site as it is, with the assets of both releases.
//   2. <dist>: the new pages, again with the assets of both. Tabs that are still open keep working.
//
//   node .github/scripts/both-releases.mjs <previous> <dist> <bridge>
import { cpSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** Copies the assets that are missing. Their names hold a hash, so the same name is the same file. */
function addAssets(from, to) {
  const present = new Set(readdirSync(path.join(to, 'assets')));
  const missing = readdirSync(path.join(from, 'assets')).filter((name) => !present.has(name));
  for (const name of missing) cpSync(path.join(from, 'assets', name), path.join(to, 'assets', name));
  return missing.length;
}

/** @returns {{ added: number, kept: number } | null} null if the files of the previous release are not at hand */
export function joinReleases({ previous, dist, bridge }) {
  if (!existsSync(path.join(previous, 'index.html'))) return null;
  cpSync(previous, bridge, { recursive: true, errorOnExist: true, force: false });
  return { added: addAssets(dist, bridge), kept: addAssets(previous, dist) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [previous, dist, bridge] = process.argv.slice(2);
  const joined = joinReleases({ previous, dist, bridge });
  console.log(joined ? `${joined.added} new files join the site before its pages change, ${joined.kept} old ones stay for open tabs.`
    : '::warning::The files of the published release are not at hand, so this one goes out in a single step. Visitors may miss a file for up to a minute.');
}
