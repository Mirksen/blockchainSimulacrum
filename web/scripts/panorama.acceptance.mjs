import assert from 'node:assert/strict';
import { join } from 'node:path';
import { isolateNetwork, menu } from './workbench.helpers.mjs';

export async function verifyPanorama(browser, baseURL, output) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await isolateNetwork(page);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(baseURL);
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
    const start = page.getByRole('button', { name: 'Press to mine · block #1' });
    await start.hover();
    await page.mouse.down();
    const lid = page.locator('.chain-band-cand .block-lid');
    const pressed = await lid.boundingBox();
    await page.mouse.move(1, 1);
    await page.mouse.up();
    assert.ok(pressed.y > (await lid.boundingBox()).y, 'the lid yields while pressed');
    assert.equal(await page.locator('.chain-band-tile').count(), 1, 'releasing outside cancels');
    await start.click();
    await page.locator('.mempool-card-tx[data-txid]').first().waitFor();
    assert.equal(await page.locator('.pending-flights').count(), 0);
    await mine.waitFor();
    await page.getByRole('button', { name: 'Press to mine · block #2' }).press('Space');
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
    // The light theme swaps only the housing base and lid, live and without touching the chain.
    const passes = async () => Object.fromEntries(await sealed.locator('.block-base, .block-body, .block-lid')
      .evaluateAll(layers => Promise.all(layers.map(async layer => {
        const image = new Image();
        image.src = getComputedStyle(layer).backgroundImage.slice(5, -2);
        await image.decode();
        return [layer.className, { url: image.src, width: image.naturalWidth, height: image.naturalHeight }];
      }))));
    const theme = name => page.waitForFunction(value => document.documentElement.dataset.theme === value, name);
    const hashes = () => page.locator('.chain-band-tile-hash').allInnerTexts();
    await theme('dark');
    const dark = await passes(), chain = await hashes();
    await menu(page, 'Light theme');
    await theme('light');
    const light = await passes();
    for (const layer of [...Object.values(dark), ...Object.values(light)]) {
      assert.deepEqual([layer.width, layer.height], [1280, 1280], layer.url);
    }
    assert.notEqual(light['block-base'].url, dark['block-base'].url);
    assert.notEqual(light['block-lid'].url, dark['block-lid'].url);
    assert.deepEqual(light['block-body'], dark['block-body']);
    await menu(page, 'Dark theme');
    await theme('dark');
    assert.deepEqual(await passes(), dark);
    assert.deepEqual(await hashes(), chain);
    await sealed.locator('.chain-band-tile-face').click();
    const inspector = page.locator('.pan-inspector');
    const sealRatio = root => root.locator('.block-stamp').evaluate(stamp =>
      stamp.offsetWidth / stamp.parentElement.offsetWidth);
    const ratio = await sealRatio(sealed);
    assert.ok(ratio > .37 && ratio < .39, 'the seal fits inside the metal bezel');
    assert.ok(Math.abs(await sealRatio(inspector) - ratio) < .01, 'opening a block preserves the seal proportion');
    const details = inspector.getByRole('button', { name: 'Details', exact: true });
    await details.click();
    const proof = page.locator('.details-modal-proof');
    await proof.waitFor();
    const hash = await proof.locator('.details-modal-hash').textContent();
    assert.equal(hash.length, 64);
    assert.ok(hash.startsWith(zeros.slice(0, 8)));
    assert.equal(await proof.locator('.seal-disc svg').getAttribute('aria-label'),
      await sealed.locator('.block-stamp svg').getAttribute('aria-label'));
    await page.keyboard.press('Escape');
    await proof.waitFor({ state: 'detached' });
    assert.ok(await details.evaluate(button => button === document.activeElement));
    await page.getByRole('button', { name: 'Close block', exact: true }).click();
    await page.locator('.pan-inspector').waitFor({ state: 'detached' });
    for (const width of [320, 390, 920, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.locator(width < 768 ? '.top-bar.is-compact' : '.top-bar:not(.is-compact)').waitFor();
      await page.locator('.pan-name').waitFor();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `No page overflow at ${width}`);
      if (width < 768) {
        await sealed.locator('.chain-band-tile-face').click();
        const screen = inspector.locator('.pan-screen');
        const readable = await screen.evaluate(el => [...el.children].every(line =>
          parseFloat(getComputedStyle(line).fontSize) >= 11 && line.scrollWidth <= line.clientWidth));
        assert.ok(readable, `Readable block display at ${width}px`);
        assert.ok(Math.abs(await sealRatio(inspector) - await sealRatio(sealed)) < .01);
        await page.keyboard.press('Escape');
        await inspector.waitFor({ state: 'detached' });
        const toggle = page.getByRole('button', { name: 'Menu', exact: true });
        await toggle.press('Enter');
        const popup = page.locator('.top-bar-menu');
        assert.equal(await popup.getByRole('link', { name: 'Panorama' }).getAttribute('aria-current'), 'page');
        assert.equal(await popup.evaluate(el => el.scrollWidth <= el.clientWidth), true);
        await popup.getByRole('button', { name: 'Settings' }).click();
        assert.equal(await page.locator('.settings-dialog-target b').innerText(), '00');
        await page.keyboard.press('Escape');
        await page.locator('.settings-dialog').waitFor({ state: 'detached' });
        assert.ok(await toggle.evaluate(button => button === document.activeElement));
      }
    }
    // Old bookmarks, the logo and the simulator tab all reach this same chain.
    const palette = () => page.locator('.app-shell').evaluate(shell => {
      const style = getComputedStyle(shell);
      return ['--panel', '--blue', '--text'].map(token => style.getPropertyValue(token));
    });
    const panorama = await palette();
    await menu(page, 'Light theme');
    await page.goto(new URL('/#/panorama', baseURL).href);
    await page.reload();
    await theme('light');
    // A restored tile mounts before its lazy BlockAssembly has loaded.
    await sealed.locator('.block-lid').waitFor();
    assert.deepEqual(await passes(), light);
    await menu(page, 'Dark theme');
    await page.getByRole('link', { name: 'proofofwork.fyi home' }).click();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Panorama' }).click();
    await page.locator('.is-panorama .pan-tools').waitFor();
    assert.equal(await page.getByRole('link', { name: 'Workbench' }).count(), 0);
    assert.deepEqual(await hashes(), chain);
    assert.deepEqual(await palette(), panorama);
    assert.deepEqual(errors, []);
    return ['Panorama starts at Genesis, retains proofs, only flies confirmed payments from the mempool and swaps only base and lid with the theme'];
  } finally {
    await page.close();
  }
}
