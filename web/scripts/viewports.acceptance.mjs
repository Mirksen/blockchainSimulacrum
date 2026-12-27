import assert from 'node:assert/strict';
import { join } from 'node:path';
import { CHAIN_EXPERIMENTS, MISSIONS } from '../src/lib/missions.js';
import { lessonHash } from '../src/lib/learningLinks.js';
import { START_KEY } from '../src/lib/startChoice.js';
import { isolateNetwork } from './workbench.helpers.mjs';

// web/DESIGN.md, "Screen sizes": the main action and what it changes fit on one screen.
// The heights are those of real browser windows, not of the devices around them.
const SIZES = [[1512, 860], [1366, 657], [390, 664]];
const LEARNING = [...MISSIONS.filter(mission => mission.view === 'basics').map(mission => lessonHash('basics', mission.id)),
  '#/page-challenge', '#/hash-lab', ...CHAIN_EXPERIMENTS.map(id => lessonHash('chain-lab', id))];

export async function verifyViewports(browser, base, output, { pool = undefined } = {}) {
  const open = async (width, height, locale) => {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale });
    await isolateNetwork(context, { pool });
    // Free play: the race, not the pinned block details of the step-by-step exercises.
    await context.addInitScript(key => {
      localStorage.setItem(key, 'play');
      localStorage.setItem('proofofwork-panorama-intro', 'hide');
    }, START_KEY);
    return [context, await context.newPage()];
  };
  for (const [width, height] of SIZES) for (const locale of ['en-US', 'de-DE']) {
    const at = `${width} × ${height} ${locale}`;
    const [context, page] = await open(width, height, locale);
    try {
      await page.goto(`${base}/`);
      const next = page.locator('.wb-next');
      await next.locator('.btn-primary').waitFor();
      // The ticker takes its row on the live site too.
      if (pool) await page.locator('.leaderboard-ticker-button').waitFor();
      const notice = page.locator('.app-shell > .usage-consent');
      if (await notice.count()) {
        const box = await notice.boundingBox();
        assert.ok(box.height <= (width < 601 ? 170 : 56), `${at}: the usage notice takes ${box.height} px`);
        await notice.locator('.btn-primary').click();
      }
      await next.locator('.btn-primary').evaluate(button => button.click());
      await page.locator('.chain-band-item.is-found').first().waitFor();
      const race = await page.evaluate(() => {
        const bottom = selector => [...document.querySelectorAll(selector)].map(element => element.getBoundingClientRect().bottom);
        return { scroll: scrollY, blocks: bottom('.chain-band-tile'), action: bottom('.wb-next .btn-primary'), lanes: bottom('.next-block-lane') };
      });
      assert.equal(race.scroll, 0, `${at}: starting the search does not scroll`);
      assert.equal(race.lanes.length, 3);
      const inView = [...race.blocks, ...race.action, ...(width < 1024 ? [] : race.lanes)];
      assert.ok(inView.every(bottom => bottom <= height), `${at}: chain, action and race fit: ${JSON.stringify(race)}`);
      if (output) await page.screenshot({ path: join(output, `viewport-panorama-${width}-${locale}.png`) });

      for (const hash of LEARNING) {
        await page.goto(`${base}/${hash}`);
        await page.waitForFunction(value => location.hash === value, hash);
        // A visited experiment can still be mounted with its effects disconnected.
        // Require exactly one visible stage and measure only its own result.
        const fit = await page.locator('.stage-view .stage:visible').evaluate(stage => {
          scrollTo(0, 0);
          const view = stage.closest('.stage-view');
          const visible = element => element.getClientRects().length > 0;
          const action = [...view.querySelectorAll('.btn-emphasized')].find(visible);
          if (!action) return null;
          const effect = stage.querySelector('.stage-say') ?? stage.querySelector('.stage-trace, .stage-body');
          const [a, b, picture] = [action, effect, stage.querySelector('.stage-body')].map(element => element.getBoundingClientRect());
          return { action: a.bottom, span: Math.max(a.bottom, b.bottom) - Math.min(a.top, b.top), whole: Math.max(a.bottom, picture.bottom) - picture.top };
        });
        if (!fit) continue;
        assert.ok(fit.span <= height, `${at} ${hash}: action and result fit: ${JSON.stringify(fit)}`);
        if (hash === lessonHash('chain-lab', 'confirmations')) {
          assert.ok(fit.whole <= height, `${at}: both chains and the start button fit: ${JSON.stringify(fit)}`);
          if (width >= 1024) assert.ok(fit.action <= height, `${at}: start without scrolling: ${JSON.stringify(fit)}`);
          if (output) await page.screenshot({ path: join(output, `viewport-double-spend-${width}-${locale}.png`) });
        }
        if (process.env.VIEWPORT_LOG) console.log(at, hash, JSON.stringify(fit));
      }
    } finally {
      await context.close();
    }
  }

  // A phone on its side: chain and action side by side, and the dialogs start with their content.
  for (const [width, height] of [[734, 343], [667, 375], [838, 390]]) for (const locale of ['en-US', 'de-DE']) {
    const at = `${width} × ${height} ${locale}`;
    const [context, page] = await open(width, height, locale);
    const inside = async (what, locator) => {
      await locator.waitFor();
      const { top, bottom, right } = await locator.evaluate(element => element.getBoundingClientRect().toJSON());
      assert.ok(top >= 0 && bottom <= height && right <= width, `${at}: ${what} in view: ${JSON.stringify({ top, bottom, right })}`);
    };
    try {
      await page.goto(`${base}/`);
      if (pool) await page.locator('.leaderboard-ticker-button').waitFor();
      const notice = page.locator('.app-shell > .usage-consent');
      if (await notice.count()) await notice.locator('.btn-primary').click();
      await inside('Mine block', page.locator('.wb-next .btn-primary'));
      // The age below the block may lie under the edge; the block itself may not.
      await inside('the block', page.locator('.chain-band-tile .block-assembly').first());
      const title = page.locator('.chain-band-header h2 span');
      assert.ok(await title.evaluate(element => element.scrollWidth <= element.clientWidth), `${at}: the chain keeps its full name`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${at}: no sideways scrolling`);
      if (output) await page.screenshot({ path: join(output, `viewport-phone-landscape-${width}-${locale}.png`) });
      const tops = await page.evaluate(() => ['.wb-band', '.wb-next', '.wb-mempool', '.wb-wallets']
        .map(selector => Math.round(document.querySelector(selector).getBoundingClientRect().top)));
      assert.ok(Math.abs(tops[0] - tops[1]) < 4 && Math.abs(tops[2] - tops[3]) < 4 && tops[2] > tops[1], `${at}: chain beside race, Mempool beside Wallets: ${tops}`);
      // Open checks and a long name take a second line; the controls stay inside the chain's card.
      const controlsInside = async what => {
        const spots = await page.evaluate(() => {
          const card = document.querySelector('.chain-band').getBoundingClientRect();
          const name = document.querySelector('.pan-name span');
          return { name: name.scrollWidth <= name.clientWidth + 1 && name.clientWidth > 40, card: Math.round(card.right),
            controls: [...document.querySelectorAll('.chain-band-header button')].map(button => Math.round(button.getBoundingClientRect().right)) };
        });
        assert.ok(spots.name && spots.controls.length >= 5 && spots.controls.every(right => right <= spots.card), `${at}, ${what}: ${JSON.stringify(spots)}`);
      };
      await controlsInside('at rest');
      await page.locator('.chain-band-health-sum').click();
      await page.locator('.chain-band.is-checking .chain-band-strip').waitFor();
      await controlsInside('checks open');
      await page.locator('.chain-band-health-sum').click();
      const plain = await title.textContent();
      await title.evaluate(element => { element.textContent = 'Kette von Maximilian-Mining-20'; });
      await controlsInside('long name');
      await title.evaluate((element, text) => { element.textContent = text; }, plain);
      await page.locator('.top-bar-more').click();
      assert.equal(await page.locator('.top-bar-menu-nav a:visible').count(), 5, `${at}: the menu has the five views`);
      await page.keyboard.press('Escape');
      await page.locator('.chain-band-tile').first().click();
      await inside('the first figures of the block details', page.locator('.pan-inspector .selected-block-facts'));
    } finally {
      await context.close();
    }
  }
  for (const [width, height] of [[734, 343], [838, 390], [932, 430]]) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'de-DE' });
    try {
      await isolateNetwork(context, { pool });
      const page = await context.newPage();
      await page.goto(`${base}/`);
      const start = page.locator('.pan-welcome .welcome-mine');
      await start.waitFor();
      // A configured build asks about usage sharing here; both answers belong in the first picture.
      const ends = await page.locator('.pan-welcome :is(.welcome-mine, .usage-consent button)').evaluateAll(buttons => buttons.map(button => {
        const card = button.closest('.pan-welcome').getBoundingClientRect(), { right, bottom } = button.getBoundingClientRect();
        return [Math.round(card.right - right), Math.round(card.bottom - bottom)];
      }));
      assert.ok(ends.flat().every(distance => distance > 0), `${width} × ${height}: start and usage answers inside the welcome: ${JSON.stringify(ends)}`);
      if (output) await page.screenshot({ path: join(output, `viewport-welcome-landscape-${width}.png`) });
    } finally {
      await context.close();
    }
  }

  // Upright phones keep the card header on one line; an iPad on its side shows the whole race.
  for (const [width, height] of [[360, 732], [390, 664], [1194, 834]]) for (const locale of ['en-US', 'de-DE']) {
    const at = `${width} × ${height} ${locale}`;
    const [context, page] = await open(width, height, locale);
    try {
      await page.goto(`${base}/`);
      await page.locator('.wb-next .btn-primary').waitFor();
      if (pool) await page.locator('.leaderboard-ticker-button').waitFor();
      const notice = page.locator('.app-shell > .usage-consent');
      if (await notice.count()) await notice.locator('.btn-primary').click();
      const { head, lanes } = await page.evaluate(() => {
        const box = selector => [...document.querySelectorAll(selector)].map(element => element.getBoundingClientRect());
        return { head: box('.wb-next .next-block-head :is(.pan-target-trigger, .btn-tinted)').map(({ top, bottom }) => (top + bottom) / 2),
          lanes: box('.next-block-lane').map(({ bottom }) => bottom) };
      });
      assert.equal(head.length, 2);
      assert.ok(Math.abs(head[0] - head[1]) < 4, `${at}: target and + Miner share a line: ${head}`);
      if (width > 1024) assert.ok(lanes.length === 3 && lanes.every(bottom => bottom <= height), `${at}: every lane in view: ${lanes}`);
    } finally {
      await context.close();
    }
  }

  // The same block uses the height: small in a short window, larger on a tall screen.
  const [context, page] = await open(1366, 657, 'en-US');
  try {
    await page.goto(`${base}/`);
    const block = page.locator('.chain-band-tile').first();
    await block.waitFor();
    const widths = [];
    for (const [width, height] of [[1366, 657], [1512, 860], [2560, 1310]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(short => Boolean(document.querySelector('.chain-band.is-compact')) === short, height < 800);
      widths.push((await block.boundingBox()).width);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `No sideways scrolling at ${width}`);
    }
    assert.deepEqual(widths.map(Math.round), [135, 220, 330]);
  } finally {
    await context.close();
  }
  return ['Viewports: chain, main action and race share one screen at 1512 × 860 and 1366 × 657, chain and action at 390 × 664 and on a phone on its side, the whole race at 1194 × 834, in both languages; every learning view keeps its action beside the result; blocks follow the window height'];
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { chromium } = await import('playwright');
  const { mockLeaderboard } = await import('./leaderboard-growth.acceptance.mjs');
  const { mock } = await mockLeaderboard({ route: async () => {} });
  const browser = await chromium.launch({ channel: 'chrome' });
  try { console.log(await verifyViewports(browser, process.env.BASE_URL, process.env.SCREENSHOTS, { pool: mock })); } finally { await browser.close(); }
}
