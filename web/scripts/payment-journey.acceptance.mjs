import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { atOnce, eventually, expect, gone, openContext, pageIn } from './workbench.helpers.mjs';

const require = createRequire(import.meta.url);

// Control only the browser clock between races. The simulator still supplies
// the payments, runs its workers and checks every block locally.
export async function verifyPaymentJourney(browser, base, audit) {
  if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) return;
  for (const [width, height, waits] of /** @type {const} */ ([[1440, 900, false], [390, 844, true]])) {
    const context = await openContext(browser, 'introduced', { viewport: { width, height }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    try {
      const page = await pageIn(context);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript({ path: require.resolve('axe-core/axe.min.js') });
      await page.clock.install();
      await page.goto(`${base}/?lang=en`);
      const start = page.locator('.welcome-mine');
      await start.waitFor();
      // eslint-disable-next-line no-restricted-properties -- the script itself moves this clock between the races
      await page.clock.pauseAt(new Date(Date.now() + 30000));
      await start.press('Enter');
      const block = index => page.locator(`.chain-band-item[data-index="${index}"]`).first().waitFor({ state: 'attached' });
      await block(1);
      await page.clock.fastForward(800);
      if (waits) await page.getByRole('button', { name: '3 more waiting' }).press('Enter');
      const row = page.locator('.mempool-card-tx[data-txid]' + (waits ? '.is-waiting' : ':not(.is-waiting)')).first();
      const id = await row.getAttribute('data-txid');
      await expect(page.locator('.mempool-card-tx[data-txid]')).toHaveCount(8);
      await row.locator('.mempool-card-open').press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Transaction details' });
      // The import uses real time. React may need another frame after it
      // arrives. Leave 700 ms between the refill above and the next race.
      // Advance at most 640 ms, waiting for the dialog between steps.
      await page.clock.runFor(320);
      for (let i = 0; i < 10; i++) {
        try {
          await dialog.waitFor({ timeout: 1000 });
          break;
        } catch (error) {
          if (error.name !== 'TimeoutError') throw error;
          await page.clock.runFor(32);
        }
      }
      await dialog.getByText(waits ? 'Outside the proposal for #2' : 'Proposed for block #2 · still unconfirmed', { exact: true }).waitFor();
      // eslint-disable-next-line no-restricted-properties -- this very element has to stay
      const original = await dialog.elementHandle();
      await expect(page.locator('.mempool-card-tx:has([aria-current=true])')).toHaveAttribute('data-txid', id);
      await dialog.getByRole('button', { name: waits ? 'Still waiting' : 'In the block' }).press('Enter');
      const scripts = dialog.locator('.details-modal-more > summary').first();
      await scripts.press('Enter');
      const before = await scripts.evaluate(el => el.getBoundingClientRect().top);
      await page.clock.fastForward(800);
      await block(2);
      await dialog.getByText(waits ? 'Proposed for block #3 · still unconfirmed' : 'First confirmation in block #2', { exact: true }).waitFor();
      await expect(dialog.getByText(waits ? 'Your prediction for #2 was correct. The payment was still waiting after that block.'
        : 'Your prediction for #2 was correct. The payment made it into the block.', { exact: true })).toHaveCount(1);
      await atOnce(async () => assert.equal(await original.evaluate((/** @type {HTMLDialogElement} */ el) => el.open && el.isConnected), true));
      await atOnce(async () => assert.ok(await scripts.evaluate(el => el === document.activeElement && /** @type {HTMLDetailsElement} */ (el.parentElement).open)), { page, after: 100 });
      await atOnce(async () => assert.ok(Math.abs(await scripts.evaluate(el => el.getBoundingClientRect().top) - before) < 3, 'Keep the focused line in place'));
      if (waits) await dialog.getByText(/Left out of #2/).waitFor();
      await page.clock.fastForward(1550);
      await block(3);
      await dialog.getByText(waits ? '1 confirmation' : '2 confirmations', { exact: true }).waitFor();
      await expect(dialog.getByText(id, { exact: true })).toHaveCount(1);
      await page.clock.resume();
      await page.keyboard.press('Escape');
      await gone(dialog);
      const marker = page.locator('.follow-payment-open');
      await page.waitForFunction(() => document.activeElement.matches('.follow-payment-open'));
      await page.getByRole('button', { name: 'Pause', exact: true }).press('Enter');
      await marker.press('Enter');
      const show = dialog.getByRole('button', { name: 'Show in block #' + (waits ? 3 : 2) });
      await show.waitFor();
      await expect(dialog.locator('.payment-status a')).toHaveAttribute('href', '/lessons/fee-boost/');
      await eventually(async () => assert.deepEqual(await audit(page), [], 'Payment details ' + width));
      await show.press('Enter');
      const focused = page.locator('.pan-inspector .block-tx-item.is-open:has(.block-tx-row:focus)');
      await eventually(async () => assert.equal(await focused.locator('.block-tx-id code').textContent(), id));
      await eventually(async () => assert.ok(await focused.locator('.block-tx-row').evaluate(row => {
        const box = row.getBoundingClientRect();
        return box.top >= 0 && box.bottom + 50 <= innerHeight;
      }), 'The expanded payment starts in view'));
      await page.keyboard.press('Escape');
      await gone(page.locator('.pan-inspector'));
      await expect(marker).toBeFocused();
      await eventually(async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)));
      await page.getByRole('button', { name: 'Stop following this payment' }).press('Enter');
      await expect(marker).toHaveCount(0);
      if (waits) await expect(page.getByRole('button', { name: 'Show fewer' }), 'The list stays open from block to block').toHaveAttribute('aria-expanded', 'true');
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
  console.log('Payment journey: proposal, wait, confirmation, identity, keyboard return and exact block row passed');
}
