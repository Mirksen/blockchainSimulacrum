import assert from 'node:assert/strict';
import { applyIdea } from './transfer.helpers.mjs';
import { join } from 'node:path';
import { asReturningVisitor, headerHash, isolateNetwork, labHeader, menu, openTab, progressBefore, settle, snapshot } from './workbench.helpers.mjs';
import { MISSIONS } from '../src/lib/missions.js';

// Real browser proofs, local state only. No challenge or proof is sent to the pool.
export async function verifyForkLab(page, output, before) {
  await openTab(page, 'Chain lab');
  await page.getByRole('button', { name: 'Competing branches', exact: true }).click();
  const lab = page.locator('.fork-experiment');
  const rounds = count => lab.getByText(`${count} / 12 new blocks`, { exact: true });
  const selected = name => lab.getByText(`${name} is selected.`, { exact: true });
  const step = async count => {
    await lab.getByRole('button', { name: 'Mine one block', exact: true }).click();
    await rounds(count).waitFor();
    await lab.getByRole('button', { name: 'Run experiment', exact: true }).waitFor();
  };
  await lab.getByText(/Work is tied/).waitFor();
  const block = lab.getByRole('button', { name: 'Alternative · Block 3', exact: true });
  await block.locator('.block-stamp').waitFor();
  await block.press('Enter');
  const inspector = page.getByRole('dialog', { name: 'Alternative · Block 3' });
  await inspector.locator('.block-stamp').waitFor();
  assert.match(await inspector.innerText(), /A different later record confirms the order/);
  await page.keyboard.press('Escape');
  await inspector.waitFor({ state: 'detached' });
  assert.ok(await block.evaluate(element => element === document.activeElement));
  await lab.getByRole('radio', { name: 'Rewrite history', exact: true }).check();
  const power = lab.getByRole('slider', { name: 'Alternative hash power', exact: true });
  await power.focus();
  await power.press('End');
  assert.equal(await power.inputValue(), '100');
  await step(1);
  await selected('Original').waitFor();
  await step(2);
  await lab.getByText(/Work is tied/).waitFor();
  await selected('Original').waitFor();
  await step(3);
  await selected('Alternative').waitFor();
  await lab.getByText(/The alternative gained more valid work/).waitFor();
  await power.focus();
  await power.press('Home');
  await step(4);
  await lab.getByText(/Work is tied/).waitFor();
  await selected('Alternative').waitFor();
  await step(5);
  await selected('Original').waitFor();

  // Every drawn block opens its record; read each branch from the shared ancestor on.
  const branches = [];
  for (const name of ['Original', 'Alternative']) {
    const blocks = [];
    for (const context of ['Shared ancestor', name]) {
      for (const drawn of await lab.getByRole('button', { name: new RegExp(`^${context} · Block \\d+$`) }).all()) {
        await drawn.click();
        const record = page.getByRole('dialog', { name: new RegExp(`^${context} · Block`) });
        const [nonce, hash, previousHash] = await record.locator('dd').allInnerTexts();
        blocks.push({ number: Number((await record.getByRole('heading').innerText()).replace('Block ', '')),
          data: await record.locator('p').nth(1).textContent(), previousHash, nonce: Number(nonce), hash });
        await page.keyboard.press('Escape');
        await record.waitFor({ state: 'detached' });
      }
    }
    branches.push({ blocks, work: Number((await lab.getByRole('article', { name, exact: true }).getByText(/work units$/).first().innerText()).split(' ')[0]) });
  }
  const proofChecks = branches.map(({ blocks, work }) => {
    const checks = blocks.map((block, index) => {
      const hash = headerHash(labHeader({ ...block, bits: 0x200fffff }));
      return block.number === index + 1 && hash === block.hash && hash.startsWith('0') &&
        block.previousHash === (index ? blocks[index - 1].hash : '0'.repeat(64));
    });
    return { valid: checks.every(Boolean), count: blocks.length, work };
  });
  for (const proof of proofChecks) { assert.ok(proof.valid, JSON.stringify(proof)); assert.equal(proof.work, proof.count * 16); }

  for (const theme of ['dark', 'light']) {
    if (await page.locator('html').getAttribute('data-theme') !== theme) await menu(page, theme === 'light' ? 'Light theme' : 'Dark theme');
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 960 });
      await settle(page);
      const fits = await lab.evaluate(element => ({ page: document.documentElement.scrollWidth, viewport: innerWidth,
        lab: element.scrollWidth, width: element.clientWidth }));
      assert.ok(fits.page <= fits.viewport && fits.lab <= fits.width, JSON.stringify(fits));
      assert.equal(await lab.locator('.btn-emphasized').count(), 1);
      await page.evaluate(() => { scrollTo(0, 0); document.querySelector('.chain-lab').scrollTop = 0; });
      await page.screenshot({ path: join(output, `fork-lab-${theme}-${width}.png`), fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await settle(page);
  await lab.getByRole('button', { name: 'Reset fork experiment' }).click();
  await power.focus();
  await power.press('End');
  await lab.getByRole('button', { name: 'Run experiment', exact: true }).click();
  await rounds(12).waitFor({ timeout: 30000 });
  assert.equal(await lab.getByRole('button', { name: 'Mine one block' }).isDisabled(), true);
  assert.equal(await lab.getByRole('button', { name: 'Run experiment' }).isDisabled(), true);
  await lab.getByRole('button', { name: 'Reset fork experiment' }).click();
  await lab.getByRole('button', { name: 'Run experiment' }).press('Enter');
  await lab.getByRole('button', { name: 'Stop experiment' }).press('Enter');
  const stoppedAt = await lab.locator('.stage-pill').innerText();
  await page.clock.runFor(1000);
  assert.equal(await lab.locator('.stage-pill').innerText(), stoppedAt);
  await lab.getByRole('status').filter({ hasText: 'Experiment stopped' }).waitFor();
  await openTab(page, 'Panorama');
  assert.deepEqual(await snapshot(page), before, 'Fork lab never changes the simulator');
  return ['Fork lab: real double SHA-256 proofs, strict-work switches in both directions and incumbent preserved on ties',
    'Fork lab: twelve-block cap, Stop, simulator isolation, both themes and four viewport widths'];
}

export async function verifyForkMission(browser, baseURL, output) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.install();
  await isolateNetwork(page);
  await asReturningVisitor(page);
  // Fixture: a browser record with every mission before Follow the stronger chain completed.
  const fixture = progressBefore('follow-stronger-chain');
  const earlier = fixture.completed.length;
  const counted = count => `${count} of ${MISSIONS.length} done`;
  try {
    await page.goto(baseURL);
    await page.getByRole('button', { name: 'Start demo', exact: true }).waitFor();
    // CI builds with usage sharing configured. Answer its independent notice
    // through the real control before it can cover a lower mission action.
    const notice = page.locator('.usage-consent');
    if (await notice.isVisible()) await notice.getByRole('button', { name: 'Opt out', exact: true }).click();
    await page.evaluate(progress => {
      localStorage.setItem('proofofwork-rail-collapsed', '0');
      localStorage.setItem('proofofwork-missions', JSON.stringify(progress));
    }, fixture);
    await page.reload();
    const rail = page.locator('.wb-rail');
    await rail.getByText(counted(earlier), { exact: false }).waitFor();
    await rail.getByRole('button', { name: 'Show me', exact: true }).click();
    const lab = page.locator('.fork-experiment');
    await lab.getByRole('radio', { name: 'Rewrite history' }).check();
    const power = lab.getByRole('slider', { name: 'Alternative hash power' });
    await power.focus(); await power.press('End');
    // Closing guidance during a paced run revokes its lesson authority.
    await lab.getByRole('button', { name: 'Mine one block' }).click();
    await lab.getByText('1 / 12 new blocks', { exact: true }).waitFor();
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await lab.getByRole('button', { name: 'Run experiment' }).click();
    await lab.getByText('2 / 12 new blocks', { exact: true }).waitFor();
    const partial = await page.evaluate(() => localStorage.getItem('proofofwork-missions'));
    await rail.getByRole('button', { name: 'Collapse mission rail' }).click();
    await page.clock.runFor(1000);
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => localStorage.getItem('proofofwork-missions')), partial,
      'Hidden guidance cannot receive a late mission completion');
    await lab.getByText('0 / 12 new blocks', { exact: true }).waitFor();
    await page.clock.resume();
    await rail.getByRole('button', { name: 'Missions – expand' }).click();
    await rail.getByRole('button', { name: 'Show me', exact: true }).click();
    await lab.getByRole('radio', { name: 'Rewrite history' }).check();
    await power.focus(); await power.press('End');
    for (let i = 1; i <= 3; i++) {
      await lab.getByRole('button', { name: 'Mine one block' }).click();
      await lab.getByText(`${i} / 12 new blocks`, { exact: true }).waitFor();
    }
    await applyIdea(page, 'follow-stronger-chain');
    await rail.getByText(counted(earlier + 1), { exact: false }).waitFor();
    await lab.getByText(/The alternative gained more valid work/).waitFor();
    assert.equal(await page.locator('.coach-mark.is-active').count(), 0);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('proofofwork-missions')));
    assert.equal(stored.completed.at(-1), 'follow-stronger-chain');
    await page.screenshot({ path: join(output, 'fork-mission-complete.png'), fullPage: true });
    await page.reload();
    await rail.getByText(counted(earlier + 1), { exact: false }).waitFor();
    assert.deepEqual(errors, []);
    return [`Fork mission: progress through mission ${earlier} unlocks mission ${earlier + 1}; hiding guidance cancels pending work; actual rewrite proof switches complete and persist it`];
  } finally { await page.close(); }
}
