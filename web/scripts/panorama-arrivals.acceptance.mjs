import assert from 'node:assert/strict';
import { atOnce, eventually, expect } from './workbench.helpers.mjs';

// Freeze the real housing at contact, independent of browser speed.
export async function verifyGenesis(page, base, reduced, mine = false) {
  await page.addInitScript(() => localStorage.setItem('proofofwork-start', 'play'));
  await page.goto(new URL('/?lang=en', base).href);
  await page.locator('.welcome-art .block-assembly').waitFor();
  await page.locator('.chain-band-tile-face .block-assembly').first().waitFor();
  await atOnce(async () => {
    const result = await page.locator(mine ? '.welcome-mine' : '.welcome-explore').evaluate(async button => {
      const source = document.querySelector('.welcome-art .pan-model').getBoundingClientRect();
      button.click();
      const layer = document.querySelector('.genesis-landing');
      if (!layer) return null;
      const model = layer.querySelector(':scope > .pan-model');
      const block = model.getBoundingClientRect();
      const [flight] = model.getAnimations();
      flight.pause();
      flight.currentTime = 536;
      // A fast find can re-centre the row during flight. Move its actual
      // layout by a known amount while the clock is pinned at contact.
      const row = document.querySelector('.chain-band-row');
      row.style.translate = '-36px 12px';
      await new Promise(requestAnimationFrame);
      const at = model.getBoundingClientRect();
      const goal = document.querySelector('.chain-band-item[data-index="0"] .block-assembly').getBoundingClientRect();
      row.style.translate = '';
      const offset = Math.hypot(at.x - goal.x + (at.width - goal.width) / 2, at.y - goal.y + (at.height - goal.height) / 2);
      const ids = [...document.querySelectorAll('[id]')].map(node => node.id);
      const seen = {
        inert: layer.inert && getComputedStyle(layer).pointerEvents === 'none', canvases: layer.querySelectorAll('canvas').length,
        start: Math.max(Math.abs(block.x - source.x), Math.abs(block.width - source.width)), landing: offset, width: Math.abs(at.width - goal.width),
        sameIds: ids.filter((id, index) => ids.indexOf(id) !== index).join(' ')
      };
      window.dispatchEvent(new Event('resize'));
      return { ...seen, left: layer.isConnected };
    });
    if (reduced) assert.equal(result, null, 'Genesis stays on the desk with reduced motion');
    else {
      const { start, landing, width, ...facts } = result ?? {};
      assert.deepEqual(facts, { inert: true, canvases: 2, sameIds: '', left: false }, 'Genesis lifts from the welcome model and releases the desk on resize');
      assert.ok(start < 1 && landing < 6 && width < 8, `Genesis starts on the welcome model and lands on its place: ${JSON.stringify({ start, landing, width })}`);
    }
  });
  await page.locator('dialog[open]').waitFor({ state: 'detached' });
  await expect(page.locator('.genesis-landing')).toHaveCount(0);
  if (!mine) await expect(page.locator('.next-block-lane.is-live')).toHaveCount(0);
}

// A restored chain follows the latest block. Genesis can be entirely
// absent from the DOM. Follow the actual model out of Welcome without
// scrolling the band, hiding a recent block or delaying the race.
export async function verifyResume(page, chain, reduced, mine) {
  await page.addInitScript(saved => {
    if (sessionStorage.getItem('restored')) return;
    sessionStorage.setItem('restored', '1');
    localStorage.setItem('proofofwork-chain', saved);
  }, chain);
  await page.reload();
  await page.locator('.welcome-art .block-assembly').waitFor();
  await page.locator('.chain-band-item[data-index="60"] .block-assembly').waitFor();
  await atOnce(async () => {
    const result = await page.locator(mine ? '.welcome-mine' : '.welcome-explore').evaluate(async button => {
      const row = document.querySelector('.chain-band-scroll');
      const left = row.scrollLeft;
      const source = document.querySelector('.welcome-art .pan-model');
      const at = source.getBoundingClientRect();
      const label = source.querySelector('.pan-screen b').textContent;
      const genesis = () => row.querySelector('[data-index="0"]');
      const hidden = left > 0 && !genesis();
      button.click();
      await Promise.resolve();
      const live = !!document.querySelector('.next-block-lane.is-live');
      const model = document.querySelector('.genesis-landing > .pan-model');
      const stayed = left === row.scrollLeft && !genesis();
      if (!model) return { hidden, stayed, live, flight: false };
      const [flight] = model.getAnimations();
      flight.pause();
      flight.currentTime = 0;
      const start = model.getBoundingClientRect();
      const same = label.startsWith('#60') && label === model.querySelector('.pan-screen b').textContent &&
        Math.abs(start.left - at.left) < 1 && Math.abs(start.width - at.width) < 1;
      // The automatic follow on a fast find must not cancel the departure.
      row.dispatchEvent(new Event('scroll'));
      flight.currentTime = 460;
      const end = model.getBoundingClientRect();
      const edge = end.x + end.width / 2 < row.getBoundingClientRect().left + row.clientWidth * .1;
      const tile = row.querySelector('[data-index="60"] .chain-band-tile-face');
      const departs = model.isConnected && edge && end.width < start.width * .6 && getComputedStyle(tile).opacity === '1';
      window.dispatchEvent(new WheelEvent('wheel'));
      return { hidden, stayed, live, flight: same && departs && !model.isConnected };
    });
    assert.deepEqual(result, { hidden: true, stayed: true, live: mine, flight: !reduced },
      'The opening block warps toward hidden Genesis without taking over the chain');
  });
  await page.locator('dialog[open]').waitFor({ state: 'detached' });
}

// A short phone hides the illustration. Dismissing Welcome must still
// release the block toward the older rows below the fold.
export async function verifyListExit(page) {
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: viewport.width, height: 660 });
  await page.evaluate(() => localStorage.setItem('proofofwork-chain-view', 'list'));
  await page.reload();
  await page.locator('.welcome-art .block-assembly').waitFor({ state: 'attached' });
  await page.locator('.chain-timeline-row[data-index="60"]').waitFor();
  await atOnce(async () => {
    const result = await page.locator('.pan-welcome .pan-x').evaluate(button => {
      const compact = !document.querySelector('.welcome-art').getBoundingClientRect().width;
      button.click();
      const model = document.querySelector('.genesis-landing > .pan-model');
      if (!model) return false;
      const [flight] = model.getAnimations();
      flight.pause();
      flight.currentTime = 175;
      const start = model.getBoundingClientRect();
      flight.currentTime = 460;
      const end = model.getBoundingClientRect();
      window.dispatchEvent(new Event('resize'));
      return compact && start.width > end.width && end.y > innerHeight * .85 && !model.isConnected;
    });
    assert.ok(result, 'Close sends the compact model down the list');
  });
  await expect(page.locator('.next-block-lane.is-live')).toHaveCount(0);
  await page.evaluate(() => localStorage.removeItem('proofofwork-chain-view'));
  await page.setViewportSize(viewport);
}

// Limit the frame lock to the action under test. Other controls, loading,
// focus restoration and unrelated motion keep working as usual.
async function watch(page, selector) {
  await page.evaluate(selector => { window.motion = { selector, effects: [] }; }, selector);
}

// Hands over what `watch` caught and stops watching, so it can only be asked once.
async function finish(page, reduced) {
  return atOnce(async () => {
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
  });
}

export async function verifyRate(page, form, reduced) {
  const select = form.locator('.mempool-card-rate select');
  await select.selectOption('1');
  await watch(page, '.mempool-card-preview span');
  await select.selectOption('20');
  await atOnce(async () => {
    const effects = await finish(page, reduced);
    const fields = await form.locator('.mempool-card-preview span').allTextContents();
    assert.equal(fields.length, 2);
    if (!reduced) {
      assert.deepEqual(effects.map(e => e.text), fields.reverse());
      assert.ok(effects[0].delay < effects[1].delay, 'Fee leads change');
    }
  });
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
  await eventually(async () => {
    const value = await page.locator('.details-modal-amount-value').textContent();
    assert.ok(value.startsWith(amount));
    if (!reduced) {
      const copy = page.locator('.receipt-amount');
      assert.equal(await copy.textContent(), value);
      const first = await copy.locator('span').first().boundingBox();
      assert.ok(Math.abs(first.x - before.x) < 2 && Math.abs(first.width - before.width) < 2, 'Amount starts at its row');
      assert.ok(await copy.evaluate(el => el.inert && el.closest('dialog').open));
    }
  });
  await page.keyboard.press('Escape');
  await page.locator('.transaction-details-modal').waitFor({ state: 'detached' });
  await finish(page, reduced);
  await expect(page.locator('.receipt-amount')).toHaveCount(0);
  await expect(open).toBeFocused();

  const stop = page.locator('.follow-payment .close-button');
  await stop.scrollIntoViewIfNeeded();
  await watch(page, '.mempool-card-list');
  const top = await row.evaluate(n => n.getBoundingClientRect().top);
  await stop.press('Enter');
  const same = page.locator(`[data-txid="${id}"]`).first();
  if (!reduced) await atOnce(async () => assert.ok(Math.abs((await same.boundingBox()).y - top) < 1, 'No jump on unfollow'));
  await finish(page, reduced);
  await page.locator('.follow-exit').waitFor({ state: 'detached' });
  await expect(same.locator('[aria-current=true]')).toHaveCount(0);
  await expect(page.locator('.mempool-card-action .btn-tinted')).toBeFocused();
}

async function create(page, trigger, name, reduced) {
  const button = page.locator(trigger);
  await button.press('Enter');
  const input = page.locator('.wb-grid .create-name-form input');
  await watch(page, '.creation-initial');
  await input.fill('!');
  await input.press('Enter');
  await page.locator('.create-name-form [role=alert]').waitFor();
  await atOnce(async () => assert.equal(await page.evaluate(() => window.motion.effects.length), 0));
  await input.fill(name);
  await input.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await input.press('Enter');
  await page.locator(`[data-wallet="${name}"]`).waitFor();
  await atOnce(async () => {
    const badge = await finish(page, reduced);
    assert.ok(badge.every(e => e.text === name[0] && e.inert));
  });
  await expect(button).toBeFocused();
  await page.locator('.creation-initial, .creation-exit').first().waitFor({ state: 'detached' });
}

async function changeMiner(page, reduced) {
  const miners = page.locator('.next-block-who');
  await miners.first().press('Enter');
  const panel = page.locator('.miner-drawer');
  const first = await panel.getAttribute('aria-label');
  // eslint-disable-next-line no-restricted-properties -- this very element has to stay
  const original = await panel.elementHandle();
  await watch(page, '.miner-drawer-head:not([inert]), .miner-drawer-body');
  await miners.nth(1).press('Enter');
  await eventually(async () => assert.notEqual(await panel.getAttribute('aria-label'), first));
  await atOnce(async () => assert.ok(await panel.evaluate((node, old) => node === old, original)));
  await atOnce(async () => {
    const result = await finish(page, reduced);
    assert.deepEqual(result.map(e => e.node), reduced ? [] : ['miner-drawer-head', 'miner-drawer-body']);
  });
  await panel.locator('.close-button:not(:disabled)').press('Enter');
  await panel.waitFor({ state: 'detached' });
}

export async function verifyArrivals(page, width, reduced) {
  await receipt(page, reduced);
  await create(page, '.wallets-card-new', 'Nova', reduced);
  await create(page, '.next-block-head .next-block-end button', 'Vega', reduced);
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
  await expect(opener).toBeFocused();
  await expect(page.locator('.genesis-landing, .creation-initial, .receipt-amount, .follow-exit')).toHaveCount(0);
}
