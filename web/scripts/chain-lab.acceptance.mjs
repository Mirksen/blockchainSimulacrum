import assert from 'node:assert/strict';
import { join } from 'node:path';
import { atOnce, eventually, headerHash, menu, openTab, settle, snapshot } from './workbench.helpers.mjs';

export async function verifyChainLab(page, output, before) {
  const lab = page.locator('section.chain-lab');
  const block = number => lab.getByRole('article', { name: `Block ${number}`, exact: true });
  // The nonce, the four checks and the stored hash live behind each housing.
  const inspect = async (number, read) => {
    await lab.getByRole('button', { name: `Look inside Block ${number}`, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: `Block ${number}`, exact: true });
    await dialog.waitFor();
    const value = await read(dialog);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    return value;
  };
  const checks = number => inspect(number, dialog => dialog.getByRole('list', { name: `Block ${number} checks`, exact: true }).getByRole('listitem').allInnerTexts());
  const nonceOf = number => inspect(number, dialog => dialog.getByLabel(`Block ${number} nonce`, { exact: true }).inputValue());
  const hashes = async () => {
    const stored = [];
    for (const number of [1, 2, 3]) stored.push(await inspect(number, dialog => dialog.locator('dd').first().innerText()));
    return stored;
  };
  await openTab(page, 'Chain lab');
  await lab.getByText('Chain valid', { exact: true }).waitFor();
  const original = await hashes();
  await lab.getByLabel('Block 1 data', { exact: true }).fill('An edited parcel record.');
  await lab.getByText('Chain invalid', { exact: true }).waitFor();
  await atOnce(async () => assert.deepEqual(await hashes(), original, 'Editing data must preserve all stored hashes'));
  await eventually(async () => assert.ok((await checks(1)).includes('Hash does not match input')));
  await eventually(async () => assert.deepEqual((await checks(2)).slice(2), ['Previous link matches', 'Earlier block invalid']));
  await inspect(1, async dialog => {
    await dialog.getByText('Inspect Block 1 input', { exact: true }).click();
    await eventually(async () => {
      const header = (await dialog.locator('.header-bytes-raw').allTextContents()).join('');
      assert.equal(header.length, 160);
      const actual = headerHash(header);
      assert.equal(await dialog.locator('.header-bytes-note code').innerText(), actual);
      assert.notEqual(actual, original[0]);
    });
  });
  for (const number of [1, 2, 3]) {
    const previous = await hashes();
    await block(number).getByRole('button', { name: `Re-mine Block ${number}`, exact: true }).press('Enter');
    await lab.getByRole('status').filter({ hasText: `Block ${number} re-mined in` }).waitFor();
    await eventually(async () => {
      const nonce = Number(await nonceOf(number));
      assert.match(await lab.getByRole('status').innerText(), new RegExp(`in ${nonce + 1} attempts?\\.`));
    });
    await eventually(async () => {
      const current = await hashes();
      assert.notEqual(current[number - 1], previous[number - 1]);
      assert.deepEqual(current.slice(number), previous.slice(number), 'Successor hashes must remain untouched');
    });
    await eventually(async () => assert.ok((await checks(number)).every(text => /match|meets|Earlier blocks valid/.test(text) && !/not|misses/.test(text)), `Block ${number} is repaired`));
    if (number < 3) await eventually(async () => assert.ok((await checks(number + 1)).includes('Previous link does not match')));
  }
  await lab.getByText('Chain valid', { exact: true }).waitFor();
  await inspect(1, async dialog => {
    await dialog.getByLabel('Block 1 nonce', { exact: true }).fill('1.5');
    await dialog.getByRole('alert').waitFor();
  });
  await lab.getByText('Invalid nonce', { exact: true }).waitFor();
  await lab.getByRole('button', { name: 'Reset chain lab' }).click();
  await eventually(async () => assert.deepEqual(await hashes(), original));

  // Stop in the microtask that observes the rendered control. The inline search
  // yields to a timer before nonce 0; neither a second browser round trip nor a
  // virtual clock jump may intervene. Use an edit so a stray commit is visible.
  await lab.getByLabel('Block 1 data', { exact: true }).fill('Cancel this change.');
  const start = block(1).getByRole('button', { name: 'Re-mine Block 1', exact: true });
  await start.evaluate(button => {
    const observer = new MutationObserver(() => {
      if (button.textContent !== 'Stop search') return;
      observer.disconnect();
      // Enter is still activating this button. A recursive HTMLElement.click()
      // is suppressed while that activation is in progress.
      if (button === document.activeElement && button.getClientRects().length && !button.disabled) {
        button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      }
    });
    observer.observe(button, { childList: true, characterData: true, subtree: true });
  });
  await start.press('Enter');
  await lab.getByRole('status').filter({ hasText: 'Stopped after 0 attempts' }).waitFor();
  await eventually(async () => assert.ok((await checks(1)).includes('Hash does not match input')));
  await atOnce(async () => assert.deepEqual(await hashes(), original));
  await lab.getByRole('button', { name: 'Reset chain lab' }).click();

  for (const theme of ['light', 'dark']) {
    if (await page.locator('html').getAttribute('data-theme') !== theme) await menu(page, theme === 'light' ? 'Light theme' : 'Dark theme');
    for (const width of [320, 390, 768, 1200, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      await lab.getByLabel('Block 1 data', { exact: true }).fill('A'.repeat(300));
      await eventually(async () => {
        const bounds = await lab.boundingBox();
        assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width, JSON.stringify({ width, bounds }));
      });
      await eventually(async () => {
        const size = await page.evaluate(() => {
          const panel = document.querySelector('.chain-lab');
          return { viewport: innerWidth, pageWidth: document.documentElement.scrollWidth, panelWidth: panel.clientWidth, contentWidth: panel.scrollWidth };
        });
        assert.ok(size.pageWidth <= size.viewport && size.contentWidth <= size.panelWidth, JSON.stringify(size));
      });
      await lab.getByRole('button', { name: 'Reset chain lab' }).click();
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({ path: join(output, `chain-lab-${theme}-${width}.png`) });
      if (width === 390) await page.screenshot({ path: join(output, `chain-lab-${theme}-mobile-full.png`), fullPage: true });
      await inspect(1, async dialog => {
        await dialog.getByText('Inspect Block 1 input', { exact: true }).click();
        await eventually(async () => {
          const panel = await dialog.evaluate(element => ({ scroll: element.scrollWidth, width: element.clientWidth }));
          assert.ok(panel.scroll <= panel.width, `Inspector fits ${width}: ${JSON.stringify(panel)}`);
        });
      });
    }
  }
  await openTab(page, 'Panorama');
  await openTab(page, 'Chain lab');
  await eventually(async () => assert.deepEqual(await hashes(), original, 'Reopening restores the deterministic sample'));
  await openTab(page, 'Panorama');
  await lab.waitFor({ state: 'hidden' });
  await eventually(async () => assert.deepEqual(await snapshot(page), before, 'The chain lab leaves the simulator chain and wallets untouched'));
  return ['Chain lab: edit, real recomputed double SHA-256 over 80 bytes and sequential repair verified',
    'Chain lab: bounded search Stop and reset verified',
    'Chain lab: five widths in both themes with long input, unchanged simulator and wallets'];
}
