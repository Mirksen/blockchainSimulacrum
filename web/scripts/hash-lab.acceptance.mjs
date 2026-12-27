import assert from 'node:assert/strict';
import { verifyTextHashLab } from './text-hash.acceptance.mjs';
import { join } from 'node:path';
import { eventually, expect, headerHash, labHeader, openTab, settle, snapshot } from './workbench.helpers.mjs';

const nonceLabel = 'Nonce';
const TWO_ZEROS = 0x2000ffff;
const initialHash = headerHash(labHeader({ data: 'Hello, block.', bits: TWO_ZEROS, nonce: 0 }));
const hashName = async lab => lab.getByRole('img', { name: /^Double SHA-256 hash:/ }).getAttribute('aria-label');

// Run in the app's browser acceptance session in free play, with mining stopped.
export async function verifyHashLab(page, output, before) {
  const textResults = await verifyTextHashLab(page, output);
  await openTab(page, 'Hash lab');
  await page.getByRole('button', { name: 'Block header', exact: true }).click();
  const lab = page.locator('section.hash-lab');
  await lab.waitFor();
  await expect(page).toHaveURL(/#\/hash-lab$/);
  await eventually(async () => assert.equal(await hashName(lab), `Double SHA-256 hash: ${initialHash}`));
  await lab.getByLabel('Message', { exact: true }).fill('Hello, block?');
  const edited = headerHash(labHeader({ data: 'Hello, block?', bits: TWO_ZEROS, nonce: 0 }));
  await eventually(async () => assert.equal(await hashName(lab), `Double SHA-256 hash: ${edited}`));
  await eventually(async () => assert.ok(await lab.locator('.hash-lab-changed').count() > 0));
  await lab.getByLabel('Message', { exact: true }).fill('Hello, block.');
  await eventually(async () => assert.equal(await hashName(lab), `Double SHA-256 hash: ${initialHash}`));
  await lab.getByLabel(nonceLabel, { exact: true }).fill('1.5');
  await lab.getByRole('alert').waitFor();
  await expect(lab.getByRole('button', { name: 'Find a nonce', exact: true })).toBeDisabled();
  await lab.getByRole('button', { name: 'Reset lab' }).click();
  await lab.getByRole('button', { name: 'Find a nonce', exact: true }).click();
  await lab.getByRole('status').filter({ hasText: 'Valid hash found after 188 attempts' }).waitFor();
  await expect(lab.getByLabel(nonceLabel, { exact: true })).toHaveValue('187');
  await eventually(async () => assert.ok((await hashName(lab)).startsWith('Double SHA-256 hash: 00')));

  // This deterministic message has no three-zero match in its first 25,000 candidates.
  await lab.getByLabel('Message', { exact: true }).fill('Stop experiment 264');
  await lab.getByLabel(nonceLabel, { exact: true }).fill('0');
  await lab.getByRole('button', { name: '000 · Three zeros', exact: true }).click();
  await lab.getByRole('button', { name: 'Find a nonce', exact: true }).press('Enter');
  await lab.getByRole('button', { name: 'Stop search', exact: true }).press('Enter');
  await lab.getByRole('status').filter({ hasText: 'Stopped after' }).waitFor();
  await eventually(async () => assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Find a nonce'));
  await lab.getByRole('button', { name: 'Reset lab' }).click();

  for (const width of [320, 390, 768, 1200, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await settle(page);
    await eventually(async () => {
      const bounds = await lab.boundingBox();
      assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width, JSON.stringify({ width, bounds }));
    });
    await lab.getByLabel('Message', { exact: true }).fill('A'.repeat(1000));
    const question = lab.getByText('What exactly are we hashing?', { exact: true });
    if (!(await question.evaluate(element => element.parentElement.open))) await question.click();
    await eventually(async () => {
      const size = await page.evaluate(() => {
        const panel = document.querySelector('.hash-lab');
        return { viewport: innerWidth, pageWidth: document.documentElement.scrollWidth, panelWidth: panel.clientWidth, contentWidth: panel.scrollWidth };
      });
      assert.ok(size.pageWidth <= size.viewport, JSON.stringify(size));
      assert.ok(size.contentWidth <= size.panelWidth, JSON.stringify(size));
    });
    await lab.getByRole('button', { name: 'Reset lab' }).click();
    await page.screenshot({ path: join(output, `hash-lab-${width}.png`) });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openTab(page, 'Panorama');
  await lab.waitFor({ state: 'hidden' });
  await eventually(async () => assert.deepEqual(await snapshot(page), before, 'The hash lab leaves the chain and wallets untouched'));
  await openTab(page, 'Hash lab');
  await page.getByRole('button', { name: 'Block header', exact: true }).click();
  await eventually(async () => assert.equal(await hashName(lab), `Double SHA-256 hash: ${initialHash}`, 'Reopening restores the sample'));
  await openTab(page, 'Panorama');
  return [...textResults, 'Hash lab fingerprints and exact search result verified', 'Lab keyboard Stop and reset verified',
    'Lab fits five widths with long input; leaving preserves chain and wallet state'];
}
