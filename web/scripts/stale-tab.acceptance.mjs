import assert from 'node:assert/strict';
import { atOnce, eventually, expect, openContext, pageIn, workbench } from './workbench.helpers.mjs';

// A tab that was open during a release: its own code parts are gone from the server. It must
// load the new version with the chain intact, and must not reload when only a part is missing.
const savedBlock = page => page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('proofofwork-chain')).blocks[0]).match(/"hash":"([0-9a-f]{64})"/)?.[1] ?? '');

export async function verifyStaleTab(browser, base) {
  const open = async released => {
    const errors = [];
    const context = await openContext(browser, 'returning', { viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce', locale: 'en-US', telemetry: async route => {
      if (route.request().method() === 'POST' && route.request().postDataJSON().event === '$exception') errors.push(route.request().postDataJSON().properties.source);
      await route.fulfill({ json: { status: 1 }, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type' } });
    } });
    const page = await pageIn(context);
    page.setDefaultTimeout(15000);
    const part = /\/assets\/PoolPanel-[\w-]+\.js$/;
    let documents = 0;
    let checks = 0;
    /** @type {(value?: unknown) => void} */
    let answer = () => {};
    const held = new Promise(resolve => { answer = resolve; });
    page.on('request', request => { if (request.isNavigationRequest()) documents++; });
    // eslint-disable-next-line playwright/no-networkidle -- the tab has loaded every part it preloads before the release
    await page.goto(base, { waitUntil: 'networkidle' });
    const bench = workbench(page);
    await page.getByRole('button', { name: 'Start demo', exact: true }).click();
    await bench.tile(1).waitFor();
    const block = await eventually(async () => {
      const block = await savedBlock(page);
      assert.match(block, /^[0-9a-f]{64}$/);
      return block;
    });
    // From here on the server has another version, until the tab loads its document again.
    const gone = route => (documents > 1 ? route.continue() : route.fulfill({ status: 404, body: '' }));
    await context.route(part, gone);
    if (released) await context.route(url => url.pathname === '/', route => (route.request().isNavigationRequest() ? route.continue()
      : route.fulfill({ contentType: 'text/html', body: '<script type="module" src="/assets/index-released.js"></script>' })));
    else await context.route(url => url.pathname === '/', async route => {
      if (!route.request().isNavigationRequest()) { checks++; await held; }
      await route.continue();
    });
    await page.evaluate(() => { location.hash = '#/pool'; });
    return { context, page, bench, block, errors, answer, checks: () => checks, documents: () => documents };
  };
  const [stale, broken] = await Promise.all([open(true), open(false)]);
  try {
    // The shell already names the route while its separate panel bundle is loading.
    await stale.page.getByRole('heading', { name: 'Leaderboard', exact: true, level: 2 }).waitFor();
    assert.equal(stale.documents(), 2, 'A tab older than the release did not reload exactly once');
    await eventually(async () => assert.equal(new URL(stale.page.url()).hash, '#/pool'));
    await stale.page.evaluate(() => { location.hash = '#/'; });
    await stale.bench.tile(1).waitFor();
    await eventually(async () => assert.equal(await savedBlock(stale.page), stale.block, 'The chain did not survive the reload'));
    assert.deepEqual(stale.errors, [], 'A recovered tab reported an application error');

    await broken.page.getByRole('status').filter({ hasText: 'Checking for a new version…' }).waitFor();
    broken.answer();
    await expect(broken.page.getByRole('heading', { name: 'The simulator stopped unexpectedly' })).toBeFocused();
    await atOnce(() => {
      assert.equal(broken.checks(), 1, 'The status line asked for the version again');
      assert.equal(broken.documents(), 1, 'A missing part of the current version caused a reload');
      // Only a build with a project token reports errors.
      assert.deepEqual(broken.errors, process.env.EXPECT_POSTHOG === '1' ? ['react'] : []);
    }, { page: broken.page, after: 500 });
  } finally { await Promise.all([stale.context.close(), broken.context.close()]); }
  return ['A tab older than the release loads the new version once and keeps its chain; a missing part of the current version names the check, then shows the error'];
}
