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

// Every payment row in Step by step: the way, then the purpose on lines of its own, then where the payment goes.
const WIDTHS = [320, 350, 375, 390, 430, 740, 768, 1260, 1366, 1512];
const readRows = page => page.locator('.mempool-card-list').evaluate(list => [...list.querySelectorAll('.mempool-card-tx')].map(row => {
  const box = selector => {
    const part = row.querySelector(selector);
    return part && { ...part.getBoundingClientRect().toJSON(), cut: part.scrollWidth - part.clientWidth };
  };
  const { top, bottom, height } = row.getBoundingClientRect();
  const [way, purpose, amount, state] = ['b', '.tx-reference', '.mempool-card-amt', '.mempool-card-state'].map(box);
  return {
    place: [top - list.getBoundingClientRect().top + list.scrollTop, height].map(Math.round), state: row.querySelector('.mempool-card-state')?.textContent,
    fits: row.scrollWidth <= row.clientWidth && row.querySelector('.mempool-card-what').scrollWidth <= row.querySelector('.mempool-card-what').clientWidth &&
      way.right <= amount.left && amount.top < way.bottom && way.top >= top && [way, purpose, amount, state].every(part => !part || part.bottom <= bottom) &&
      (!purpose || (purpose.top >= way.bottom && purpose.cut <= 0 && purpose.right <= amount.left)) && (!state || state.top >= (purpose ?? way).bottom)
  };
}));

async function verifyPaymentRows(browser, base) {
  const page = await openPage(browser, 'returning', { ...phone, viewport: { width: 390, height: 784 } });
  /** @type {(value?: unknown) => void} */
  let release = () => {};
  try {
    await page.goto(base);
    const open = page.locator('.mempool-card-action .btn-tinted');
    const start = page.locator('.next-block-action .btn-primary');
    const form = page.locator('.mempool-card-form');
    await open.click();
    await form.locator('[name=amount]').fill('1,5');
    const jump = form.getByRole('button', { name: 'Zum Mining', exact: true });
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({ width, height: 784 });
      await eventually(async () => assert.ok((await jump.boundingBox()).height >= 44, `Zum Mining is a full target at ${width}px`));
    }
    await page.setViewportSize({ width: 390, height: 784 });
    for (const go of [() => jump.press('Enter'), () => jump.tap()]) {
      await go();
      await expect(start).toBeFocused();
      await expect(start).toBeInViewport({ ratio: 1 });
      await expect(form.locator('[name=amount]')).toHaveValue('1,5');
      await atOnce(async () => assert.equal(await page.locator('.next-block.is-mining, .mempool-card.is-mining').count(), 0, 'The jump starts nothing'), { page, after: 300 });
    }
    await open.click();
    await start.click();
    const rows = page.locator('.mempool-card-tx[data-txid]');
    await expect(rows).toHaveCount(5);

    await open.click();
    const word = 'Workshop2026EineLangeReferenzOhneLeerzeichen0123456789';
    const from = await page.locator('.next-block-lane.is-winner').getAttribute('data-miner');
    await form.locator('[name=from]').selectOption(from);
    await form.locator('[name=to]').selectOption('Alice');
    await form.locator('[name=amount]').fill('0,00000001');
    await form.locator('[name=reference]').fill(word);
    await form.locator('[type=submit]').click();
    await expect(rows).toHaveCount(6);
    await expect(rows.getByRole('button', { name: `an Alice, 0,00000001, Verwendungszweck: ${word}` })).toHaveCount(1);
    const measure = async (/** @type {RegExp} */ states, /** @type {Record<number, unknown>} */ before = {}) => {
      /** @type {Record<number, unknown>} */
      const places = {};
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        places[width] = await eventually(async () => {
          const found = await readRows(page);
          assert.ok(found.length === 7 && found.every(row => row.fits), `Every part of a payment is in its row at ${width}px: ${JSON.stringify(found)}`);
          assert.match(found.map(row => row.state ?? '').join('|'), states);
          const place = found.map(row => row.place);
          if (before[width]) assert.deepEqual(place, before[width], `A search moves no payment at ${width}px`);
          return place;
        });
      }
      return places;
    };
    const waiting = /^(für Block #2\|){5}wartet · Block voll\|$/;
    const places = await measure(waiting);
    const gate = new Promise(resolve => { release = resolve; });
    await page.route('**/*powSearch.worker*', async route => { await gate; await route.continue(); });
    await start.click();
    await measure(/^(im Mining für #2\|){5}wartet · Block voll\|$/, places);
    await eventually(async () => assert.equal(await page.locator('.mempool-card-list').locator('[role=status], [aria-live]').count(), 0, 'No row announces itself'));
    await expect(rows.first().getByRole('button')).toHaveAccessibleDescription('im Mining für #2');
    await start.click();
    await measure(waiting, places);
    release();
    await start.click();
    await expect(rows, 'Only a found block takes its payments out of the queue').toHaveCount(1);
  } finally {
    release();
    await page.close();
  }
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
  if (['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname)) {
    await verifyBlockDetails(browser, base);
    await verifyPaymentRows(browser, base);
  }
}
