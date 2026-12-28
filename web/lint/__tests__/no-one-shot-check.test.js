import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';
import { testRule } from './testRule.js';

testRule('no-one-shot-check', {
  good: [
    // Web-first, and the retry for what it has no matcher for.
    "await expect(page.locator('html'), 'the theme').toHaveAttribute('data-theme', 'dark');",
    'await eventually(async () => assert.equal((await progress(page)).step, 0));',
    'await eventually(async () => { const box = await notice.boundingBox(); assert.ok(box.y < 150); });',
    'await expect(async () => { assert.equal(await tiles.count(), 3); }).toPass({ timeout: 5000 });',
    'await expect.poll(() => tiles.count()).toBe(3);',
    // Compared with an earlier value, the check still waits for the new one.
    'const before = await tiles.count(); await stop.click(); await eventually(async () => assert.equal(await tiles.count(), before + 1));',
    'await expect(page.locator(`[data-txid="${await row.getAttribute("data-txid")}"]`)).toBeFocused();',
    // Said on purpose.
    "await atOnce(async () => assert.equal(await tiles.count(), 2, 'Pause commits no block'), { page, after: 1000 });",
    // Nothing here was read from the page.
    'const errors = []; page.on("pageerror", error => errors.push(error.message)); assert.deepEqual(errors, []);',
    'const response = await fetch(base); assert.equal(response.status, 200);',
    'page.waitForResponse(answer => { assert.ok(answer.url()); return true; });',
    'const { page, errors } = await open(); assert.deepEqual(errors, []); async function open() { const page = await start(); return { page, errors: [], n: await page.locator("a").count() }; }',
    // The helper reads, waits and hands the value over.
    'const start = await position.evaluate(left); await resting(row => assert.ok(row.left > start));',
  ],
  bad: [
    // The saved progress was read before the app had written it.
    "await back.click(); assert.equal((await progress(page)).step, 0, 'Navigation cannot advance the mission');",
    // The focus arrived a moment later.
    "assert.equal(await page.locator(COACH).evaluate(node => node.contains(document.activeElement)), true, 'focus');",
    // The notice was replaced between finding and measuring it.
    "const notice = await page.locator('.wb-announce').boundingBox(); assert.ok(notice.y < 150);",
    // The width before the top bar had folded, the scroll position before the wheel had moved it.
    `for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const size = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
      assert.ok(size.scroll <= size.width);
    }`,
    'const rowLeft = () => mobile.evaluate(() => band.scrollLeft); await mobile.mouse.wheel(-400, 0); const swiped = await rowLeft(); assert.ok(swiped < 50);',
    // Collected first, checked later.
    'const seen = []; for (const width of WIDTHS) seen.push(await bar.evaluate(el => el.offsetHeight)); assert.deepEqual(seen, [52, 52]);',
    'const boxes = await tiles.evaluateAll(all => all.map(top)); assert.ok(boxes.every(box => box > 0));',
    "if (await page.locator('.error').count()) throw new Error('The page shows an error');",
    'assert.match(page.url(), /#\\/pool$/);',
    'expect(await tiles.count()).toBe(3);',
    'async function snapshot(page) { return { tiles: await page.locator(".tile").count() }; } const now = await snapshot(page); assert.deepEqual(now, before);',
    { code: 'const count = await tiles.count(); await eventually(async () => assert.equal(count, 3));', errors: [{ messageId: 'stale' }] },
    { code: 'await eventually(async () => { await button.click(); assert.ok(await dialog.isVisible()); });', errors: [{ messageId: 'input' }] },
    { code: "await atOnce(async () => { await expect(page.locator('.found')).toHaveCount(0); });", errors: [{ messageId: 'waits' }] },
  ],
});

/** The bans that need no rule of their own; each line is a browser run that went red or, worse, stayed green. */
describe('config/scripts.js', () => {
  const root = fileURLToPath(new URL('../../..', import.meta.url));
  const eslint = new ESLint({ cwd: root });
  const rulesFor = async (code) => {
    const [{ messages }] = await eslint.lintText(`export async function verify(browser, page, phone, box) {\n${code}\n}\n`, { filePath: `${root}web/scripts/example.mjs` });
    return messages.filter(({ ruleId }) => ruleId !== 'no-undef' && ruleId !== 'no-unused-vars').map(({ ruleId }) => ruleId);
  };

  it.each([
    ['a page without a stated visitor', 'const mobile = await browser.newPage({ hasTouch: true }); await mobile.goto("/");', 'no-restricted-properties'],
    ['a pause', 'await phone.waitForTimeout(500);', 'no-restricted-properties'],
    ['a frozen clock', 'await page.clock.pauseAt(5);', 'no-restricted-properties'],
    ['a tag the live site refuses', 'await page.addScriptTag({ path: "axe.min.js" });', 'no-restricted-properties'],
    ['a tap on coordinates', 'await phone.touchscreen.tap(box.x, box.y);', 'no-restricted-properties'],
    ['a click on coordinates', 'await page.mouse.click(box.x, box.y);', 'no-restricted-syntax'],
    ['a wait for the first of several', "await page.getByRole('heading', { name: 'Leaderboard' }).first().waitFor();", 'no-restricted-syntax'],
    ['equal animation times', 'await page.evaluate(() => { const [a, b] = document.getAnimations(); return a.startTime === b.startTime; });', 'no-restricted-syntax'],
    ['one look at the focus', 'await atOnce(async () => assert.ok(await page.evaluate(() => document.activeElement === document.body)));', 'no-restricted-syntax'],
    ['an unmarked event for the usage service', 'await openPage(browser, "first", { telemetry: async route => { await route.continue(); } });', 'no-restricted-syntax'],
    ['a web-first check that is not awaited', 'expect(page.getByRole("main")).toBeVisible();', 'playwright/missing-playwright-await'],
    ['a click through whatever lies on top', 'await page.locator("button").click({ force: true });', 'playwright/no-force-option'],
    ['the network as a signal', 'await phone.waitForLoadState("networkidle");', 'playwright/no-networkidle'],
  ])('reports %s', async (_, code, rule) => {
    expect(await rulesFor(code)).toEqual([rule]);
  });

  it('accepts what the messages ask for', async () => {
    expect(await rulesFor(`
      const mobile = await openPage(browser, 'returning', { hasTouch: true, telemetry: route => route.continue({ postData: marked(route) }) });
      await page.mouse.move(1, 1);
      await page.getByRole('heading', { name: 'Leaderboard', level: 2 }).waitFor();
      await page.locator('.chain-band-tile').first().waitFor();
      await expect(mobile.getByText('waits').filter({ visible: true })).not.toHaveCount(0);
      await page.evaluate(() => Math.abs(document.getAnimations()[0].startTime - 5) < 1);
      await atOnce(async () => assert.ok(await page.evaluate(() => document.activeElement === document.body)), { page, after: 100 });
    `)).toEqual([]);
  });
});
