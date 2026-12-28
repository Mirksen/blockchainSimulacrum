import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { catalog, languages, pages, url } from '../src/lessons/catalog.js';
import { topics } from '../src/lessons/models.js';
import { atOnce, eventually, expect, openContext, openPage, pageIn } from './workbench.helpers.mjs';

const require = createRequire(import.meta.url);

// The start page without its script. The preview sends no headers, so the policy of the live site
// comes with the page here: it also decides whether the styles count.
async function verifyWithoutScript(browser, base) {
  const policy = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8').match(/Content-Security-Policy: (.+)/)[1];
  for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
    const page = await openPage(browser, 'first', { javaScriptEnabled: false, colorScheme });
    await page.route(`${base}/`, async route => {
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': policy } });
    });
    await page.goto(`${base}/`);
    for (const [lang, targets] of /** @type {const} */ ([['de', ['/de/lessons/', '/de/privacy.html']], ['en', ['/lessons/', '/privacy.html']]])) {
      const part = page.locator(`main section[lang=${lang}]`);
      await expect(part.locator('p')).toHaveText(/JavaScript/);
      await expect(part.getByRole('link')).toHaveCount(targets.length);
      for (const [index, target] of targets.entries()) {
        await expect(part.getByRole('link').nth(index)).toHaveAttribute('href', target);
        await eventually(async () => assert.equal((await fetch(base + target)).status, 200, target));
      }
    }
    await expect(page.locator('body')).toHaveCSS('background-color', colorScheme === 'light' ? 'rgb(243, 245, 248)' : 'rgb(16, 17, 19)');
    for (const width of [320, 390, 1366]) {
      await page.setViewportSize({ width, height: 700 });
      for (const link of await page.getByRole('link').all()) {
        await eventually(async () => {
          const box = await link.boundingBox();
          assert.ok(box.x >= 0 && box.x + box.width <= width && box.height >= 44, `Without a script: ${await link.textContent()} at ${width}px`);
        });
      }
    }
    await page.close();
  }
}

// On paper there is nothing to fill in or to press, and a closed solution is not mentioned.
async function verifyClassroomPrint(page, lang) {
  const de = lang === 'de';
  const solution = page.locator('#exercise details');
  const title = de ? 'Lösungen und Transferfragen' : 'Answers and follow-up questions';
  const input = page.getByRole('textbox');
  await input.fill('AB');
  await page.emulateMedia({ media: 'print' });
  for (const shown of [page.locator('#exercise > a'), page.locator('#exercise > table')]) await expect(shown).toBeVisible();
  await expect(page.locator('#exercise > p[role=status]')).toHaveText(de ? 'Gruppen: 1' : 'Pairs: 1', { useInnerText: true });
  await expect(page.locator('#exercise :is(form, input, button, .actions)').filter({ visible: true })).toHaveCount(0);
  await expect(solution).not.toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  await expect(input).toHaveValue('AB');
  await solution.locator('summary').click();
  await page.emulateMedia({ media: 'print' });
  await expect(solution.getByText(title, { exact: true })).toBeVisible();
  // Black on white in both themes: `check` left the page in the dark one.
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(solution.locator('summary')).toHaveCSS('color', 'rgb(0, 0, 0)');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(solution.locator('section').filter({ visible: true })).toHaveCount(topics.length);
  await page.emulateMedia({ media: 'screen' });
  await expect(page.locator('#exercise form')).toBeVisible();
}

export async function verifyLessons(browser, base, audit) {
  await verifyWithoutScript(browser, base);
  const sitemap = await (await fetch(`${base}/sitemap.xml`)).text();
  for (const lang of languages) {
    const context = await openContext(browser, 'first', { reducedMotion: 'reduce' });
    const page = await pageIn(context);
    await page.addInitScript({ path: require.resolve('axe-core/axe.min.js') });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if (request.method() !== 'GET' || new URL(request.url()).origin !== new URL(base).origin) errors.push(request.url());
    });
    const submit = async index => {
      await page.getByRole('radio').nth(index).press('Space');
      await page.locator('.prediction button').press('Enter');
    };
    const retry = async name => {
      await page.getByRole('button', { name, exact: true }).press('Enter');
      const first = page.getByRole('radio').first();
      await eventually(async () => assert.equal(await first.evaluate((/** @type {HTMLInputElement} */ el) => el === document.activeElement && !el.checked), true));
      await eventually(async () => assert.equal(await first.evaluate(el => {
        const box = el.getBoundingClientRect();
        return box.top >= 0 && box.bottom <= innerHeight;
      }), true));
      await page.keyboard.press('Space');
      await expect(first).toBeChecked();
    };
    const check = async label => {
      for (const [width, height] of [[320, 680], [390, 844], [1366, 657], [1512, 860], [2560, 1310]]) {
        await page.setViewportSize({ width, height });
        await eventually(async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label}: overflow at ${width}`));
        if (width !== 390 && width !== 1512) continue;
        for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
          await page.emulateMedia({ colorScheme });
          await page.locator(`html[data-theme=${colorScheme}]`).waitFor();
          // The block housing is a script of its own. Until it arrives its label stands on the
          // bare page, and the contrast there is not the one a visitor reads.
          await page.waitForFunction(() => [...document.querySelectorAll('.net-model')].every(model => model.querySelector('.block-assembly')));
          await eventually(async () => assert.deepEqual(await audit(page), [], `${label}: ${width} ${colorScheme}`));
        }
      }
    };
    for (const id of pages) {
      const path = url(lang, id);
      const canonical = `https://proofofwork.fyi${path}`;
      assert.ok(sitemap.includes(`<loc>${canonical}</loc>`));
      const response = await page.goto(`${base}${path}`);
      assert.equal(response.status(), 200);
      // A runner in a region without edge injection must still verify the protection.
      if (response.url() === canonical) {
        assert.match(response.headers()['cache-control'] ?? '', /\bno-transform\b/i, canonical);
      }
      const source = await response.text();
      assert.ok(source.includes(`<h1>${catalog[lang][id].title}</h1>`));
      await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', canonical);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await page.locator('#exercise .btn').first().waitFor();
      await check(`${lang}:${id}`);
      if (topics.includes(id)) {
        await submit(0);
        await page.getByText(catalog[lang][id].why, { exact: true }).waitFor();
        if (id === 'fork' || id === 'fees') {
          await expect(page.locator('.peer')).toHaveCount(3);
          const clip = page.locator('video');
          await expect(clip).toHaveAttribute('src', `/clips/${id}-${lang}.mp4`);
          await clip.evaluate((/** @type {HTMLVideoElement} */ video) => { video.preload = 'metadata'; video.load(); });
          await page.waitForFunction(() => document.querySelector('video').readyState >= 1);
          await eventually(async () => assert.equal(await clip.evaluate((/** @type {HTMLVideoElement} */ video) => video.duration), 3 * (catalog[lang][id].steps.length + 1)));
          await page.locator('.experiment .btn-emphasized').click();
          const de = lang === 'de';
          const button = name => page.getByRole('button', { name, exact: true });
          await button(de ? 'Frei ausprobieren' : 'Try free play').click();
          await button(de ? 'A findet Block' : 'Mine at A').click();
          await expect(page.locator('.net-inspector .chain')).toHaveText(/A1/, { useInnerText: true });
          await page.locator('.net-lab summary').first().click();
          const messages = page.locator('.net-lab details').first().getByRole('button');
          const queued = await messages.count();
          await messages.first().click();
          await expect(messages).toHaveCount(queued - 1);
          await check(`${lang}:${id}:free`);
          await button(de ? 'Zurück zum Ablauf' : 'Back to steps').click();
          await button(de ? 'Netzwerk abspielen' : 'Play network').press('Enter');
          await button('Pause').press('Enter');
          const clock = page.getByRole('slider');
          await clock.press('End');
          await expect(page.locator('.net-caption')).toHaveText(/Reorg/, { useInnerText: true });
          await expect(page.locator('.net-node-A')).toHaveText(/B3[\s\S]*X/, { useInnerText: true });
          await button(de ? 'Zurück zum vorigen Ereignis' : 'Back to previous event').press('Enter');
          await expect(page.locator('.net-node-A')).toHaveText(/A1/, { useInnerText: true });
          await page.getByRole('button', { name: /Was, wenn A|What if A/ }).click();
          await button('Pause').click();
          await clock.press('End');
          await eventually(async () => assert.deepEqual(await page.locator('.net-compare td').allTextContents(), Array(3).fill(['B3 · X', '≠ A3 · Y']).flat()));
        } else if (id === 'power') {
          await page.getByRole('checkbox').check();
          await expect(page.locator('meter').last()).toHaveAttribute('value', '10');
        } else {
          await page.getByRole('slider').press('Home');
          await expect(page.locator('meter').last()).toHaveAttribute('value', '4');
        }
        await check(`${lang}:${id}:result`);
        await retry(lang === 'de' ? 'Erneut vorhersagen' : 'Predict again');
      } else if (id === 'fee-boost') {
        const proposed = page.locator('.fee-row').first();
        const waiting = page.locator('.fee-row').last();
        await submit(1);
        await expect(proposed.locator('[data-payment=X]')).toHaveCount(1);
        await check(`${lang}:fee-boost:linked`);
        await page.getByRole('checkbox').press('Space');
        await expect(proposed.locator('[data-payment=Y]')).toHaveCount(1);
        await expect(waiting.locator('[data-payment=X]')).toHaveCount(1);
        await page.getByRole('checkbox').press('Space');
        await page.getByRole('button', { name: '5 sat/B', exact: true }).press('Enter');
        await expect(waiting.locator('[data-payment=Y]')).toHaveCount(1);
        await check(`${lang}:fee-boost:low`);
        await retry(lang === 'de' ? 'Erneut vorhersagen' : 'Predict again');
      } else if (id === 'challenge') {
        for (const i of [1, 0, 1, 0]) {
          await eventually(async () => assert.deepEqual(await page.locator('.prediction label b').allTextContents(), ['A', 'B']));
          await submit(i);
        }
        await eventually(async () => assert.equal(await page.locator('code').innerText(), 'BABA'));
        await expect(page.locator('h2')).toHaveText(/4 \/ 4/, { useInnerText: true });
        await check(`${lang}:score`);
        await retry(lang === 'de' ? 'Neue Runde' : 'Play again');
      } else if (id === 'classroom') {
        const input = page.getByRole('textbox');
        for (const invalid of ['XXXX', 'BABAB', 'BA-BA', 'A B A']) {
          await input.fill(invalid);
          await expect(page.locator('form button').first()).toBeDisabled();
        }
        for (const code of ['b a b a', 'AAAA']) {
          await input.fill(code);
          await expect(input).toHaveValue(code.replaceAll(' ', '').toUpperCase());
          await input.press('Enter');
        }
        await eventually(async () => assert.deepEqual(await page.locator('td').allTextContents(), ['1 / 2', '2 / 2', '1 / 2', '2 / 2']));
        await page.locator('form button').last().click();
        await eventually(async () => assert.equal(await page.locator('td').first().textContent(), '1 / 1'));
        await check(`${lang}:tally`);
        await verifyClassroomPrint(page, lang);
        await page.reload();
        await page.getByRole('textbox').waitFor();
        await expect(page.locator('table')).toHaveCount(0);
      }
      await atOnce(async () => assert.equal(await page.evaluate(() => localStorage.length), 0));
    }
    // A standalone visit follows the system. An explicit Panorama choice wins
    // across navigation and language changes, without saving exercise state.
    for (const theme of ['dark', 'light']) {
      await page.emulateMedia({ colorScheme: theme === 'dark' ? 'light' : 'dark' });
      await page.evaluate(theme => localStorage.setItem('proofofwork-light', theme === 'light' ? '1' : '0'), theme);
      for (const id of pages) {
        await page.goto(`${base}${url(lang, id)}`);
        await page.locator('#exercise .btn').first().waitFor();
        await expect(page.locator('html'), `${lang}:${id}`).toHaveAttribute('data-theme', theme);
        await atOnce(async () => assert.equal(await page.evaluate(() => localStorage.length), 1));
      }
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
}
