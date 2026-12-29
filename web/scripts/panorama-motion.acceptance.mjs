import assert from 'node:assert/strict';
import { verifyArrivals, verifyGenesis, verifyListExit, verifyRate, verifyResume } from './panorama-arrivals.acceptance.mjs';
import { savedLongChain } from './long-chain.acceptance.mjs';
import { atOnce, eventually, expect, gone, openPage } from './workbench.helpers.mjs';

// Pin an intermediate frame of the real animation, independent of browser speed.
async function interrupt(page, button, model, close, reduced) {
  const opener = page.locator(button).first();
  await opener.scrollIntoViewIfNeeded();
  await opener.press('Enter');
  const housing = page.locator(model);
  await housing.waitFor();
  await atOnce(async () => {
    const { animated, before, after } = await housing.evaluate((node, selector) => {
      const zoom = node.getAnimations()[0];
      const box = () => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return [x + width / 2, y + height / 2, width];
      };
      const before = box();
      document.querySelector(selector).click();
      return { animated: !!zoom, before, after: box() };
    }, close);
    assert.equal(animated, !reduced, button);
    if (!reduced) assert.ok(before.every((value, i) => Math.abs(value - after[i]) < 1), `${button} changed position or size at reversal`);
  });
  await gone(housing);
  await expect(opener, button).toBeFocused();
}

async function verifyPayment(page, reduced) {
  const open = page.locator('.mempool-card-action .btn-tinted');
  const form = page.locator('.mempool-card-form');
  const submit = form.locator('button[type=submit]');
  const initial = await page.locator('.mempool-card-tx[data-txid]').count();
  const owner = await page.locator('.wallets-card-row').evaluateAll(rows =>
    rows.find(row => parseFloat(row.querySelector('.wallets-card-bal').textContent) > 0.25).querySelector('.wallets-card-nm').textContent);
  for (const [recipient, rate] of [['Alice', '5'], ['Bob', '20']]) {
    await open.press('Enter');
    await submit.press('Enter');
    await expect(form).not.toHaveAttribute('inert');
    await eventually(async () => assert.ok(await form.locator('[aria-invalid=true]').count() > 0));
    await form.locator('select').nth(0).selectOption({ label: owner });
    await form.locator('select').nth(1).selectOption({ label: recipient });
    await form.locator('input').first().fill('0.1');
    if (recipient === 'Alice') await verifyRate(page, form, reduced);
    await form.locator('select').nth(2).selectOption(rate);
    await page.evaluate(() => { window.arrivals = []; });
    await submit.press('Enter');
    await gone(form);
    await expect(open).toBeFocused();
    await eventually(async () => assert.deepEqual(await page.evaluate(() => window.arrivals), reduced ? [] : [recipient]));
  }
  await expect(page.locator('.mempool-card-tx[data-txid] .tx-to .tx-name')).toHaveCount(initial + 2);
}

export async function verifyPanoramaMotion(browser, base) {
  if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) return;
  const seed = await savedLongChain(1);
  const resumed = await savedLongChain(60);
  for (const [width, height, reduced] of /** @type {[number, number, boolean][]} */ ([[1440, 900, false], [390, 844, false], [390, 844, true]])) {
    const page = await openPage(browser, 'introduced', { viewport: { width, height }, reducedMotion: reduced ? 'reduce' : 'no-preference', serviceWorkers: 'block' });
    try {
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      // Exercise both start buttons on each device. On the phone,
      // explore the restored chain once in each layout.
      const mineFirst = width < 1024 && !reduced;
      await verifyGenesis(page, base, reduced, mineFirst);
      await verifyResume(page, resumed, reduced, !mineFirst);
      if (mineFirst) await verifyListExit(page);
      await page.addInitScript(chain => {
        localStorage.setItem('proofofwork-chain', chain);
        localStorage.setItem('proofofwork-start', 'play');
        localStorage.setItem('proofofwork-panorama-intro', 'hide');
        const animate = Element.prototype.animate;
        window.arrivals = [];
        window.effects = [];
        Element.prototype.animate = function (/** @type {Keyframe[]} */ frames, timing) {
          const animation = animate.call(this, frames, timing);
          if (this.matches('.pan-model, .net-display') && frames.at(-1)?.transform === 'none') {
            animation.pause();
            animation.currentTime = 110;
          }
          if (this.matches('.mempool-card-tx') && frames.some(frame => frame.boxShadow)) {
            window.arrivals.push(this.querySelector('.tx-to .tx-name').textContent);
          }
          if (this.matches('.miner-drawer, .details-modal-av') && frames[0]?.transform) window.effects.push(this.classList[0]);
          if (window.motion && this.matches(window.motion.selector)) {
            animation.pause();
            animation.currentTime = 0;
            window.motion.effects.push(/** @type {ElementAnimation} */ (animation));
          }
          return animation;
        };
      }, seed);
      await page.goto(new URL('/?lang=en', base).href);
      await page.locator('.chain-band-tile-face').first().waitFor();
      const reverse = button => interrupt(page, button, '.pan-inspector .pan-model', '.pan-inspector .pan-x', reduced);
      await page.locator('.mempool-card .repeat-toggle[aria-pressed=true]').press('Enter');
      await reverse('.chain-band-tile-face');
      if (width < 1024) {
        const change = page.locator('.chain-view-switch');
        await change.press('Enter');
        await reverse('.chain-timeline-sum');
        await change.press('Enter');
      }
      await page.locator('.wb-network').press('Enter');
      await interrupt(page, '.net-tile', '.net-display', '.net-detail .net-dismiss', reduced);
      await page.keyboard.press('Escape');
      await gone(page.locator('.net-desk'));

      const toggle = page.locator('.chain-details-toggle');
      await atOnce(async () => {
        const folded = await toggle.evaluate(async (/** @type {HTMLElement} */ button) => {
          const grid = document.querySelector('.wb-grid');
          const top = grid.getBoundingClientRect().top;
          button.focus();
          button.click();
          await Promise.resolve();
          const fold = document.querySelector('.chain-fold');
          const animations = fold.getAnimations();
          for (const fx of animations) { fx.pause(); fx.currentTime = 0; }
          const start = grid.getBoundingClientRect().top;
          for (const fx of animations) fx.finish();
          return animations.length > 0 && Math.abs(start - top) < 1;
        });
        assert.equal(folded, !reduced);
      });
      await page.locator('.chain-details .kf').waitFor();
      await toggle.press('Escape');
      await gone(page.locator('.chain-details'));
      await atOnce(async () => {
        const marked = await page.locator('.next-block-lane-end button').first().evaluate(async (/** @type {HTMLElement} */ button) => {
          button.click();
          await Promise.resolve();
          return button.querySelector('path').getAnimations().length > 0;
        });
        assert.equal(marked, !reduced);
      });
      const miner = page.locator('.next-block-who').first();
      await miner.press('Enter');
      await page.locator('.miner-drawer .close-button').press('Enter');
      await gone(page.locator('.miner-drawer'));
      await expect(miner).toBeFocused();
      const wallet = page.locator('.wallets-card-row').first();
      await wallet.scrollIntoViewIfNeeded();
      await wallet.press('Enter');
      // Closed before its first frame there would be nothing to fly home.
      await expect(page.locator('dialog:has(.participant-details-modal)')).toHaveCSS('opacity', '1');
      await page.keyboard.press('Escape');
      await gone(page.locator('.participant-details-modal'));
      // The initial of the wallet flies out of its row and home again.
      await eventually(async () => assert.deepEqual(await page.evaluate(() => window.effects), reduced ? [] : ['miner-drawer', 'details-modal-av', 'details-modal-av']));
      await verifyPayment(page, reduced);
      await verifyArrivals(page, width, reduced);
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
}
