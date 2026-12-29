import assert from 'node:assert/strict';
import { join } from 'node:path';
import { CHAIN_EXPERIMENTS, MISSIONS } from '../src/lib/missions.js';
import { lessonHash } from '../src/lib/learningLinks.js';
import { START_KEY } from '../src/lib/startChoice.js';
import { atOnce, eventually, expect, openContext, optOut, pageIn } from './workbench.helpers.mjs';

// web/DESIGN.md, "Screen sizes": the main action and what it changes fit on one screen.
// The heights are those of real browser windows, not of the devices around them.
const SIZES = [[1512, 860], [1366, 657], [390, 664]];
const LEARNING = [...MISSIONS.filter(mission => mission.view === 'basics').map(mission => lessonHash('basics', mission.id)),
  '#/page-challenge', '#/hash-lab', ...CHAIN_EXPERIMENTS.map(id => lessonHash('chain-lab', id))];

export async function verifyViewports(browser, base, output, { pool = undefined } = {}) {
  const open = async (width, height, locale) => {
    const context = await openContext(browser, 'first', { viewport: { width, height }, reducedMotion: 'reduce', locale, pool });
    // Free play: the race, not the pinned block details of the step-by-step exercises.
    await context.addInitScript(key => {
      localStorage.setItem(key, 'play');
      localStorage.setItem('proofofwork-panorama-intro', 'hide');
    }, START_KEY);
    return /** @type {const} */ ([context, await pageIn(context)]);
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
      if (process.env.EXPECT_POSTHOG === '1') {
        await eventually(async () => {
          const box = await notice.boundingBox();
          assert.ok(box.height <= (width < 601 ? 170 : 56), `${at}: the usage notice takes ${box.height} px`);
        });
        await optOut(page);
      }
      await next.locator('.btn-primary').evaluate((/** @type {HTMLElement} */ button) => button.click());
      await page.locator('.chain-band-item.is-found').first().waitFor();
      await eventually(async () => {
        const race = await page.evaluate(() => {
          const bottom = selector => [...document.querySelectorAll(selector)].map(element => element.getBoundingClientRect().bottom);
          return { scroll: scrollY, blocks: bottom('.chain-band-tile'), action: bottom('.wb-next .btn-primary'), lanes: bottom('.next-block-lane') };
        });
        assert.equal(race.scroll, 0, `${at}: starting the search does not scroll`);
        assert.equal(race.lanes.length, 3);
        const inView = [...race.blocks, ...race.action, ...(width < 1024 ? [] : race.lanes)];
        assert.ok(inView.every(bottom => bottom <= height), `${at}: chain, action and race fit: ${JSON.stringify(race)}`);
      });
      // The number grows and the target gets other digits at every check. A header that needs a
      // second line for some of them would push the action down in the middle of a run.
      await atOnce(async () => assert.deepEqual(await page.evaluate(() => {
        const [title, zeros] = ['.next-block-title', '.pan-target-trigger b'].map(selector => document.querySelector(selector));
        const [number, start] = [title.lastChild, zeros.firstChild].map(node => /** @type {Text} */ (node));
        const now = [number.data, start.data];
        // The first target is whole zeros, so the page shows no digits behind them yet.
        const digits = zeros.parentNode.appendChild(document.createTextNode(''));
        const top = () => Math.round(document.querySelector('.wb-next .btn-primary').getBoundingClientRect().top);
        const before = top(), moved = [];
        for (const [index, target] of /** @type {const} */ ([[1, '0000'], [25, '00000fff'], [250, '0000108f'], [250, '00000a3c']])) {
          number.data = now[0].replace(/\d+$/, String(index));
          [start.data, digits.data] = [/^0*/.exec(target)[0], target.replace(/^0*/, '')];
          if (top() !== before) moved.push(`#${index} ${target}`);
        }
        [number.data, start.data] = now;
        digits.remove();
        return moved;
      }), [], `${at}: the header keeps its height`));
      if (output) await page.screenshot({ path: join(output, `viewport-panorama-${width}-${locale}.png`) });

      for (const hash of LEARNING) {
        await page.goto(`${base}/${hash}`);
        await page.waitForFunction(value => location.hash === value, hash);
        // A visited experiment can still be mounted with its effects disconnected.
        // Require exactly one visible stage and measure only its own result.
        const both = hash === lessonHash('chain-lab', 'confirmations');
        const fit = await eventually(async () => {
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
          if (!fit) return null;
          assert.ok(fit.span <= height, `${at} ${hash}: action and result fit: ${JSON.stringify(fit)}`);
          if (both) assert.ok(fit.whole <= height, `${at}: both chains and the start button fit: ${JSON.stringify(fit)}`);
          if (both && width >= 1024) assert.ok(fit.action <= height, `${at}: start without scrolling: ${JSON.stringify(fit)}`);
          return fit;
        });
        if (both && fit && output) await page.screenshot({ path: join(output, `viewport-double-spend-${width}-${locale}.png`) });
        if (fit && process.env.VIEWPORT_LOG) console.log(at, hash, JSON.stringify(fit));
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
      await eventually(async () => {
        const { top, bottom, right } = await locator.evaluate(element => element.getBoundingClientRect().toJSON());
        assert.ok(top >= 0 && bottom <= height && right <= width, `${at}: ${what} in view: ${JSON.stringify({ top, bottom, right })}`);
      });
    };
    try {
      await page.goto(`${base}/`);
      if (pool) await page.locator('.leaderboard-ticker-button').waitFor();
      await optOut(page);
      await inside('Mine block', page.locator('.wb-next .btn-primary'));
      // The age below the block may lie under the edge; the block itself may not.
      await inside('the block', page.locator('.chain-band-tile .block-assembly').first());
      const title = page.locator('.chain-band-header h2 span');
      await eventually(async () => assert.ok(await title.evaluate(element => element.scrollWidth <= element.clientWidth), `${at}: the chain keeps its full name`));
      await eventually(async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${at}: no sideways scrolling`));
      if (output) await page.screenshot({ path: join(output, `viewport-phone-landscape-${width}-${locale}.png`) });
      await eventually(async () => {
        const tops = await page.evaluate(() => ['.wb-band', '.wb-next', '.wb-mempool', '.wb-wallets']
          .map(selector => Math.round(document.querySelector(selector).getBoundingClientRect().top)));
        assert.ok(Math.abs(tops[0] - tops[1]) < 4 && Math.abs(tops[2] - tops[3]) < 4 && tops[2] > tops[1], `${at}: chain beside race, Mempool beside Wallets: ${tops}`);
      });
      // Open checks and a long name take a second line; the controls stay inside the chain's card.
      const controlsInside = async what => {
        await eventually(async () => {
          const spots = await page.evaluate(() => {
            const card = document.querySelector('.chain-band').getBoundingClientRect();
            const name = document.querySelector('.pan-name span');
            return { name: name.scrollWidth <= name.clientWidth + 1 && name.clientWidth > 40, card: Math.round(card.right),
              controls: [...document.querySelectorAll('.chain-band-header button')].map(button => Math.round(button.getBoundingClientRect().right)) };
          });
          assert.ok(spots.name && spots.controls.length >= 5 && spots.controls.every(right => right <= spots.card), `${at}, ${what}: ${JSON.stringify(spots)}`);
        });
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
      await expect(page.locator('.top-bar-menu-nav a:visible'), `${at}: the menu has the five views`).toHaveCount(5);
      await page.keyboard.press('Escape');
      await page.locator('.chain-band-tile').first().click();
      await inside('the first figures of the block details', page.locator('.pan-inspector .selected-block-facts'));
    } finally {
      await context.close();
    }
  }
  for (const [width, height] of [[734, 343], [838, 390], [932, 430], [390, 664], [1366, 657]]) {
    const context = await openContext(browser, 'first', { viewport: { width, height }, reducedMotion: 'reduce', locale: 'de-DE', pool });
    try {
      const page = await pageIn(context);
      await page.goto(`${base}/`);
      const start = page.locator('.pan-welcome .welcome-mine');
      await start.waitFor();
      // A configured build asks about usage sharing here; both answers belong in the first picture.
      await eventually(async () => {
        const ends = await page.locator('.pan-welcome :is(.welcome-mine, .welcome-course, .usage-consent button)').evaluateAll(buttons => buttons.map(button => {
          const card = button.closest('.pan-welcome').getBoundingClientRect(), { right, bottom } = button.getBoundingClientRect();
          return [Math.round(card.right - right), Math.round(card.bottom - bottom)];
        }));
        assert.ok(ends.flat().every(distance => distance > 0), `${width} × ${height}: start, course and usage answers inside the welcome: ${JSON.stringify(ends)}`);
      });
      if (output) await page.screenshot({ path: join(output, `viewport-welcome-${width}.png`) });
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
      await optOut(page);
      await eventually(async () => {
        const { head, lanes } = await page.evaluate(() => {
          const box = selector => [...document.querySelectorAll(selector)].map(element => element.getBoundingClientRect());
          return { head: box('.wb-next .next-block-head :is(.pan-target-trigger, .btn-tinted)').map(({ top, bottom }) => (top + bottom) / 2),
            lanes: box('.next-block-lane').map(({ bottom }) => bottom) };
        });
        assert.equal(head.length, 2);
        assert.ok(Math.abs(head[0] - head[1]) < 4, `${at}: target and + Miner share a line: ${head}`);
        if (width > 1024) assert.ok(lanes.length === 3 && lanes.every(bottom => bottom <= height), `${at}: every lane in view: ${lanes}`);
      });
      if (width > 1024) continue;
      // How many attempts a search counts depends on the device. The line has to hold for a quick one, too:
      // the numbers in full, then the target as a whole or not at all.
      await page.locator('.chain-details-toggle').click();
      await page.evaluate(() => { globalThis.quickSearch = new Promise((resolve, reject) => {
        const end = performance.now() + 20000;
        const look = () => {
          const line = document.querySelector('.next-block-foot:has(.next-block-count)');
          if (!line) return performance.now() < end ? requestAnimationFrame(look) : reject(new Error('No line with the attempts of the search'));
          resolve([['148', '0.2'], ['552,300', '1.5'], ['88,888,888', '888.8']].map(([attempts, time]) => {
            const copy = /** @type {HTMLElement} */ (line.cloneNode(true));
            line.after(copy);
            const [first, second] = copy.querySelectorAll('.next-block-count b');
            [first.textContent, second.textContent] = [attempts, `${time}\u00a0s`];
            const [row, numbers, goal] = ['.next-block-count', '.next-block-count > span', '.next-block-goal'].map(part => copy.querySelector(part).getBoundingClientRect());
            const found = { attempts, numbers: numbers.right <= row.right + 1 && numbers.bottom <= row.bottom + 1,
              goal: goal.top >= row.bottom - 1 ? 'gone' : goal.right <= row.right + 1 ? 'whole' : 'cut' };
            copy.remove();
            return found;
          }));
        };
        look();
      }); });
      await page.locator('.wb-next .btn-primary').click();
      await atOnce(async () => {
        const found = await page.evaluate(() => globalThis.quickSearch);
        assert.ok(found.every(({ numbers, goal }) => numbers && goal !== 'cut'), `${at}: attempts, time and target of a search: ${JSON.stringify(found)}`);
        if (width >= 390) assert.equal(found[0].goal, 'whole', `${at}: a short search shows its target`);
      });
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
    for (const [width, height, tile] of [[1366, 657, 135], [1512, 860, 220], [2560, 1310, 330]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(short => Boolean(document.querySelector('.chain-band.is-compact')) === short, height < 800);
      await eventually(async () => assert.equal(Math.round((await block.boundingBox()).width), tile, `The block at ${width} × ${height}`));
      await eventually(async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `No sideways scrolling at ${width}`));
    }
  } finally {
    await context.close();
  }
  return ['Viewports: chain, main action and race share one screen at 1512 × 860 and 1366 × 657, chain and action at 390 × 664 and on a phone on its side, the whole race at 1194 × 834, in both languages; the line of a search holds millions of attempts on a phone; every learning view keeps its action beside the result; blocks follow the window height'];
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { chromium } = await import('playwright');
  const { mockLeaderboard } = await import('./leaderboard-growth.acceptance.mjs');
  const { mock } = await mockLeaderboard({ route: async () => {} });
  const browser = await chromium.launch({ channel: 'chrome' });
  try { console.log(await verifyViewports(browser, process.env.BASE_URL, process.env.SCREENSHOTS, { pool: mock })); } finally { await browser.close(); }
}
