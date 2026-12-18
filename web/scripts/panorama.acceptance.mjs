import assert from 'node:assert/strict';
import { join } from 'node:path';
import { isolateNetwork } from './workbench.helpers.mjs';

export async function verifyPanorama(browser, baseURL, output) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await isolateNetwork(page);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(new URL('/#/panorama', baseURL).href);
    const intro = page.getByRole('dialog', { name: 'Welcome to Panorama' });
    await intro.getByRole('checkbox').check();
    await intro.getByRole('button', { name: 'Close', exact: true }).click();
    const desk = page.locator('.wb-grid');
    const strip = page.locator('.chain-band-cand .filament');
    await strip.waitFor();
    assert.equal(await strip.locator('i').count(), 4);
    assert.equal(await desk.locator('.repeat-toggle[aria-pressed=true]').count(), 2);
    assert.equal(await page.locator('.chain-band-tile').count(), 1);
    await desk.getByRole('button', { name: 'Auto-mine' }).click();
    await desk.locator('.pan-target summary').click();
    for (let i = 0; i < 2; i++) await desk.getByRole('button', { name: 'Lower difficulty' }).click();
    await desk.locator('.pan-target summary').click();
    assert.equal(await strip.locator('i').count(), 2);
    const mine = desk.getByRole('button', { name: 'Mine block', exact: true });
    await mine.click();
    await page.locator('.mempool-card-tx[data-txid]').first().waitFor();
    assert.equal(await page.locator('.pending-flights').count(), 0);
    await mine.click();
    await page.locator('.pending-flights [data-confirmed]').first().waitFor();
    await page.getByText('Confirmed in #2', { exact: true }).waitFor();
    await page.locator('.pan-success').waitFor();
    await page.screenshot({ path: join(output, 'panorama.png') });
    await page.reload();
    const sealed = page.locator('.chain-band-item[data-index="2"]');
    await sealed.locator('.filament').waitFor();
    assert.equal(await intro.count(), 0);
    const zeros = await sealed.locator('.chain-band-tile-hash').innerText();
    assert.equal(await sealed.locator('.filament i').count(), zeros.match(/^0*/)[0].length);
    await sealed.locator('.chain-band-tile-face').click();
    await page.getByRole('button', { name: 'Close block', exact: true }).click();
    await page.locator('.pan-inspector').waitFor({ state: 'detached' });
    for (const width of [320, 390, 920, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.locator(width < 768 ? '.top-bar.is-compact' : '.top-bar:not(.is-compact)').waitFor();
      await page.locator('.pan-name').waitFor();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `No page overflow at ${width}`);
    }
    assert.deepEqual(errors, []);
    return ['Panorama starts at Genesis, retains proofs and only flies confirmed payments from the mempool'];
  } finally {
    await page.close();
  }
}
