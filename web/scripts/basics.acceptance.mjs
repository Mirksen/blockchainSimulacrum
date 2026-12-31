import assert from 'node:assert/strict';
import { applyIdea } from './transfer.helpers.mjs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MISSIONS, textOf } from '../src/lib/missions.js';
import { atOnce, eventually, expect, menu, openContext, openPage, pageIn, settle } from './workbench.helpers.mjs';

// The Basics course (#/basics) in free play: every scene at 1440 px dark and 390 px light with
// one screenshot each, no horizontal overflow at 320 px, the lucky first roll of scene 4, and
// the skipped scenes 2 and 3 after "I know what a hash is". No mining; remote endpoints refused.
// Titles in the tone of this returning visitor (stored start choice play, later hash): technical.
const SCENES = MISSIONS.filter(mission => mission.view === 'basics')
  .map(mission => ({ id: mission.id, title: textOf(mission.title, 'technical') }));
const HASH_SKIPS = ['see-a-fingerprint', 'change-one-letter'];
const sha = text => createHash('sha256').update(text).digest('hex');

const VIEWS = [...SCENES.map(scene => scene.id), 'bridge'];
const WINDOWS = [[320, 568], [390, 664], [740, 820], [820, 740], [1366, 657], [1512, 860]];

// What the bar at the foot covers at any place of the page, from top to bottom.
const covered = () => {
  const bar = document.querySelector('.basics-next');
  const found = new Set();
  for (let top = 0; ; top += innerHeight / 3) {
    scrollTo(0, top);
    const own = bar.getBoundingClientRect();
    for (const control of document.querySelectorAll('.basics :is(button, input, textarea, select, summary, a[href])')) {
      const box = control.getBoundingClientRect();
      if (!box.width || bar.contains(control)) continue;
      if (Math.min(own.bottom, box.bottom) - Math.max(own.top, box.top) > .5 && Math.min(own.right, box.right) - Math.max(own.left, box.left) > .5) found.add(control.textContent || control.id);
    }
    if (top + innerHeight >= document.documentElement.scrollHeight) break;
  }
  scrollTo(0, 0);
  return [...found];
};

// The bar covers no control during a task; wider text spacing wraps the steps instead of the page;
// a finished scene and its way on stay in view with twice the text size.
async function verifyRoom(browser, baseURL, locale) {
  const page = await openPage(browser, 'returning', { locale, reducedMotion: 'reduce', viewport: { width: 1366, height: 657 } });
  try {
    await page.addInitScript({ path: fileURLToPath(new URL('./page-rules.page.js', import.meta.url)) });
    const free = label => eventually(async () => assert.deepEqual(await page.evaluate(covered), [], `${label}: the bar covers a control`));
    for (const id of VIEWS) {
      await page.setViewportSize({ width: 1366, height: 657 });
      await page.goto(new URL(`/#/basics/${id}`, baseURL).href);
      await (id === 'bridge' ? page.locator('.basics-words') : page.locator(`.basics-step[aria-current]`).and(page.locator('.basics-step').nth(VIEWS.indexOf(id)))).waitFor();
      for (const [width, height] of WINDOWS) {
        await page.setViewportSize({ width, height });
        await settle(page);
        if (id !== 'bridge') await free(`${id} ${locale} ${width}`);
        await page.evaluate(() => {
          const wider = new CSSStyleSheet();
          wider.replaceSync('* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; }');
          document.adoptedStyleSheets = [wider];
        });
        await eventually(async () => {
          const spaced = await page.evaluate(() => ({ window: innerWidth, page: document.documentElement.scrollWidth,
            steps: [...document.querySelectorAll('.basics-step')].filter(step => { const { left, right } = step.getBoundingClientRect(); return left >= 0 && right <= innerWidth; }).length }));
          assert.ok(spaced.page <= spaced.window && spaced.steps === SCENES.length, `${id} ${locale} with wider spacing: ${JSON.stringify(spaced)}`);
        });
        await page.evaluate(() => { document.adoptedStyleSheets = []; });
      }
    }
    // The titles of all scenes share one row wherever they are written out.
    for (const width of [1420, 1440, 1512]) {
      await page.setViewportSize({ width, height: 860 });
      await eventually(async () => assert.equal(await page.locator('.basics-step').evaluateAll(steps => new Set(steps.map(step => step.getBoundingClientRect().top)).size), 1, `One row at ${width}`));
    }

    await page.goto(new URL('/#/basics/copy-problem', baseURL).href);
    const photo = page.locator('.stage-cards .btn').nth(0), coin = page.locator('.stage-cards .btn').nth(1), carol = page.locator('.stage-cards .btn').nth(2);
    await photo.click();
    await coin.click();
    await carol.waitFor();
    for (const [width, height] of WINDOWS) {
      await page.setViewportSize({ width, height });
      await settle(page);
      await free(`Carol ${locale} ${width}`);
    }
    await carol.click();
    await page.getByRole('switch').check();
    await coin.click();
    await carol.click();
    const bar = page.locator('.basics-next.is-done');
    await bar.waitFor();
    await page.evaluate(() => /** @type {any} */ (globalThis).invariants.enlarge());
    for (const [width, height] of WINDOWS) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => scrollTo(0, 0));
      await eventually(async () => {
        const { y } = await bar.boundingBox();
        assert.ok(y >= height * .3 && y < height - 40, `The finished scene and its result share the window at ${width}: ${y}`);
      });
      const way = bar.getByRole('button');
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await expect(way, `The end of the page shows the way on at ${width}`).toBeInViewport({ ratio: .9 });
      await page.getByRole('switch').focus();
      await page.evaluate(() => scrollTo(0, 0));
      // Safari reaches buttons with Option and Tab.
      await page.keyboard.press(browser.browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab');
      await expect(way).toBeFocused();
      await expect(way, `The keyboard shows the way on at ${width}`).toBeInViewport({ ratio: .9 });
      await way.evaluate(button => button.blur());
    }
  } finally { await page.close(); }
}

export async function verifyBasics(browser, baseURL, output) {
  assert.equal(SCENES.length, 6, 'Six Basics scenes');
  const context = await openContext(browser, 'returning', { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const errors = [];
  try {
    const page = await pageIn(context);
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(new URL('/#/basics', baseURL).href);
    await page.getByRole('heading', { level: 2, name: SCENES[0].title, exact: true }).waitFor();
    const status = page.locator('.stage > .stage-say');
    const button = name => page.getByRole('button', { name, exact: true });

    const steps = page.locator('.basics-step');
    // Opens scene `index` from the stepper, then gives it something to show.
    const open = async index => {
      // Every scene stays one press away; only its written title gives way on a narrow screen.
      await expect(page.locator('.basics-step:visible')).toHaveCount(SCENES.length);
      await eventually(async () => assert.equal(await page.locator('.basics-step[aria-current] .basics-step-title').isVisible(), page.viewportSize().width >= 768));
      await page.getByRole('button', { name: new RegExp(`^Scene ${index + 1}: `) }).click();
      await page.getByRole('heading', { level: 2, name: SCENES[index].title, exact: true }).waitFor();
      await expect(steps.nth(index)).toHaveAttribute('aria-current', 'step');
      await page.waitForFunction(() => document.activeElement?.matches('.stage-head h2'));
      switch (SCENES[index].id) {
        case 'copy-problem':
          await button('Send photo to Bob').click();
          await status.filter({ hasText: 'Bob got a copy. Alice still has hers.' }).waitFor();
          break;
        case 'see-a-fingerprint':
          await page.getByLabel('Your text', { exact: true }).fill('Synthetic note');
          await button('Use this text').click();
          // The current fingerprint and the remembered first one, both of this exact text.
          await expect(page.getByRole('img', { name: `Drawn fingerprint of the hash starting ${sha('Synthetic note').slice(0, 8)}`, exact: true })).toHaveCount(2);
          await status.filter({ hasText: 'Now change the text and watch the fingerprint.' }).waitFor();
          break;
        case 'change-one-letter': {
          await page.getByRole('textbox', { name: 'Your copy' }).fill('Alice pays Bob 11');
          await eventually(async () => {
            const differ = Number(await page.locator('.basics-compare-count .basics-count strong').innerText());
            assert.ok(differ > 0 && differ <= 64, `One changed character changes the fingerprint: ${differ}`);
          });
          break;
        }
        case 'change-fingerprint':
          // "Learner" hashes to 0…: luck, named as such and not counted as the find. Typing is no roll.
          await page.getByLabel('Your text', { exact: true }).fill('Learner');
          await status.filter({ hasText: 'Lucky roll: 1 in 16 texts starts with 0. Roll again and find another one.' }).waitFor();
          await eventually(async () => assert.equal(await page.locator('.basics-guess .basics-count').innerText(), 'Rolls: 0 · 16 on average'));
          await expect(page.getByRole('img', { name: 'Die shows 0', exact: true })).toHaveCount(1);
          await expect(page.getByRole('region', { name: 'Your first proof' }), 'A lucky first roll is no proof').toHaveCount(0);
          break;
        case 'why-guess':
          await button('Run the draw').click();
          await page.locator('.basics-page-line').filter({ hasText: 'Page 1: ' }).waitFor();
          await expect(status).toHaveText(/^(Hal|Dorian|Laszlo) wins page \d+ after \d+ rolls in total and writes it\. Reward: 1 new coin\.$/, { useInnerText: true });
          break;
        case 'sealed-pages':
          await page.getByLabel('Page 1 text', { exact: true }).fill('Alice pays Bob 1000');
          await eventually(async () => assert.deepEqual(await page.locator('.seal-chain .stage-trace > li').evaluateAll(items => items.map(item => item.dataset.state)),
            ['broken', 'dependent', 'dependent']));
          await status.filter({ hasText: 'Page 1 no longer fits its seal, and every page after it builds on it.' }).waitFor();
          await eventually(async () => assert.deepEqual(await page.locator('.seal-chain .stage-caption').allTextContents(),
            ['Page 1: Seal no longer fits', 'Page 2: Earlier page broken', 'Page 3: Earlier page broken']));
          break;
        default: throw new Error(`No preparation for ${SCENES[index].id}`);
      }
    };

    for (const [theme, width, height] of /** @type {const} */ ([['dark', 1440, 900], ['light', 390, 844]])) {
      await page.setViewportSize({ width, height });
      await settle(page);
      if (await page.locator('html').getAttribute('data-theme') !== theme) await menu(page, theme === 'light' ? 'Light theme' : 'Dark theme');
      for (let index = 0; index < SCENES.length; index++) {
        await open(index);
        await page.evaluate(() => scrollTo(0, 0));
        await page.screenshot({ path: join(output, `basics-${index + 1}-${theme}-${width}.png`), fullPage: true });
        if (SCENES[index].id === 'sealed-pages') {
          await button('Re-seal').click();
          // The forged copy is never called valid, and Bitcoin's answer stands above the pages.
          await page.locator('.stage-pill').filter({ hasText: 'Fits only in your copy' }).waitFor();
          const answer = page.getByRole('region', { name: 'Would Bitcoin accept this?' });
          await answer.getByText(/Only a forger would re-seal them/).waitFor();
          await eventually(async () => assert.ok((await answer.boundingBox()).y < (await page.locator('.basics-pages').boundingBox()).y));
          await page.screenshot({ path: join(output, `basics-forged-${theme}-${width}.png`), fullPage: true });
          const step = page.getByRole('slider', { name: 'Re-sealing step' });
          await expect(step, 'Reduced motion starts at the result').toHaveValue('3');
          await step.press('Home');
          await step.press('ArrowRight');
          await page.locator('.seal-difference').waitFor();
          await eventually(async () => {
            const drawn = await page.locator('.seal-chain .stage-trace > li').evaluateAll(items => items.map(item => item.dataset.seal));
            assert.deepEqual(drawn, await page.locator('.basics-page').evaluateAll(cards => cards.map(card => card.querySelectorAll('.basics-seal code')[2].title)));
          });
          await button('Show result').click();
          await page.getByRole('region', { name: 'Work to re-seal' }).getByRole('button', { name: '2 zeros' }).click();
          await expect(page.getByRole('radio', { name: 'off', exact: true }), 'Comparing leaves the notebook alone').toBeChecked();
        }
        if (SCENES[index].id === 'change-fingerprint' && width === 1440) {
          // The next roll is "Learner 1", which does not start with 0.
          await button('Roll').click();
          await expect(page.getByLabel('Your text', { exact: true })).toHaveValue('Learner 1');
          await status.filter({ hasText: `Starts with “${sha('Learner 1')[0]}”, not “0”. Roll again.` }).waitFor();
          await eventually(async () => assert.equal(await page.locator('.basics-guess .basics-count').innerText(), 'Rolls: 1 · 16 on average'));
        }
      }
    }

    await page.setViewportSize({ width: 320, height: 800 });
    await settle(page);
    for (let index = 0; index < SCENES.length; index++) {
      await open(index);
      await eventually(async () => {
        const fits = await page.evaluate(() => {
          const course = document.querySelector('section.basics');
          return { viewport: innerWidth, page: document.documentElement.scrollWidth, course: course.scrollWidth, room: course.clientWidth };
        });
        assert.ok(fits.page <= fits.viewport && fits.course <= fits.room, `${SCENES[index].title} fits 320px: ${JSON.stringify(fits)}`);
      });
    }
    // A class link opens the same transfer problem independently of mission state.
    await page.getByRole('link', { name: /Try a fresh chain/ }).click();
    await page.waitForURL(/#\/page-challenge$/);
    const challenge = page.getByRole('region', { name: 'Which seals need replacing?' });
    await challenge.getByLabel('Page 2', { exact: true }).check();
    await challenge.getByLabel('Page 3', { exact: true }).check();
    const explain = challenge.getByText('Explain your prediction (optional)', { exact: true });
    await explain.press('Enter');
    await challenge.getByRole('textbox').fill('The third page depends on the second.');
    await challenge.getByRole('button', { name: 'Change page 2 and check' }).click();
    await challenge.getByText('Your prediction matches the checks.').waitFor();
    await challenge.getByText('The original seal still fits.').waitFor();
    await challenge.getByText(/Its own seal still fits the stored link/).waitFor();
    await challenge.getByRole('button', { name: 'Reseal page 2' }).click();
    await challenge.getByText('This page still points to the old seal on page 2.').waitFor();
    await challenge.getByRole('button', { name: 'Relink and reseal page 3' }).click();
    await challenge.getByText(/All three pages fit again/).waitFor();
    await expect(challenge.getByText('The replacement seal fits.')).toHaveCount(2);
    await challenge.getByText('Your prediction matches the checks.').waitFor();
    await page.reload();
    await challenge.getByText('Pack three boxes', { exact: true }).waitFor();
    await expect(challenge.getByRole('textbox')).toHaveCount(0);
    await explain.click();
    await expect(challenge.getByRole('textbox')).toHaveValue('');
    await challenge.getByLabel('Page 1', { exact: true }).check();
    await challenge.getByRole('button', { name: 'Change page 2 and check' }).click();
    await challenge.getByText('Not quite: pages 2 and 3 need new seals, page 1 does not.').waitFor();
    await challenge.getByRole('button', { name: 'Try again' }).click();
    await expect(challenge.getByLabel('Page 1', { exact: true })).not.toBeChecked();
    await challenge.getByRole('link', { name: 'Back to Sealed pages' }).click();
    await page.getByRole('heading', { name: 'Sealed pages', exact: true }).waitFor();
    // Finishing a scene in free play lights the way on, in view, as the only filled action.
    await page.setViewportSize({ width: 1440, height: 900 });
    await settle(page);
    await page.getByRole('button', { name: /^Scene 5: / }).click();
    await page.getByText('Step 1 of', { exact: false }).waitFor();
    for (let draw = 1; draw <= 3; draw++) await button('Run the draw').click();
    const way = page.getByRole('button', { name: `Next: ${SCENES[5].title}` });
    await way.waitFor();
    await eventually(async () => assert.deepEqual(await page.locator('.basics .btn-emphasized:visible').allInnerTexts(), [`Next: ${SCENES[5].title}`]));
    await eventually(async () => {
      const place = await way.boundingBox();
      assert.ok(place.y >= 0 && place.y + place.height <= 900, 'The way on is in view');
    });
    await expect(steps.nth(4)).toHaveAttribute('aria-label', /, done$/);
    await page.screenshot({ path: join(output, 'basics-way-on-1440.png') });
    await way.click();
    await page.getByRole('heading', { level: 2, name: SCENES[5].title, exact: true }).waitFor();
    // Free play in the course leaves the missions untouched.
    await atOnce(async () => assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('proofofwork-missions')).completed), []));

    // "I know what a hash is" from the menu marks the two fingerprint scenes as skipped.
    await page.setViewportSize({ width: 390, height: 844 });
    await settle(page);
    await menu(page, 'Choose a starting point');
    await page.getByRole('button', { name: /^I know what a hash is/ }).click();
    await page.waitForURL(/#\/basics$/);
    await page.getByRole('heading', { level: 2, name: SCENES[0].title, exact: true }).waitFor();
    await eventually(async () => {
      const words = await page.locator('.basics-step').evaluateAll(steps => steps.map(step => step.getAttribute('aria-label')));
      assert.deepEqual(words, SCENES.map((scene, index) => `Scene ${index + 1}: ${scene.title}, ${index === 0 ? 'now' : HASH_SKIPS.includes(scene.id) ? 'skipped' : 'later'}`));
    });
    await expect(page.locator('.basics-step.is-skipped')).toHaveCount(HASH_SKIPS.length);
    await eventually(async () => {
      const progress = await page.evaluate(() => JSON.parse(localStorage.getItem('proofofwork-missions')));
      assert.deepEqual([progress.completed, progress.skipped], [[], HASH_SKIPS]);
    });
    await eventually(async () => assert.equal(await page.evaluate(() => localStorage.getItem('proofofwork-start')), 'hash'));
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: join(output, 'basics-skipped-light-390.png'), fullPage: true });
    await button('Send photo to Bob').click();
    await button('Send coin to Bob').click();
    await button('Send same coin to Carol').click();
    await page.getByRole('switch', { name: 'Shared list' }).check();
    await button('Send coin to Bob').click();
    await button('Send same coin to Carol').click();
    await applyIdea(page, 'copy-problem');
    await page.getByRole('region', { name: 'What you learned' }).getByRole('button', { name: `Next: ${SCENES[3].title}` }).click();
    const next = page.getByRole('heading', { level: 2, name: SCENES[3].title, exact: true });
    await next.waitFor();
    await expect(page.locator('.basics-step[aria-current="step"]')).toHaveAttribute('aria-label', `Scene 4: ${SCENES[3].title}, now`);
    await page.waitForFunction(() => document.activeElement?.matches('.stage-head h2'));
    await page.screenshot({ path: join(output, 'basics-continue-after-skip-390.png'), fullPage: true });

    // Selecting the displayed lesson by keyboard returns focus even when its id stays the same.
    await page.getByRole('button', { name: /^Scene 4: / }).press('Enter');
    await expect(next).toBeFocused();

    // A skipped scene stays open to do later.
    await page.getByRole('button', { name: /^Scene 2: / }).click();
    await page.getByRole('heading', { level: 2, name: SCENES[1].title, exact: true }).waitFor();
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
  for (const locale of ['en-US', 'de-DE']) await verifyRoom(browser, baseURL, locale);
  return ['Basics: the bar covers no control during a task, steps wrap with wider text spacing, the way on stays in view with large text, in both languages',
    'Basics: six scenes with their first results at 1440 px dark and 390 px light, one screenshot each; no horizontal overflow at 320 px; free play leaves the missions untouched',
    'Basics: "Learner" is a lucky first roll that is named and not counted, the next roll is not; "I know what a hash is" skips scenes 2 and 3 when continuing and keeps them open from the stepper'];
}
