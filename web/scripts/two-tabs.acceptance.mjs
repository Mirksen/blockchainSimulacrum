import assert from 'node:assert/strict';
import { SOLUTIONS } from '../src/lib/missions.js';
import { atOnce, eventually, expect, menu, openContext, pageIn, progressBefore, workbench } from './workbench.helpers.mjs';

// One browser has one chain and one mission progress, however many tabs show them (CONTEXT.md,
// "Saved chain"). A tab that saved over the other one cost the learner the blocks found there.
const CHAIN = 'proofofwork-chain';
const MISSIONS = 'proofofwork-missions';

/** @param {import('playwright').Browser} browser @param {string} base */
export async function verifyTwoTabs(browser, base) {
  const errors = [];
  const visit = () => openContext(browser, 'returning', { viewport: { width: 1512, height: 860 }, reducedMotion: 'reduce', locale: 'en-US' });
  const next = (page, height) => page.getByRole('region', { name: new RegExp(`^Next block ${height}(,|$)`) }).getByRole('button', { name: /^(Mine block|Start demo)$/ });
  const start = async (context, height) => {
    const page = await pageIn(context);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${base}/`);
    await next(page, height).waitFor();
    return page;
  };
  const auto = page => page.getByRole('button', { name: 'Auto-mine', exact: true });
  const setAuto = async (page, on) => { if (await auto(page).getAttribute('aria-pressed') !== String(on)) await auto(page).click(); };
  const mine = async (page, height) => {
    await setAuto(page, false);
    await next(page, height).click();
    await next(page, height + 1).waitFor();
  };
  const hashes = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)).blocks.map(block => block.hash), CHAIN);

  const older = async () => {
    const context = await visit();
    try {
      const first = await start(context, 1);
      await mine(first, 1);
      const second = await start(context, 2);
      await mine(second, 2);
      await mine(second, 3);
      const found = await hashes(second);
      // The older tab shows the blocks of the newer one before anybody presses anything there.
      await mine(first, 4);
      await atOnce(async () => assert.deepEqual((await hashes(first)).slice(0, 3), found, 'The older tab keeps the blocks of the newer one'));
      await next(second, 5).waitFor();
      await expect(workbench(second).chainPill()).toHaveText(await workbench(first).chainPill().textContent());
      await second.reload();
      await next(second, 5).waitFor();
      // Restart chain means every tab, and nothing mines on by itself.
      await setAuto(first, true);
      await menu(second, 'Restart chain');
      await next(first, 1).waitFor();
      await expect(auto(first)).toHaveAttribute('aria-pressed', 'false');
      await mine(first, 1);
      await eventually(async () => assert.equal((await hashes(second)).length, 1, 'The chain from before the restart stays away'));
    } finally { await context.close(); }
  };

  const together = async () => {
    const context = await visit();
    try {
      const first = await start(context, 1);
      await mine(first, 1);
      const second = await start(context, 2);
      await setAuto(first, true);
      await next(first, 2).click();
      // Auto-mine goes on over there while this tab adds a wallet and blocks of its own.
      await eventually(async () => assert.ok((await hashes(second)).length > 2));
      await second.getByRole('button', { name: 'Create wallet' }).click();
      await second.getByRole('textbox', { name: 'Wallet name' }).fill('Carol');
      await second.keyboard.press('Enter');
      const before = await hashes(second);
      await eventually(async () => {
        const now = await hashes(second);
        assert.ok(now.length > before.length + 1, 'Auto-mine goes on in the other tab');
        assert.deepEqual(now.slice(0, before.length), before, 'Both tabs mine on one chain');
      });
      await setAuto(first, false);
      await expect(first.getByRole('list', { name: 'Wallets' })).toContainText('Carol');
    } finally { await context.close(); }
  };

  const missions = async () => {
    const id = 'send-first-coin';
    const context = await visit();
    await context.addInitScript(([key, progress]) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, progress);
      localStorage.setItem('proofofwork-rail-collapsed', '0');
      localStorage.setItem('proofofwork-tour-seen', '1');
    }, [MISSIONS, JSON.stringify({ ...progressBefore(id), review: id })]);
    const completed = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)).completed, MISSIONS);
    const answers = page => page.getByRole('region', { name: 'Apply the idea' }).getByRole('button');
    try {
      const first = await start(context, 1);
      const second = await start(context, 1);
      await answers(first).first().waitFor();
      // By key: the mission list still scrolls to the question it has just loaded, and a click would miss.
      await answers(second).nth(SOLUTIONS[id]).press('Enter');
      await eventually(async () => assert.ok((await completed(second)).includes(id)));
      // Answered over there, so this tab does not ask again. Its own steps leave the answer alone.
      await expect(answers(first)).toHaveCount(0);
      await first.getByRole('group', { name: /^Predict/ }).getByRole('button').first().click();
      await first.reload();
      await next(first, 1).waitFor();
      await atOnce(async () => assert.ok((await completed(first)).includes(id), 'A mission completed in one tab stays completed'));
    } finally { await context.close(); }
  };

  await Promise.all([older(), together(), missions()]);
  assert.deepEqual(errors, []);
  return ['Two tabs share one chain and one mission progress: nothing found, added or answered in one is lost to the other'];
}
