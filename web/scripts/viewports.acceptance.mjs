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

export async function verifyViewports(browser, base, output, { pool } = {}) {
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
        await page.locator('.stage-view .stage').waitFor();
        const fit = await page.evaluate(() => {
          scrollTo(0, 0);
          const view = document.querySelector('.stage-view');
          const visible = element => element.getClientRects().length > 0;
          const action = [...view.querySelectorAll('.btn-emphasized')].find(visible);
          if (!action) return null;
          const effect = view.querySelector('.stage-say') ?? view.querySelector('.stage-trace, .stage-body');
          const [a, b, picture] = [action, effect, view.querySelector('.stage-body')].map(element => element.getBoundingClientRect());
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
  return ['Viewports: chain, main action and race share one screen at 1512 × 860 and 1366 × 657, chain and action at 390 × 664, in both languages; every learning view keeps its action beside the result; blocks follow the window height'];
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { chromium } = await import('playwright');
  const { mockLeaderboard } = await import('./leaderboard-growth.acceptance.mjs');
  const { mock } = await mockLeaderboard({ route: async () => {} });
  const browser = await chromium.launch({ channel: 'chrome' });
  try { console.log(await verifyViewports(browser, process.env.BASE_URL, process.env.SCREENSHOTS, { pool: mock })); } finally { await browser.close(); }
}
