import assert from 'node:assert/strict';
import { join } from 'node:path';
import { skipsOf } from '../src/lib/startChoice.js';
import { asReturningVisitor, atOnce, eventually, expect, gone, menu, openContext, openPage, openTab, optOut, pageIn, progressBefore } from './workbench.helpers.mjs';

const RAIL = 'proofofwork-rail-collapsed';
const SEEN = 'proofofwork-missions-intro-seen';
const PROGRESS = 'proofofwork-missions';
const START = 'proofofwork-start';
const HASH_SKIPS = ['see-a-fingerprint', 'change-one-letter'];
// "Just let me play": every mission before the first workbench mission.
const PLAY_SKIPS = skipsOf('play');
const TITLES = { new: 'Bitcoin is new to me', hash: 'I know what a hash is', play: 'Just let me play' };
// The live site is only read: "Bitcoin is new to me" is chosen against a local preview only.
const isLocal = baseURL => ['localhost', '127.0.0.1', '[::1]'].includes(new URL(baseURL).hostname);
const question = page => page.getByRole('region', { name: 'Where do you want to start?' });
const choice = (page, id) => question(page).getByRole('button', { name: new RegExp(`^${TITLES[id]}`) });
const access = page => page.getByRole('button', { name: page.viewportSize().width < 1024 ? 'Open missions' : 'Missions – expand', exact: true });
const hide = page => page.getByRole('button', { name: page.viewportSize().width < 1024 ? 'Hide missions' : 'Collapse mission rail', exact: true });
const stored = (page, key) => page.evaluate(name => localStorage.getItem(name), key);
const storedProgress = page => page.evaluate(name => JSON.parse(localStorage.getItem(name)), PROGRESS);
const navigate = async (page, name) => {
  if (page.viewportSize().width < 768) {
    const toggle = page.getByRole('button', { name: 'Menu', exact: true });
    if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  }
  await openTab(page, name);
};

async function expectCollapsed(page) {
  await page.locator('.app-shell.is-rail-collapsed').waitFor();
  await access(page).waitFor();
  await eventually(async () => assert.equal((await access(page).innerText()).trim(), 'Missions'));
  await expect(page.locator('.wb-rail .mission-rail-list, .wb-rail .mission-rail-icons, .wb-rail .mission-rail-xp-mini'), 'Hidden missions have no desktop task list, icons or XP').toHaveCount(0);
  await expect(page.locator('.wb-mbar .mission-rail-bar-prog'), 'Hidden mobile missions show no task progress').toHaveCount(0);
  await expect(page.locator('.coach-mark.is-active'), 'Collapsed missions must not coach free play').toHaveCount(0);
}

// The mission list of the open missions: the rail on desktop, the sheet on a phone (closed again by `done`).
async function missionList(page) {
  if (page.viewportSize().width >= 1024) return { tasks: page.getByRole('complementary', { name: 'Missions' }), done: async () => {} };
  await page.getByRole('button', { name: /steps\. Open missions$/ }).click();
  const tasks = page.getByRole('dialog', { name: 'Missions' });
  await tasks.waitFor();
  return { tasks, done: () => page.getByRole('button', { name: 'Close missions', exact: true }).click() };
}

// The course opened on scene 1 with the rail open and its first coach mark; `skipped` scenes are named as such.
async function expectCourseStart(page, skipped) {
  await page.waitForURL(/#\/basics$/);
  await page.getByRole('heading', { level: 2, name: 'The copy problem', exact: true }).waitFor();
  await page.locator('.app-shell.is-rail-expanded').waitFor();
  await page.locator('[data-coach-target="basics.copy-photo"].is-active').waitFor();
  await expect(question(page)).toHaveCount(0);
  await expect(page.getByTestId('leaderboard-ticker'), 'No ticker in the course').toHaveCount(0);
  const { tasks, done } = await missionList(page);
  for (const number of [2, 3]) {
    await tasks.getByText(`Mission ${number} · ${skipped ? 'skipped' : 'later in the course'}`, { exact: true }).waitFor();
  }
  await done();
}

// Also used for the disposable-copy mutation: seed a workbench mission whose
// coach target is present, so removing App's collapsed-coach gate must fail.
export async function verifyCollapsedCoaches(page, baseURL) {
  await asReturningVisitor(page);
  await page.goto(baseURL);
  const progress = progressBefore('send-first-coin');
  await page.evaluate(({ RAIL, PROGRESS, progress }) => {
    localStorage.setItem(RAIL, '1');
    localStorage.setItem(PROGRESS, JSON.stringify(progress));
  }, { RAIL, PROGRESS, progress });
  await page.reload();
  await page.locator('[data-coach-target="workbench.new-transaction"]').waitFor();
  await expectCollapsed(page);
  await atOnce(async () => assert.deepEqual(await storedProgress(page), progress));
}

/**
 * The open rail is as high as the window, not as the page beside it. Otherwise the list has nothing
 * to scroll, and what the current mission asks lies below the window.
 * @param {import('playwright').Browser} browser @param {string} baseURL
 */
export async function verifyMissionInView(browser, baseURL) {
  const id = 'send-first-coin';
  await Promise.all([[1512, 860], [1280, 720]].map(async ([width, height]) => {
    const page = await openPage(browser, 'returning', { viewport: { width, height }, reducedMotion: 'reduce' });
    await page.addInitScript(([rail, key, progress]) => {
      localStorage.setItem(rail, '0');
      localStorage.setItem(key, progress);
      localStorage.setItem('proofofwork-tour-seen', '1');
    }, [RAIL, PROGRESS, JSON.stringify({ ...progressBefore(id), review: id })]);
    await page.goto(baseURL);
    const asks = page.locator('.wb-rail .mission-question');
    await asks.waitFor();
    await page.waitForFunction(() => document.documentElement.scrollHeight > innerHeight * 1.5);
    for (const top of [0, height]) {
      await page.evaluate(y => window.scrollTo(0, y), top);
      // The cards beside it load late; only then the page has its full height.
      await atOnce(async () => {
        const box = await asks.boundingBox();
        assert.ok(box && box.y >= 0 && box.y + box.height <= height, `${width} × ${height}, scrolled ${top} px: the question stands in the window: ${JSON.stringify(box)}`);
      }, { page, after: 800 });
    }
    await page.context().close();
  }));
  return ['The question of the current mission stays in the window while the page beside it loads and scrolls'];
}

export async function verifyMissionVisibility(browser, baseURL, output) {
  const results = [];
  const contexts = [];
  const errors = [];
  const local = isLocal(baseURL);
  // A first visit with empty storage (or blocked storage), at `path` of the site.
  const visit = async ({ width = 1440, storageBlocked = false, path = '/#/start', answer = true } = {}) => {
    const context = await openContext(browser, 'introduced', { viewport: { width, height: width < 1024 ? 844 : 1000 }, reducedMotion: 'reduce' });
    contexts.push(context);
    if (storageBlocked) await context.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError'); } });
    });
    const page = await pageIn(context);
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(new URL(path, baseURL).href);
    await page.getByRole('main').waitFor();
    // The notice can cover low controls.
    if (answer) await optOut(page);
    return page;
  };
  try {
    // Choose a starting point: at five widths in both themes, without focus theft,
    // overflow, ticker or simulator; leaving the page on the question asks again next time.
    for (const theme of ['dark', 'light']) {
      for (const width of [320, 390, 768, 1200, 1440]) {
        const page = await visit({ width, answer: false });
        await question(page).waitFor();
        // Before the first press: the usage notice takes the focus with it when it is answered.
        await atOnce(async () => assert.equal(await page.evaluate(() => document.activeElement === document.body), true, 'The question does not take focus'), { page, after: 100 });
        await optOut(page);
        if (theme === 'light') await menu(page, 'Light theme');
        await expectCollapsed(page);
        await expect(page.getByRole('main')).toHaveAttribute('aria-label', 'Start');
        await eventually(async () => assert.equal(new URL(page.url()).hash, '#/start', 'The question keeps the address'));
        await expect(page.getByTestId('leaderboard-ticker'), 'No ticker on the question').toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Start demo', exact: true }), 'The question replaces the simulator').toHaveCount(0);
        for (const id of ['new', 'hash', 'play']) {
          await eventually(async () => {
            const box = await choice(page, id).boundingBox();
            assert.ok(box && box.x >= 0 && box.x + box.width <= width, `${TITLES[id]} fits ${width}px: ${JSON.stringify(box)}`);
          });
        }
        await eventually(async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Question fits ${width}px`));
        await page.screenshot({ path: join(output, `start-question-${theme}-${width}.png`), fullPage: width < 1024 });
        await page.reload(); // Nothing was answered: the question returns and nothing is stored.
        await question(page).waitFor();
        await atOnce(async () => assert.deepEqual([await stored(page, START), await stored(page, SEEN)], [null, null]));
        await expectCollapsed(page);
        await page.context().close();
      }
    }
    results.push('Choose a starting point: direct visits at five widths in both themes, collapsed rail, no ticker, focus theft or overflow; unanswered it returns after a reload');

    // Each answer: stored, its skips applied, and the learner lands on the course or the workbench.
    const courseChoices = local ? ['hash', 'new'] : ['hash'];
    for (const id of courseChoices) {
      const page = await visit();
      await choice(page, id).click();
      await eventually(async () => assert.equal(await stored(page, START), id));
      await eventually(async () => assert.equal(await stored(page, RAIL), '0', 'A course answer opens the missions'));
      await expectCourseStart(page, id === 'hash');
      await eventually(async () => assert.deepEqual((await storedProgress(page)).skipped, id === 'hash' ? HASH_SKIPS : []));
      // The tone of the texts follows the answer: plain words for newcomers.
      const lede = id === 'new' ? 'You can send a photo and still keep it. Great for photos, a disaster for money.'
        : 'Sending digital data creates a copy. How can a digital coin change hands without being spent twice?';
      await page.getByText(lede, { exact: true }).waitFor();
      await page.reload();
      await expectCourseStart(page, id === 'hash');
      if (id === 'hash') {
        // Choose a starting point reopens the question with the current answer marked; a new answer applies.
        await menu(page, 'Choose a starting point');
        await page.waitForURL(/#\/start$/);
        await question(page).waitFor();
        await expect(choice(page, 'hash')).toHaveAttribute('aria-current', 'true');
        await expect(question(page).getByText('current', { exact: true }), 'Only the current answer is marked').toHaveCount(1);
        await expect(page.getByTestId('leaderboard-ticker')).toHaveCount(0);
        await choice(page, 'play').click();
        await page.waitForURL(/#\/$/);
        await page.getByRole('dialog', { name: 'Welcome to Panorama' }).waitFor();
        await eventually(async () => assert.equal(await stored(page, START), 'play'));
        await eventually(async () => assert.deepEqual((await storedProgress(page)).skipped, PLAY_SKIPS, 'A new answer replaces the skips of the earlier one'));
      }
      await page.context().close();
    }
    results.push(`Start question: ${local ? '"Bitcoin is new to me" and ' : ''}"I know what a hash is" store the answer, open the missions and the first Basics scene with its coach mark and tone${local ? '' : ' (the beginner answer is checked against a local preview only)'}; the second skips scenes 2 and 3; Choose a starting point reopens the question with the answer marked`);

    // A pending review still loads its question in preview. A quick Escape can beat its
    // stylesheet on a cold phone. WebKit used to leave the focus on the document.
    const review = await visit({ width: 390, path: '/#/chain-lab/keys' });
    await review.evaluate(([key, data]) => localStorage.setItem(key, data),
      [PROGRESS, JSON.stringify({ ...progressBefore('copy-problem'), review: 'copy-problem' })]);
    await review.reload();
    const draft = review.getByRole('textbox', { name: 'Demo payment text', exact: true });
    await draft.fill('Keep this draft');
    let resume;
    const ready = new Promise(resolve => { resume = resolve; });
    const css = '**/assets/MissionQuestion-*.css';
    await review.route(css, async route => {
      await ready;
      await route.continue();
    }, { times: 1 });
    try {
      const requested = review.waitForRequest(css);
      await access(review).press('Enter');
      await requested;
      await review.keyboard.press('Escape');
      await gone(review.locator('.mission-rail-sheet'));
    } finally { resume(); }
    await expect(access(review)).toBeFocused();
    await expect(draft).toHaveValue('Keep this draft');
    await access(review).press('Enter');
    await review.locator('.mission-rail-sheet .mission-question.is-current').waitFor();
    await review.context().close();

    // A long starting page must not donate its scroll position to Panorama.
    const short = await visit({ width: 320 });
    await asReturningVisitor(short);
    await short.setViewportSize({ width: 320, height: 568 });
    await short.reload();
    await choice(short, 'play').scrollIntoViewIfNeeded();
    await short.waitForFunction(() => window.scrollY > 0);
    await choice(short, 'play').press('Enter');
    await short.locator('.next-block').waitFor();
    await short.waitForFunction(() => window.scrollY === 0 && document.activeElement === document.querySelector('main'));
    await short.goBack();
    await question(short).waitFor();
    await short.waitForFunction(() => window.scrollY > 0);
    await short.context().close();

    for (const width of [1440, 390]) {
      const page = await visit({ width, path: '/#/chain-lab/keys' });
      const field = page.getByRole('textbox', { name: 'Demo payment text', exact: true });
      await field.fill('Keep this draft');
      const before = await page.evaluate(() => history.length);
      await access(page).press('Enter');
      await page.getByRole('button', { name: 'Go to Basics', exact: true }).waitFor();
      await expect(page.locator('.mission-question:visible'), 'Predictions wait until the learner enters the course').toHaveCount(0);
      await page.keyboard.press('Escape');
      await gone(page.locator('.mission-rail-sheet'));
      await expectCollapsed(page);
      await page.waitForFunction(() => document.activeElement.matches('.mission-rail-bar, .mission-rail-access'));
      await expect(access(page)).toBeFocused();
      await expect(field).toHaveValue('Keep this draft');
      await atOnce(async () => assert.equal(await stored(page, RAIL), null));
      await atOnce(async () => assert.equal(await page.evaluate(() => history.length), before));
      await access(page).press('Enter');
      await page.getByRole('button', { name: 'Go to Basics', exact: true }).waitFor();
      await page.setViewportSize({ width: width === 390 ? 1440 : 390, height: 844 });
      await expectCollapsed(page);
      await page.waitForFunction(() => document.activeElement.matches('.mission-rail-bar, .mission-rail-access'));
      await expect(access(page)).toBeFocused();
      await expect(page.locator('dialog[open]')).toHaveCount(0);
      await expect(field).toHaveValue('Keep this draft');
      await access(page).press('Enter');
      await page.getByRole('button', { name: 'Go to Basics', exact: true }).click();
      await expectCourseStart(page, false);
      await page.context().close();
    }
    results.push('A fresh start focuses Panorama at the top. Back restores the starting page. Browsing missions preserves the lab draft, focus, history and guidance until Go to Basics.');

    for (const width of [1440, 390]) {
      const page = await visit({ width, path: '/#/hash-lab' });
      const field = page.getByRole('textbox', { name: 'Your text' });
      const enter = page.getByRole('button', { name: 'Go to Basics', exact: true });
      await field.fill('Hallo 16');
      await page.getByRole('button', { name: 'Continue to block mining' }).click();
      await expect(page.locator('#hash-lab-title')).toBeFocused();
      if (width < 1024) await eventually(async () => {
        assert.ok(await access(page).evaluate(button => {
          const { x, y, width, height } = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
        }), 'The ticker leaves Missions reachable without scrolling back');
      });
      await access(page).press('Enter');
      await expect(enter).toHaveAccessibleDescription(/lose your text in Hash lab\..*Send the photo to Bob\./);
      await page.keyboard.press('Escape');
      await expect(access(page)).toBeFocused();
      await page.getByRole('button', { name: 'Text', exact: true }).click();
      await expect(field).toHaveValue('Hallo 16');
      await field.clear();
      await access(page).press('Enter');
      await expect(enter).toHaveAccessibleDescription('Send the photo to Bob.');
      await enter.click();
      await expectCourseStart(page, false);
      await page.context().close();
    }
    results.push('A course preview warns about unsaved text, even from the header tab. Escape preserves both drafts and clearing the text removes the warning.');

    // "Just let me play": the workbench in free play, its track starting at the first workbench mission.
    // After block #1 a quiet line suggests that mission once; it opens the missions beside the simulator.
    for (const width of [1440, 390]) {
      const page = await visit({ width });
      await choice(page, 'play').click();
      await page.waitForURL(/#\/$/);
      const welcome = page.getByRole('dialog', { name: 'Welcome to Panorama' });
      await welcome.getByRole('checkbox').check();
      await welcome.getByRole('button', { name: 'Close', exact: true }).click();
      await menu(page, 'One block at a time');
      await page.getByRole('button', { name: 'Start demo', exact: true }).waitFor();
      await eventually(async () => assert.equal(await stored(page, START), 'play'));
      await eventually(async () => assert.deepEqual(await storedProgress(page), progressBefore('copy-problem', { skipped: PLAY_SKIPS }),
        'Free play starts at the first workbench mission'));
      await page.reload();
      await page.getByRole('button', { name: 'Start demo', exact: true }).waitFor();
      await expect(question(page)).toHaveCount(0);
      await expectCollapsed(page);
      const suggestion = page.locator('.next-block-suggestion');
      await atOnce(async () => assert.equal(await suggestion.count(), 0, 'No suggestion before block #1'));
      await page.getByRole('button', { name: 'Start demo', exact: true }).click();
      await suggestion.getByText('Want a goal? Next mission: Send your first coin.', { exact: true }).waitFor({ timeout: 30000 });
      await suggestion.getByRole('button', { name: 'Start mission', exact: true }).click();
      await page.locator('.app-shell.is-rail-expanded').waitFor();
      await expect(page, 'The missions open beside the simulator').toHaveURL(/#\/$/);
      await page.locator('[data-coach-target="workbench.new-transaction"].is-active').waitFor();
      await expect(suggestion, 'The suggestion is gone once the missions are open').toHaveCount(0);
      const progress = await eventually(async () => {
        const progress = await storedProgress(page);
        assert.deepEqual(progress.skipped, PLAY_SKIPS);
        return progress;
      });
      await hide(page).click();
      await expectCollapsed(page);
      await atOnce(async () => assert.equal(await suggestion.count(), 0, 'Missions chosen once: no second suggestion'));
      await page.reload();
      await expectCollapsed(page);
      await atOnce(async () => assert.equal(await suggestion.count(), 0, 'No second suggestion after a reload'));
      await atOnce(async () => assert.deepEqual(await storedProgress(page), progress));
      // Every view stays available and keeps the neutral missions entry.
      for (const name of ['Hash lab', 'Chain lab', 'Leaderboard', 'Basics', 'Panorama']) {
        await navigate(page, name);
        await expectCollapsed(page);
      }
      await access(page).click();
      await eventually(async () => assert.equal(await stored(page, RAIL), '1', 'Looking at missions preserves free play'));
      await page.getByRole('button', { name: 'Go to Panorama', exact: true }).click();
      await page.locator('[data-coach-target="workbench.new-transaction"].is-active').waitFor();
      await expect(page).toHaveURL(/#\/$/);
      await page.reload();
      await page.locator('.app-shell.is-rail-expanded').waitFor();
      await atOnce(async () => assert.deepEqual(await storedProgress(page), progress));
      await hide(page).click();
      await verifyCollapsedCoaches(page, baseURL);
      await page.context().close();
    }
    results.push('Start question: "Just let me play" opens the workbench in free play, also after a reload, with the track at "Send your first coin" and the earlier missions skipped; after block #1 one quiet line suggests that mission and opens the missions beside the simulator, never again once chosen; desktop and phone keep free labs and all tabs, saved expansion and earned progress; no workbench coach while hidden');

    // Deep links are never redirected, and they do not end the first visit.
    const linked = await visit({ path: '/#/hash-lab' });
    await linked.getByRole('heading', { name: 'Can you mine by hand?', exact: true }).waitFor();
    await expect(question(linked)).toHaveCount(0);
    await expect(linked).toHaveURL(/#\/hash-lab$/);
    await linked.goto('about:blank');
    await linked.goto(new URL('/#/pool/fixture-miner', baseURL).href);
    await linked.locator('section.pool-panel').waitFor();
    await expect(question(linked)).toHaveCount(0);
    await expect(linked).toHaveURL(/#\/pool\/fixture-miner$/);
    await linked.goto('about:blank');
    await linked.goto(baseURL);
    const intro = linked.getByRole('dialog', { name: 'Welcome to Panorama' });
    await intro.waitFor();
    await atOnce(async () => assert.deepEqual([await stored(linked, START), await stored(linked, SEEN)], [null, null]));
    // Neither old flags nor existing progress divert a home visit to another simulator.
    const reloadsToPanorama = async (key, value) => {
      await linked.evaluate(({ key, value }) => {
        localStorage.clear();
        if (key) localStorage.setItem(key, value);
      }, { key, value });
      await linked.reload();
      await intro.waitFor();
      await expect(question(linked), `${key} ${value}`).toHaveCount(0);
    };
    await reloadsToPanorama(SEEN, '1');
    await reloadsToPanorama(PROGRESS, JSON.stringify({ ...progressBefore('copy-problem'), completed: ['copy-problem'] }));
    await reloadsToPanorama(PROGRESS, JSON.stringify({ ...progressBefore('copy-problem'), skipped: ['see-a-fingerprint'] }));
    await reloadsToPanorama(null, null);
    await linked.context().close();
    results.push('Start question: deep links to the Hash lab and a miner profile open as linked and keep the question for later; the earlier invitation flag or earned or skipped missions skip it');

    // Blocked storage: every answer still works for this visit, and nothing can be remembered.
    const blocked = await visit({ width: 390, storageBlocked: true });
    await choice(blocked, 'play').click();
    const greeting = blocked.getByRole('dialog', { name: 'Welcome to Panorama' });
    await greeting.getByRole('button', { name: 'Go straight to free play' }).click();
    await expect(blocked.getByRole('main')).toBeFocused();
    await atOnce(async () => {
      assert.equal(await blocked.locator('.intro').count(), 0, 'Free play skips the introduction even without storage');
      assert.equal(await blocked.locator('.next-block-lane.is-live').count(), 0);
    }, { page: blocked, after: 1000 });
    await menu(blocked, 'Open the welcome');
    await greeting.getByRole('button', { name: 'Explore first', exact: true }).click();
    await menu(blocked, 'Follow two blocks');
    await blocked.locator('.intro-card').getByRole('button', { name: 'Skip', exact: true }).click();
    await gone(blocked.locator('.intro'));
    await access(blocked).click();
    await blocked.getByText(/^Only for this visit/).waitFor();
    await blocked.getByRole('button', { name: 'Close missions', exact: true }).click();
    await expectCollapsed(blocked);
    await navigate(blocked, 'Hash lab');
    await blocked.getByRole('navigation', { name: 'Hash lab experiment' }).waitFor();
    await expectCollapsed(blocked);
    await expect(question(blocked)).toHaveCount(0);
    for (const id of courseChoices) {
      await menu(blocked, 'Choose a starting point');
      await question(blocked).waitFor();
      await choice(blocked, id).click();
      // Each answer replaces the skips of the earlier one: only "I know what a hash is" skips scenes.
      await expectCourseStart(blocked, id === 'hash');
    }
    await blocked.goto('about:blank');
    await blocked.goto(baseURL);
    await greeting.getByRole('button', { name: 'See the introduction' }).waitFor();
    await blocked.context().close();
    assert.deepEqual(errors, []);
    results.push('Start question: blocked storage lets "Just let me play" and the course answers work for the visit; the next visit asks again');
    return results;
  } finally {
    for (const context of contexts) await context.close();
  }
}
