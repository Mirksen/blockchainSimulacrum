import assert from 'node:assert/strict';
import { mockLeaderboard } from './leaderboard-growth.acceptance.mjs';
import { atOnce, eventually, expect, openPage } from './workbench.helpers.mjs';
import { START_KEY } from '../src/lib/startChoice.js';

const phone = /** @type {const} */ ({ locale: 'de-DE', reducedMotion: 'reduce', hasTouch: true });

// Measure the text inside its card: overflow:hidden can leave the page width unchanged.
async function verifyBlockDetails(browser, base) {
  const page = await openPage(browser, 'returning', { ...phone, viewport: { width: 640, height: 360 } });
  try {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copiedHash = text; } } });
    });
    await page.goto(base);
    await page.getByRole('button', { name: 'Demo starten', exact: true }).first().click();
    await page.locator('.chain-band-tile').nth(1).click();
    const miner = page.locator('.selected-block-rows dd:has(.card-kit-av)');
    await expect(miner).toHaveText(/Blockbelohnung/, { useInnerText: true });
    await eventually(async () => assert.ok(await miner.evaluate(row => row.scrollWidth <= row.clientWidth), 'The miner row includes the reward'));

    await page.getByRole('button', { name: 'Block manipulieren', exact: true }).click();
    await page.locator('.selected-block-editor input').fill('1');
    await page.locator('.selected-block-editor [type=submit]').click();
    await page.locator('.chain-band.is-invalid').waitFor();
    await page.setViewportSize({ width: 320, height: 568 });
    await page.locator('.chain-view-switch').click();
    await page.locator('.chain-timeline-row[data-index="1"] .chain-timeline-sum').click();
    const detail = page.locator('.chain-timeline-det');
    await detail.waitFor();
    await detail.locator('.chain-band-copy').click();
    await eventually(async () => assert.equal(await page.evaluate(() => window.copiedHash), await detail.locator('.chain-timeline-full').first().textContent()));
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 568 });
      await eventually(async () => {
        const hashes = await detail.evaluate(card => {
          const bounds = card.getBoundingClientRect();
          const text = document.createRange();
          return [...card.querySelectorAll('.chain-timeline-full')].map(hash => {
            text.selectNodeContents(hash);
            return { length: hash.textContent.length, fits: [...text.getClientRects()].every(r =>
              r.left >= bounds.left - 0.5 && r.right <= bounds.right + 0.5) };
          });
        });
        assert.deepEqual(hashes, Array(2).fill({ length: 64, fits: true }), `Both hashes in the list at ${width}px`);
      });
      await eventually(async () => assert.ok(await detail.locator('.chain-timeline-det-check').evaluate(node => node.scrollWidth <= node.clientWidth)));
      await eventually(async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)));
    }
  } finally { await page.close(); }
}

export async function verifyViewportDetails(browser, base) {
  const page = await openPage(browser, 'first', { ...phone, viewport: { width: 568, height: 320 } });
  try {
    await mockLeaderboard(page);
    await page.goto(base);
    const welcome = page.locator('.pan-welcome');
    await welcome.locator('.welcome-mine').waitFor();
    if (process.env.EXPECT_POSTHOG === '1') await expect(welcome.locator('.usage-consent button')).toHaveCount(2);
    for (const [width, height] of [[568, 320], [569, 361], [761, 308], [768, 540]]) {
      await page.setViewportSize({ width, height });
      await eventually(async () => {
        const visible = await welcome.evaluate(card => {
          const bounds = card.getBoundingClientRect();
          return [...card.querySelectorAll('.welcome-mine, .usage-consent button, .usage-consent a')].every(button => {
            const box = button.getBoundingClientRect();
            return box.height > 0 && box.top >= bounds.top && box.bottom <= bounds.bottom &&
              box.left >= bounds.left && box.right <= bounds.right;
          });
        });
        assert.ok(visible, `Start and both usage choices fit in the welcome at ${width} × ${height}`);
      });
    }

    await page.addInitScript(key => {
      localStorage.setItem(key, 'play');
      localStorage.setItem('proofofwork-panorama-intro', 'hide');
      localStorage.setItem('pow.analytics.enabled', 'false');
    }, START_KEY);
    await page.reload();
    await page.locator('.leaderboard-ticker-row').first().waitFor();
    const more = page.locator('.top-bar-more');
    await more.click();
    await page.locator('.top-bar-usage summary').click();
    await eventually(async () => assert.ok(await page.locator('.top-bar-menu').evaluate(menu => {
      menu.scrollTop = menu.scrollHeight;
      const box = menu.getBoundingClientRect();
      const last = menu.querySelector('.top-bar-session button').getBoundingClientRect();
      return box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight && last.bottom <= box.bottom;
    }), 'The last menu item fits beneath the two-row header'));
    await page.keyboard.press('Escape');
    await expect(more).toBeFocused();

    for (const [width, height] of [[568, 320], [756, 308], [667, 375]]) {
      await page.setViewportSize({ width, height });
      // A taller window loads the phone styles on its first turn to landscape.
      await page.waitForFunction(() => document.querySelector('.wb-band').getBoundingClientRect().right <=
        document.querySelector('.wb-next').getBoundingClientRect().left);
      const block = page.locator('.chain-band-tile .block-assembly').first();
      await block.waitFor();
      await eventually(async () => assert.ok(await block.evaluate(element => element.getBoundingClientRect().bottom <= innerHeight),
        `The block fits at ${width} × ${height}`));
      await eventually(async () => assert.ok(await page.locator('.wb-next .btn-primary').evaluate(button => button.getBoundingClientRect().bottom <= innerHeight),
        `The main action fits at ${width} × ${height}`));
      await eventually(async () => assert.ok(await page.locator('.is-static .leaderboard-ticker-viewport').evaluate(view => {
        const bounds = view.getBoundingClientRect();
        const rows = [...view.querySelectorAll('.leaderboard-ticker-row')].filter(row => {
          const box = row.getBoundingClientRect();
          return box.top < bounds.bottom && box.bottom > bounds.top;
        });
        return rows.length && rows.every(row => {
          const box = row.getBoundingClientRect();
          return box.left >= bounds.left && box.right <= bounds.right + 0.5 &&
            row.querySelector('.leaderboard-ticker-points').clientWidth > 0;
        });
      }), `Static ticker shows whole entries at ${width}px`));
    }

    await page.setViewportSize({ width: 568, height: 320 });
    const checks = page.locator('.chain-band-health-sum');
    await checks.click();
    const scroller = page.locator('.chain-band.is-checking .chain-band-scroll');
    const height = await scroller.evaluate(element => element.clientHeight);
    await scroller.locator('.chain-band-strip').waitFor();
    await atOnce(async () => assert.equal(await scroller.evaluate(element => element.clientHeight), height,
      'The first row of checks has room before it loads'));
    const link = scroller.locator('.chain-band-link').first();
    await eventually(async () => assert.ok(await link.evaluate(element => element.getBoundingClientRect().width >= 32),
      'Open checks reserve room for the hash comparison button'));
    await checks.click();

    for (const width of [350, 430]) {
      await page.setViewportSize({ width, height: 800 });
      await eventually(async () => {
        const tops = await page.locator('.next-block-head :is(.pan-target-trigger, .btn-tinted)')
          .evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().top));
        assert.ok(tops.length === 2 && Math.abs(tops[0] - tops[1]) < 4, `Target and Miner share a line at ${width}px`);
      });
    }
  } finally { await page.close(); }

  // The demo only runs against a local preview, with the pool and analytics blocked.
  if (['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname)) await verifyBlockDetails(browser, base);
}
