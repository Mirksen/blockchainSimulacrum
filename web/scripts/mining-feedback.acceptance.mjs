import assert from 'node:assert/strict';
import { join } from 'node:path';
import { atOnce, eventually, expect, menu, openPage, openTab, settle, workbench } from './workbench.helpers.mjs';

// Real UI, real proofs, isolated browser storage; synthetic names and no pool writes.
export async function verifyMiningFeedback(browser, baseURL, output) {
  const page = await openPage(browser, 'returning', { viewport: { width: 1512, height: 860 }, reducedMotion: 'no-preference' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  // Fixed header times make the tenth-block adjustment deterministic. Timers keep running.
  await page.clock.setFixedTime(new Date('2026-01-02T12:00:00Z'));
  await page.addInitScript(() => {
    globalThis.feedbackAnimations = [];
    globalThis.chainAnimations = [];
    document.addEventListener('animationstart', (/** @type {AnimationEvent & { target: HTMLElement }} */ event) => {
      globalThis.feedbackAnimations.push(event.animationName);
      if (!event.target.closest('.chain-band-item.is-found')) return;
      globalThis.chainAnimations.push(event.animationName);
      if (event.animationName === 'forge-close' && event.target.matches('.block-body')) {
        globalThis.closingBody = getComputedStyle(event.target).backgroundImage;
      }
    });
  });
  // Reproduce a cold first visit. Mining must not wait for the lazy effects
  // chunk, and the first result must still animate when it arrives.
  let releaseEffects;
  const ready = new Promise(resolve => { releaseEffects = resolve; });
  await page.route('**/assets/flightClock-*.js', async route => {
    await ready;
    await route.continue();
  });
  try {
    await page.goto(baseURL);
    const wb = workbench(page);
    await wb.tile(0).waitFor();
    await atOnce(async () => assert.equal(await page.locator('.is-found').count(), 0));
    await menu(page, 'Settings');
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
    await settings.getByLabel('Mining difficulty', { exact: true }).fill('1');
    await settings.getByLabel('Halving interval', { exact: true }).fill('5');
    await settings.getByRole('button', { name: 'Done' }).click();
    await menu(page, 'Sound');
    // Observe the actual SVG while frames are drawn, including the staggered demo payments.
    await page.evaluate(() => {
      const paid = new Set();
      const seen = globalThis.trails = { reward: false, payments: 0, bright: false };
      const observer = new MutationObserver(() => {
        for (const tail of document.querySelectorAll('.light-tail[d]')) {
          // At a few frames per second a trail may only be caught while it fades in, so every
          // payment has to be drawn in its color, but only one has to be caught bright.
          const opacity = Number(tail.style.opacity);
          if (!opacity) continue;
          if (tail.closest('.nova-flight') && opacity >= 0.1) seen.reward = true;
          const payment = tail.closest('.pending-flights g');
          if (payment && opacity >= 0.1) seen.bright = true;
          if (!payment || paid.has(payment)) continue;
          const sender = [...document.querySelectorAll('.wallets-card-row')].find(row =>
            row.querySelector('.wallets-card-nm').textContent === payment.dataset.from);
          if (sender && getComputedStyle(tail).fill === getComputedStyle(sender.querySelector('.card-kit-av')).backgroundColor) {
            paid.add(payment);
            seen.payments = paid.size;
          }
        }
        if (seen.reward && seen.bright && paid.size === 5) observer.disconnect();
      });
      observer.observe(document.body, { subtree: true, attributeFilter: ['d'] });
    });
    const openBody = await eventually(async () => {
      const openBody = await page.locator('.chain-band-cand .block-body').evaluate(el => getComputedStyle(el).backgroundImage);
      assert.match(openBody, /circuit-.*\.webp/);
      return openBody;
    });
    await page.getByRole('button', { name: 'Start demo', exact: true }).click();
    await wb.mine(2).waitFor();
    releaseEffects();
    // The animation must come from the live chain, not just the notice.
    await page.waitForFunction(() => {
      const tile = document.querySelector('.chain-band-item.is-found');
      return tile?.querySelector('.block-stamp') && tile.querySelector('.chain-band-link-dot');
    });
    const first = page.locator('.chain-band-item.is-found');
    await first.locator('.block-base, .block-body, .block-lid, .block-light').evaluateAll(async layers => {
      if (layers.length !== 4) throw new Error('Missing a Blender pass');
      await Promise.all(layers.flatMap(layer => {
        const urls = [...getComputedStyle(layer).backgroundImage.matchAll(/url\("([^"]+)"\)/g)];
        if (!urls.length) throw new Error(`Missing image for ${layer.className}`);
        return urls.map(([, url]) => {
          const image = new Image();
          image.src = url;
          return image.decode();
        });
      }));
    });
    await page.waitForFunction(() => ['forge-close', 'forge-seal', 'forge-wave', 'forge-sparks', 'forge-join'].every(name =>
      globalThis.chainAnimations.includes(name)));
    await eventually(async () => assert.equal(await page.evaluate(() => globalThis.closingBody), openBody,
      'The found block keeps the same circuit board as the lid starts closing'));
    await eventually(async () => assert.equal(await first.evaluate(el => getComputedStyle(el).getPropertyValue('--bitcoin').trim()), '#f7931a'));
    await expect(page.locator('.chain-band-cand .block-stamp')).toHaveCount(0);
    await page.waitForFunction(() => globalThis.trails.reward && globalThis.trails.bright && globalThis.trails.payments === 5);
    await expect(page.locator('.wallets-card-row[data-incoming]')).toHaveCount(5);
    const balances = await page.locator('.wallets-card-bal').allTextContents();
    await page.getByRole('button', { name: 'Replay last block' }).click();
    await page.locator('.nova-flight .light-tail[d]').waitFor();
    await atOnce(async () => assert.deepEqual(await page.locator('.wallets-card-bal').allTextContents(), balances));
    await atOnce(async () => assert.equal(await wb.mine(2).count(), 1, 'Replaying a reward leaves the next block alone'));
    const home = page.getByRole('link', { name: 'proofofwork.fyi home' });
    await openTab(page, 'Hash lab');
    await home.click();
    await wb.mine(2).waitFor();
    await eventually(async () => assert.equal(new URL(page.url()).hash, '#/'));
    await atOnce(async () => assert.equal(await page.locator('.chain-band-item.is-found').count(), 0, 'Home preserves the chain without a new find'));
    for (let index = 2; index <= 10; index++) {
      await wb.mine(index).click();
      await wb.mine(index + 1).waitFor();
    }
    const notes = page.getByRole('complementary', { name: 'What changed' });
    await notes.locator('.kf-note.is-up.is-live').waitFor();
    await notes.locator('.kf-note.is-halving.is-live').waitFor();
    // The word about a found block stays off the tools. Each block replaces it, so find and measure it in one step.
    await page.waitForFunction(() => {
      const box = document.querySelector('.pan-success')?.getBoundingClientRect();
      if (!box?.height) return false;
      return ![...document.querySelectorAll('.top-bar button, .wb-band button')].map(button => button.getBoundingClientRect())
        .some(button => button.width && button.left < box.right && button.right > box.left && button.top < box.bottom && button.bottom > box.top);
    });
    // A smaller window would hide the icon before its sparks have started.
    await page.waitForFunction(() => globalThis.feedbackAnimations.includes('kf-rule-spark'));
    // An explanation of something that happens now is no use below the window.
    for (const size of [{ width: 1366, height: 657 }, { width: 844, height: 390 }, { width: 390, height: 664 }, { width: 1512, height: 860 }]) {
      await page.setViewportSize(size);
      await page.evaluate(() => scrollTo(0, 0));
      await eventually(async () => assert.deepEqual(await page.evaluate(() => {
        const note = document.querySelector('.kf-note')?.getBoundingClientRect();
        if (!note) return null;
        const mine = document.querySelector('.next-block-action').getBoundingClientRect();
        return { seen: note.height > 0 && note.top >= 0 && note.bottom <= innerHeight, overMine: note.top < mine.bottom && note.bottom > mine.top && note.left < mine.right && note.right > mine.left };
      }), { seen: true, overMine: false }, `The newest note is in the window at ${size.width} × ${size.height} and leaves Mine block free`));
    }
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await eventually(async () => assert.ok(await page.evaluate(() =>
      document.querySelector('.wb-notes').getBoundingClientRect().top >= document.querySelector('.wb-grid').getBoundingClientRect().bottom - 1),
    'At the end of the page the notes stand below the cards and cover none'));
    // On an upright phone they take a place above everything else. Nothing below them moves when one goes.
    await page.setViewportSize({ width: 390, height: 664 });
    await settle(page);
    for (const top of [420, 200]) {
      await page.evaluate(top => scrollTo(0, top), top);
      await atOnce(async () => assert.equal(await page.evaluate(async () => {
        const action = () => Math.round(document.querySelector('.next-block-action').getBoundingClientRect().top);
        const before = action();
        /** @type {HTMLElement} */ (document.querySelector('.kf-note-ok')).click();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return action() - before;
      }), 0, `Mine block stays in place when a note goes at ${top} px`));
    }
    await expect(notes).toHaveCount(0);
    await page.setViewportSize({ width: 1512, height: 860 });
    await page.evaluate(() => scrollTo(0, 0));
    await settle(page);
    await eventually(async () => assert.ok(await page.locator('.next-block').evaluate(el =>
      el.querySelector('.next-block-lanes').getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom),
    'The miner lanes remain inside their card above the lower cards'));
    // Panorama scrolls as one page. The three cards share a row, not a nested scroller.
    const cards = page.locator('.wb-grid');
    await eventually(async () => assert.equal(await cards.evaluate(el => getComputedStyle(el).overflowY), 'visible'));
    await cards.scrollIntoViewIfNeeded();
    await eventually(async () => {
      const reachable = await page.evaluate(() => {
        const grid = document.querySelector('.wb-grid').getBoundingClientRect();
        const row = ['.wb-next', '.wb-mempool', '.wb-wallets'].map(selector => document.querySelector(selector).getBoundingClientRect());
        return row.every((box, i) => box.bottom <= grid.bottom + 1 && box.top === row[0].top && (!i || box.left > row[i-1].right));
      });
      assert.ok(reachable, 'Bottom cards are reachable above the explanations');
    });
    await page.screenshot({ path: join(output, 'mining-feedback-desktop.png') });
    await page.evaluate(() => scrollTo(0, 0));
    await eventually(async () => {
      const animations = await page.evaluate(() => globalThis.feedbackAnimations);
      for (const name of ['wb-block-arrive', 'kf-rule-spark', 'kf-half-left', 'kf-extra-zero']) {
        assert.ok(animations.includes(name), `Observed ${name}`);
      }
    });
    for (const width of [320, 390, 768, 1200]) {
      await page.setViewportSize({ width, height: 860 });
      await settle(page);
      await eventually(async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `No overflow at ${width}px`));
      if (width === 390) await page.screenshot({ path: join(output, 'mining-feedback-phone.png'), fullPage: true });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await settle(page);
    await page.getByRole('button', { name: 'Show the blocks as a list' }).click();
    await atOnce(async () => assert.equal(await page.locator('.is-found').count(), 0, 'Switching representations replays no block'));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await wb.mine(11).click();
    await wb.mine(12).waitFor();
    await eventually(async () => assert.equal(await page.locator('.chain-timeline-row.is-found').evaluate(el => getComputedStyle(el).animationName), 'none'));
    await atOnce(async () => assert.equal(await page.locator('.nova-flight, .pending-flights').count(), 0));
    await expect(page.locator('.pan-success'), 'Reduced motion retains the notice').toHaveCount(1);
    await eventually(async () => assert.equal(await page.locator('.chain-timeline-row.is-found .block-stamp').evaluate(el =>
      getComputedStyle(el).animationName), 'none'));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => { globalThis.feedbackAnimations = []; });
    await wb.mine(12).click();
    await wb.mine(13).waitFor();
    await page.waitForFunction(() => globalThis.feedbackAnimations.includes('wb-block-arrive'));
    await page.screenshot({ path: join(output, 'mining-feedback-list.png'), fullPage: true });
    await page.reload();
    await wb.mine(13).waitFor();
    await atOnce(async () => assert.equal(await page.locator('.is-found, .kf-note.is-live, .pan-success').count(), 0, 'Restored history never celebrates'));
    await wb.mine(13).click();
    await wb.mine(14).waitFor();
    await expect(page.locator('.chain-timeline-row.is-found'), 'Restored chains celebrate their next live block').toHaveCount(1);
    assert.deepEqual(errors, []);
    return ['Mining feedback: top notice, footer explanations, simultaneous difficulty and halving, real arrival and glyph animations, phone row/list, reduced motion, restore without replay'];
  } finally { releaseEffects(); await page.close(); }
}
