import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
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
    // WebKit forgets the scrolling of a press that falls into the first moments of a new window size: 8 of 150
    // stayed where they were, and none of 450 after twenty frames. Nobody turns and presses that fast.
    await jump.focus();
    await page.evaluate(() => new Promise(done => {
      let frames = 0;
      const tick = () => (++frames > 20 ? done(undefined) : requestAnimationFrame(tick));
      tick();
    }));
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

// Doubles every font size, as a visitor with enlarged text sees the page. Many sizes are in px.
const enlarge = page => page.evaluate(() => {
  const texts = /** @type {HTMLElement[]} */ ([...document.querySelectorAll('body *')]).filter(element => element.offsetWidth &&
    (element.matches('input, textarea, select') || [...element.childNodes].some(node => node.nodeType === 3 && node.textContent.trim())));
  const sizes = texts.map(element => parseFloat(getComputedStyle(element).fontSize));
  texts.forEach((element, index) => element.style.setProperty('font-size', `${sizes[index] * 2}px`, 'important'));
});

async function verifyEnlargedText(browser, base) {
  const row = (name, digit, bestZeros, proofs) => ({ name, round: { height: 900001, hash: 'a'.repeat(64) }, header: '00'.repeat(80), coinbase: '00', branch: [],
    bestHash: '0'.repeat(bestZeros) + digit.repeat(64 - bestZeros), bestZeros, difficulty: 16 ** bestZeros, proofs, foundAt: 0 });
  const rows = [row('fixture-miner-123456', '1', 9, 9876), row('Ada-42', '2', 6, 3)];
  const page = await openPage(browser, 'returning', { ...phone, viewport: { width: 320, height: 700 }, pool: route => new URL(route.request().url()).pathname === '/api/leaderboard'
    ? route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: { recent: { from: 899858, to: 900001, rows }, allTime: rows } }) : route.abort('connectionrefused') });
  try {
    await page.addInitScript({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') });
    await page.addInitScript(() => localStorage.setItem('proofofwork-pool-name', 'Ada-42'));
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    // A new document each time: the enlarged sizes stay on their elements.
    const open = async (path, width) => {
      await page.goto('about:blank');
      await page.setViewportSize({ width, height: 700 });
      await page.goto(`${base}/#/${path}`);
      await page.locator('main h2').first().waitFor();
    };
    for (const width of [320, 390]) {
      for (const path of ['start', 'basics/why-guess', 'hash-lab', 'chain-lab/repair']) {
        await open(path, width);
        await enlarge(page);
        await eventually(async () => {
          const header = await page.locator('.top-bar').evaluate(bar => ({ bottom: bar.getBoundingClientRect().bottom, next: bar.nextElementSibling.getBoundingClientRect().top,
            controls: [...bar.querySelectorAll('a, button')].map(control => control.getBoundingClientRect()).map(({ left, right, top, bottom }) => ({ left, right, top, bottom })) }));
          assert.equal(header.controls.length, 4, 'Brand, language, help and menu');
          assert.ok(header.controls.every(({ left, right, top, bottom }) => left >= 0 && right <= width && top >= 0 && bottom <= header.bottom), `${path} at ${width}px: ${JSON.stringify(header)}`);
          assert.ok(header.next >= header.bottom - 0.5, 'The page starts below the header');
          assert.ok(await sideways() <= 0, `${path} stays within ${width}px`);
          if (path === 'hash-lab') {
            const digits = page.locator('.hash-lab-fingerprint span');
            assert.equal(await digits.count(), 64);
            assert.ok(await digits.evaluateAll(items => items.every(item => {
              const glyph = document.createRange();
              glyph.selectNodeContents(item);
              return glyph.getBoundingClientRect().width <= item.getBoundingClientRect().width + 1;
            })), 'Each enlarged hash digit has room of its own');
          }
        });
      }
    }

    for (const width of [320, 1366]) {
      await open('pool', width);
      const tables = page.locator('.pool-panel-standings');
      await expect(tables).toHaveCount(2);
      if (width === 320) await eventually(async () => assert.deepEqual(await page.evaluate(async () => (await globalThis.axe.run(document, { runOnly: { type: 'rule', values: ['landmark-unique'] } })).violations.map(({ nodes }) => nodes.length)), [], 'Each region has a name of its own'));
      await page.locator('.pool-panel-verify-btn').first().click();
      await page.locator('.pool-panel-verify').waitFor();
      await enlarge(page);
      await eventually(async () => {
        assert.ok(await sideways() <= 0, `The enlarged leaderboard stays within ${width}px`);
        assert.deepEqual(await page.locator('.pool-panel-entry').evaluateAll(entries => entries.flatMap(entry => {
          const cells = [...entry.children].map(cell => {
            const text = document.createRange();
            text.selectNodeContents(cell);
            return [...text.getClientRects()].filter(({ width }) => width > 1);
          });
          return cells.flatMap((one, index) => cells.slice(index + 1).flatMap((other, next) => (one.some(a => other.some(b =>
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4)) ? [`${index} and ${index + 1 + next}`] : [])));
        })), [], `No value stands on another at ${width}px`);
      });
      await eventually(async () => {
        const [inner, outer] = await tables.first().evaluate(table => [table.scrollWidth, table.clientWidth]);
        if (width === 320) assert.ok(inner <= outer, 'Stacked values need no sideways scrolling');
        else assert.ok(inner > outer, 'The wide table scrolls in its own region');
      });
      if (width !== 320) {
        await tables.first().focus();
        // Safari scrolls only while the key is down: a press without any length may not move it.
        await page.keyboard.down('ArrowRight');
        await eventually(async () => assert.ok(await tables.first().evaluate(table => table.scrollLeft > 0), 'Arrow keys move the focused table'));
        await page.keyboard.up('ArrowRight');
      }
    }
  } finally { await page.close(); }
}

// Safari's engine tabs to buttons only with Alt.
const tab = (page, browser) => page.keyboard.press(browser.browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab');

async function verifyChainSwitch(browser, base) {
  const page = await openPage(browser, 'returning', { ...phone, viewport: { width: 320, height: 568 } });
  try {
    // The list loads on demand: hold its code back until the script lets it go.
    let hold = Promise.resolve();
    await page.route('**/ChainTimeline-*.js', async route => { await hold; await route.fallback(); });
    await page.goto(base);
    // The German name of the reward fits the small tile, and the whole term stays in its accessible name.
    const block = page.locator('.chain-band-cand');
    const reward = block.locator('.chain-band-tile-by span');
    for (const width of [320, 350, 390, 430, 600, 768, 1023, 1024, 1366, 1512]) {
      await page.setViewportSize({ width, height: 700 });
      await expect(reward).toHaveText('Belohnung');
      await eventually(async () => assert.ok(await reward.evaluate(text => text.scrollWidth <= text.clientWidth), `The reward fits at ${width}px`));
    }
    await expect(block).toHaveAttribute('aria-label', /enthält nur die Blockbelohnung/);
    await page.setViewportSize({ width: 320, height: 568 });
    // No empty stop between Genesis and the start.
    await page.locator('.chain-band-tile-face').first().focus();
    await tab(page, browser);
    await expect(block.locator('.candidate-start')).toBeFocused();

    let release = () => {};
    hold = new Promise(resolve => { release = () => resolve(undefined); });
    const change = page.locator('.chain-view-switch');
    const list = page.getByRole('button', { name: 'Blöcke als Reihe anzeigen', exact: true });
    const row = page.getByRole('button', { name: 'Blöcke als Liste anzeigen', exact: true });
    await change.focus();
    await page.keyboard.press('Enter');
    // Whoever goes on while the list loads keeps the place.
    const network = page.locator('.wb-network');
    await network.focus();
    release();
    await list.waitFor();
    await atOnce(async () => assert.ok(!await list.evaluate(button => button === document.activeElement), 'A late list does not take the focus'), { page, after: 200 });

    const top = () => page.evaluate(() => scrollY);
    for (const use of [button => button.press('Enter'), button => button.click()]) {
      for (const next of [row, list]) {
        const before = await top();
        await use(change);
        await expect(next).toBeFocused();
        await atOnce(async () => assert.equal(await top(), before, 'The page stays where it is'), { page, after: 200 });
      }
    }
    // Only its own use moves the focus: a turned tablet leaves it in the open settings.
    await page.keyboard.press('Control+Home');
    await page.locator('#top-settings, [aria-label="Einstellungen"]').first().click();
    const field = page.getByRole('textbox', { name: 'Coin-Name' });
    await field.focus();
    for (const width of [1100, 700]) {
      await page.setViewportSize({ width, height: 900 });
      await change.waitFor({ state: width < 1024 ? 'visible' : 'detached' });
      await atOnce(() => expect(field).toBeFocused(), { page, after: 200 });
    }
  } finally { await page.close(); }
}

async function verifyDifficultyPreview(browser, base) {
  for (const [locale, active, text] of [['de-DE', 'Auto folgt', 'Vorschau 10 · Im Mittel etwa 1.099.511.627.776 Versuche.'],
    ['en-US', 'Auto follows', 'Preview 10 · About 1,099,511,627,776 attempts on average.']]) {
    const page = await openPage(browser, 'returning', { ...phone, locale, viewport: { width: 320, height: 800 } });
    try {
      await page.addInitScript(() => localStorage.setItem('proofofwork-step-by-step', '0'));
      await page.goto(base);
      await page.locator('[aria-label="Einstellungen"], [aria-label="Settings"]').first().click();
      const estimate = page.locator('.settings-dialog-value');
      const keys = page.locator('.block-time-presets.is-challenge button');
      const ten = keys.last();
      for (const width of [320, 390, 768, 1366]) {
        await page.setViewportSize({ width, height: 800 });
        const place = () => ten.evaluate((/** @type {HTMLElement} */ key) => key.offsetTop);
        await expect(estimate).toContainText(active);
        const before = await place();
        await ten.focus();
        await expect(estimate).toHaveText(text);
        await atOnce(async () => assert.equal(await place(), before, `The keys stay still at ${width}px`));
        await eventually(async () => assert.ok(await estimate.evaluate(line => line.scrollWidth <= line.clientWidth), `The preview fits at ${width}px`));
        await expect(ten).toHaveAttribute('aria-pressed', 'false');
        await keys.first().focus();
      }
    } finally { await page.close(); }
  }
}

async function verifyLinkExplanation(browser, base) {
  const page = await openPage(browser, 'returning', { locale: 'de-DE', reducedMotion: 'reduce', viewport: { width: 1366, height: 900 } });
  try {
    await page.goto(base);
    await page.getByRole('button', { name: 'Demo starten', exact: true }).first().click();
    const links = page.locator('.chain-band-link');
    await expect(links).toHaveCount(2);
    const away = () => page.mouse.move(2, 2);
    for (const link of [links.first(), links.last()]) {
      const bubble = link.locator('.chain-band-ltip');
      const dot = await link.locator('.chain-band-link-dot').boundingBox();
      const from = { x: dot.x + dot.width / 2, y: dot.y + dot.height / 2 };
      const show = async () => {
        await away();
        await expect(bubble).toBeHidden();
        await page.mouse.move(from.x, from.y, { steps: 3 });
        await expect(bubble).toBeVisible();
        return bubble.boundingBox();
      };
      // Straight up and to all corners, slowly enough to touch every pixel on the way.
      for (const [across, down] of [[.5, .5], [.02, .9], [.98, .9], [.02, .1], [.98, .1], [.25, .5]]) {
        const box = await show();
        await page.mouse.move(box.x + box.width * across, box.y + box.height * down, { steps: 200 });
        await atOnce(() => expect(bubble, `The explanation stays on the way to ${across}/${down}`).toBeVisible(), { page, after: 100 });
      }
      await page.keyboard.press('Escape');
      await expect(bubble, 'Escape closes it without focus').toBeHidden();
      // The block beside it takes the pointer, also right under the bubble.
      await show();
      const block = await link.locator('xpath=following-sibling::*[1]').boundingBox();
      await page.mouse.move(block.x + 70, from.y, { steps: 40 });
      await expect(bubble).toBeHidden();
    }
    // The keyboard goes from the link over the block and its Copy button to the next link.
    await links.first().focus();
    await away();
    await expect(links.first().locator('.chain-band-ltip')).toBeVisible();
    const mined = page.locator('.chain-band-item[data-index="1"]');
    for (const next of [mined.locator('.chain-band-tile-face'), mined.locator('.chain-band-copy'), links.last()]) {
      await tab(page, browser);
      await expect(next).toBeFocused();
    }
  } finally { await page.close(); }
}

export async function verifyViewportDetails(browser, base) {
  await verifyEnlargedText(browser, base);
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
    await verifyLinkExplanation(browser, base);
  }
  await verifyChainSwitch(browser, base);
  await verifyDifficultyPreview(browser, base);
}
