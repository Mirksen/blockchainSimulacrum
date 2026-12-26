import assert from 'node:assert/strict';

// Only the unmined welcome screen has the real Genesis housing. Interrupt
// the flight immediately so even a slow browser checks the same frame.
export async function verifyGenesis(page, base, reduced) {
  await page.addInitScript(() => localStorage.setItem('proofofwork-start', 'play'));
  await page.goto(new URL('/?lang=en', base).href);
  await page.locator('.welcome-art .block-assembly').waitFor();
  await page.locator('.chain-band-tile-face .block-assembly').first().waitFor();
  const result = await page.locator('.welcome-explore').evaluate(button => {
    const source = document.querySelector('.welcome-art .pan-model').getBoundingClientRect();
    button.click();
    const layer = document.querySelector('.genesis-landing');
    if (!layer) return null;
    const model = layer.querySelector(':scope > .pan-model');
    const block = model.getBoundingClientRect();
    const [flight] = model.getAnimations();
    flight.pause();
    flight.currentTime = 536;
    const at = model.getBoundingClientRect();
    // Closing Welcome can move the usage notice above the chain.
    const goal = document.querySelector('.chain-band-item[data-index="0"] .block-assembly').getBoundingClientRect();
    const offset = Math.hypot(at.x - goal.x + (at.width - goal.width) / 2, at.y - goal.y + (at.height - goal.height) / 2);
    const ids = [...document.querySelectorAll('[id]')].map(node => node.id);
    const ok = layer.inert && layer.querySelectorAll('canvas').length === 2 &&
      Math.abs(block.x - source.x) < 1 && Math.abs(block.width - source.width) < 1 &&
      offset < 6 && Math.abs(at.width - goal.width) < 8 &&
      getComputedStyle(layer).pointerEvents === 'none' && new Set(ids).size === ids.length;
    window.dispatchEvent(new Event('resize'));
    return ok && !layer.isConnected;
  });
  assert.equal(result, reduced ? null : true, 'Genesis lifts from the welcome model and releases the desk on resize');
  await page.locator('dialog[open]').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.genesis-landing, .next-block-lane.is-live').count(), 0);
}

// Limit the frame lock to the action under test. Other controls, loading,
// focus restoration and unrelated motion keep working as usual.
async function watch(page, selector) {
  await page.evaluate(selector => { window.motion = { selector, effects: [] }; }, selector);
}

async function finish(page, reduced) {
  const { selector, effects } = await page.evaluate(() => {
    const { selector, effects } = window.motion;
    window.motion = null;
    const values = effects.map(a => ({
      text: a.effect.target.textContent, delay: a.effect.getTiming().delay,
      inert: a.effect.target.inert, node: a.effect.target.classList[0]
    }));
    for (const effect of effects) if (effect.playState !== 'idle') effect.finish();
    return { selector, effects: values };
  });
  assert.equal(effects.length > 0, !reduced, selector);
  return effects;
}

export async function verifyRate(page, form, reduced) {
  const select = form.locator('.mempool-card-rate select');
  await select.selectOption('1');
  await watch(page, '.mempool-card-preview span');
  await select.selectOption('20');
  const effects = await finish(page, reduced);
  const fields = await form.locator('.mempool-card-preview span').allTextContents();
  assert.equal(fields.length, 2);
  if (!reduced) {
    assert.deepEqual(effects.map(e => e.text), fields.reverse());
    assert.ok(effects[0].delay < effects[1].delay, 'Fee leads change');
  }
}

async function receipt(page, reduced) {
  const open = page.locator('.mempool-card-open[aria-current=true]');
  const row = page.locator('.mempool-card-tx').filter({ has: open });
  const id = await row.getAttribute('data-txid');
  const source = row.locator('.mempool-card-amt');
  const amount = await source.textContent();
  await row.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const before = await source.boundingBox();
  await watch(page, '.receipt-amount');
  await open.press('Enter');
  const value = await page.locator('.details-modal-amount-value').textContent();
  assert.ok(value.startsWith(amount));
  if (!reduced) {
    const copy = page.locator('.receipt-amount');
    assert.equal(await copy.textContent(), value);
    const first = await copy.locator('span').first().boundingBox();
    assert.ok(Math.abs(first.x - before.x) < 2 && Math.abs(first.width - before.width) < 2, 'Amount starts at its row');
    assert.ok(await copy.evaluate(el => el.inert && el.closest('dialog').open));
  }
  await page.keyboard.press('Escape');
  await page.locator('.transaction-details-modal').waitFor({ state: 'detached' });
  await finish(page, reduced);
  assert.equal(await page.locator('.receipt-amount').count(), 0);
  assert.ok(await open.evaluate(el => el === document.activeElement));

  const stop = page.locator('.follow-payment .close-button');
  await stop.scrollIntoViewIfNeeded();
  await watch(page, '.mempool-card-list');
  const top = await row.evaluate(n => n.getBoundingClientRect().top);
  await stop.press('Enter');
  const same = page.locator(`[data-txid="${id}"]`).first();
  if (!reduced) assert.ok(Math.abs((await same.boundingBox()).y - top) < 1, 'No jump on unfollow');
  await finish(page, reduced);
  await page.locator('.follow-exit').waitFor({ state: 'detached' });
  assert.equal(await same.locator('[aria-current=true]').count(), 0);
  assert.ok(await page.locator('.mempool-card-action .btn-tinted').evaluate(el => el === document.activeElement));
}

async function create(page, trigger, name, reduced) {
  const button = page.locator(trigger);
  await button.press('Enter');
  const input = page.locator('.wb-grid .create-name-form input');
  await watch(page, '.creation-initial');
  await input.fill('!');
  await input.press('Enter');
  await page.locator('.create-name-form [role=alert]').waitFor();
  assert.equal(await page.evaluate(() => window.motion.effects.length), 0);
  await input.fill(name);
  await input.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await input.press('Enter');
  await page.locator(`[data-wallet="${name}"]`).waitFor();
  const badge = await finish(page, reduced);
  assert.ok(badge.every(e => e.text === name[0] && e.inert));
  assert.ok(await button.evaluate(el => el === document.activeElement));
  await page.locator('.creation-initial, .creation-exit').first().waitFor({ state: 'detached' });
}

async function changeMiner(page, reduced) {
  const miners = page.locator('.next-block-who');
  await miners.first().press('Enter');
  const panel = page.locator('.miner-drawer');
  const first = await panel.getAttribute('aria-label');
  const original = await panel.elementHandle();
  await watch(page, '.miner-drawer-head:not([inert]), .miner-drawer-body');
  await miners.nth(1).press('Enter');
  assert.notEqual(await panel.getAttribute('aria-label'), first);
  assert.ok(await panel.evaluate((node, old) => node === old, original));
  const result = await finish(page, reduced);
  assert.deepEqual(result.map(e => e.node), reduced ? [] : ['miner-drawer-head', 'miner-drawer-body']);
  await panel.locator('.close-button:not(:disabled)').press('Enter');
  await panel.waitFor({ state: 'detached' });
}

export async function verifyArrivals(page, width, reduced) {
  await receipt(page, reduced);
  await create(page, '.wallets-card-new', 'Nova', reduced);
  await create(page, '.next-block-create-wrap button', 'Vega', reduced);
  await page.locator('.next-block-lane[data-miner=Vega]').waitFor();
  if (width >= 1280) await changeMiner(page, reduced);

  await watch(page, '.top-bar-menu');
  await page.locator('.top-bar-more').press('Enter');
  await page.locator('.top-bar-menu').waitFor();
  await finish(page, reduced);
  await watch(page, '.settings-dialog');
  await page.locator('.top-bar-menu button').filter({ hasText: 'Settings' }).press('Enter');
  await page.locator('.settings-dialog-panel').waitFor();
  await finish(page, reduced);
  await page.keyboard.press('Escape');
  await page.locator('.settings-dialog').waitFor({ state: 'detached' });

  const wide = width >= 1024;
  const opener = page.locator(wide ? '.mission-rail-access' : '.mission-rail-bar');
  await watch(page, wide ? '.wb-shell' : '.mission-rail-sheet');
  await opener.press('Enter');
  await page.locator(wide ? '.wb-rail .mission-rail-full' : '.mission-rail-sheet').waitFor();
  await finish(page, reduced);
  if (wide) await page.locator('.mission-rail-full .mission-rail-icon-btn').first().press('Enter');
  else await page.keyboard.press('Escape');
  assert.ok(await opener.evaluate(el => el === document.activeElement));
  assert.equal(await page.locator('.genesis-landing, .creation-initial, .receipt-amount, .follow-exit').count(), 0);
}
