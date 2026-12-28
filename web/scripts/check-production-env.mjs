// What the site reads from its build. A missing value switches the feature behind it off
// without a word, so a release does not start without them.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';

const env = loadEnv('production', fileURLToPath(new URL('..', import.meta.url)), 'VITE_');
for (const name of ['VITE_POSTHOG_PROJECT_TOKEN', 'VITE_APP_RELEASE']) {
  assert.ok(env[name], `Set ${name} before a release (see README, Hosting on Cloudflare)`);
}
