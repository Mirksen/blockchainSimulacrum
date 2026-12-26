import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { menu, openTab, settle, snapshot } from './workbench.helpers.mjs';

const sha = text => createHash('sha256').update(text).digest('hex');

export async function verifyTextHashLab(page, output) {
  const before = await snapshot(page);
  await openTab(page, 'Hash lab');
  const lab = page.locator('.text-hash-lab');
  await lab.waitFor();
  const input = lab.getByLabel('Your text', { exact: true });
  const readHash = async () => (await lab.getByRole('img', { name: /^SHA-256 hash:/ }).getAttribute('aria-label')).slice(14);
  assert.equal(await readHash(), sha(''));
  // Every distinct non-empty text typed by hand is one try; the proof names the try that found it.
  const tried = new Set();
  for (const text of ['abc', 'abc ', 'abc\n', 'Lerntext 🚀', 'abc']) {
    await input.fill(text);
    tried.add(text);
    assert.equal(await readHash(), sha(text), `Exact visible UTF-8 input ${JSON.stringify(text)}`);
  }
  assert.equal(await lab.getByRole('button', { name: 'Try automatically' }).count(), 0, 'Try by hand first');
  let text = 'Learner A';
  let number = 0;
  while (!sha(text).startsWith('0')) {
    await input.fill(text);
    tried.add(text);
    assert.equal(await readHash(), sha(text));
    assert.equal(await lab.getByRole('heading', { name: 'You mined by hand' }).count(), 0);
    text = `Learner A ${++number}`;
  }
  await input.fill(text);
  tried.add(text);
  await lab.getByRole('heading', { name: 'You mined by hand' }).waitFor();
  assert.equal(await readHash(), sha(text));
  const proofPanel = lab.getByRole('region', { name: 'Your first proof of work' });
  await proofPanel.getByText(new RegExp(`^Found on try ${tried.size.toLocaleString('en-US')}\\. `)).waitFor();
  assert.ok(tried.size > 3, `More than three tries: ${tried.size}`);
  assert.equal(await proofPanel.getByText(/lucky roll/).count(), 0, 'Only a find within three tries is called lucky');
  assert.equal(await lab.getByRole('button', { name: 'Continue to block mining', exact: true }).count(), 1, 'The free experiment leads on to block mining');
  const firstHash = await readHash();
  await lab.getByRole('button', { name: '00 · Two zeros', exact: true }).click();
  assert.equal(await readHash(), firstHash, 'Target change does not change the hash');
  await lab.getByRole('button', { name: 'Try automatically', exact: true }).click();
  await lab.getByRole('status').filter({ hasText: 'The computer found a match' }).waitFor();
  const automaticText = await input.inputValue();
  assert.equal(await readHash(), sha(automaticText));
  assert.ok((await readHash()).startsWith('00'));
  const foundNumber = Number(automaticText.split(' ').at(-1));
  assert.ok((await lab.getByRole('status').innerText()).includes(`${foundNumber.toLocaleString()} attempts`));
  for (let n = 1; n < foundNumber; n++) assert.ok(!sha(`Learner A ${n}`).startsWith('00'));
  // This fixture's first five-zero match is beyond the old 50,000-attempt limit.
  await input.fill('Example1');
  await lab.getByRole('button', { name: '00000 · Five zeros', exact: true }).press('Enter');
  await lab.getByRole('button', { name: 'Try automatically', exact: true }).click();
  await lab.getByRole('status').filter({ hasText: 'The computer found a match' }).waitFor();
  assert.equal(await input.inputValue(), 'Example1 150473');
  assert.equal(await readHash(), sha('Example1 150473'));
  assert.equal(await lab.locator('.text-hash-zero').count(), 5);
  await lab.getByText('Your first proof', { exact: true }).click();
  assert.equal(await lab.locator('.text-hash-proof pre').innerText(), text);
  assert.equal(await lab.locator('.text-hash-proof code').innerText(), firstHash);

  for (const theme of ['dark', 'light']) {
    if (await page.locator('html').getAttribute('data-theme') !== theme) await menu(page, theme === 'light' ? 'Light theme' : 'Dark theme');
    for (const width of [320, 390, 768, 1200, 1512]) {
      await page.setViewportSize({ width, height: 860 });
      await settle(page);
      await input.fill('x'.repeat(1000));
      const fits = await lab.evaluate(element => ({ viewport: innerWidth, page: document.documentElement.scrollWidth,
        panel: element.clientWidth, content: element.scrollWidth }));
      assert.ok(fits.page <= fits.viewport && fits.content <= fits.panel, `Text lab fits ${theme} ${width}: ${JSON.stringify(fits)}`);
      const choices = lab.locator('.stage-seg');
      assert.ok(await choices.evaluate(row => row.scrollWidth <= row.clientWidth),
        `All five targets visible at ${width}px`);
      await input.fill('Example1 150473');
      await page.screenshot({ path: join(output, `text-hash-${theme}-${width}.png`), fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await menu(page, 'Dark theme');
  await lab.getByRole('button', { name: 'Reset text experiment' }).click();
  assert.equal(await readHash(), sha(''));
  assert.equal(await lab.getByRole('heading', { name: 'You mined by hand' }).count(), 0);
  await openTab(page, 'Panorama');
  assert.deepEqual(await snapshot(page), before, 'Text hashing leaves simulator and wallets unchanged');
  await openTab(page, 'Hash lab');
  assert.equal(await readHash(), sha(''), 'Text is not persisted across leaving');
  return ['Visible text matches independent SHA-256 including whitespace and Unicode',
    'Manual zero match reveals teaching; automation finds verified 00 and 00000 matches',
    'Text lab fits five widths in both themes; reset and navigation preserve simulator state'];
}
