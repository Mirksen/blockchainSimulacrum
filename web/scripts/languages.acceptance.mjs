import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { pages, url } from '../src/lessons/catalog.js';
import { CHAIN_EXPERIMENTS, MISSIONS } from '../src/lib/missions.js';
import { atOnce, eventually, expect, openPage } from './workbench.helpers.mjs';
import { mockLeaderboard } from './leaderboard-growth.acceptance.mjs';

// Exercise a real switch, not two independent screenshots. The locale of the
// browser stays English for both passes so implicit number formatting is visible.
const variants = [
  ['start', '.start-choice-heading'], ['page-challenge', '.challenge-sheet'],
  ...[...MISSIONS.filter(m => m.view === 'basics').map(m => m.id), 'bridge'].map(id => [`basics/${id}`, '.basics-stepper']),
  ['hash-lab', '#text-hash-input'], ...CHAIN_EXPERIMENTS.map(id => [`chain-lab/${id}`, '.chain-lab']),
  ['pool', '.pool-panel'], ['pool/Miner-42', '.miner-profile']
];
const errors = new Set();
const tested = new Set();
const server = await preview({ preview: { host: '127.0.0.1', port: 4193 } });
const base = server.resolvedUrls.local[0];
let browser;

async function check(page, view, lang, theme, width) {
  const id = `${width}/${theme}/${lang}/${view}`;
  await page.locator(`html[lang=${lang}]`).waitFor();
  if (view === 'privacy') await eventually(async () => assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), theme));
  else await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await page.evaluate(() => document.fonts.ready);
  const issues = await page.evaluate(lang => {
    const issues = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('horizontal page scroll');
    const headings = document.querySelectorAll('h1');
    if (headings.length !== 1 || !headings[0].textContent.trim()) issues.push('expected one primary heading');
    for (const element of document.querySelectorAll('[aria-labelledby], [aria-describedby], [aria-controls]')) {
      for (const attribute of ['aria-labelledby', 'aria-describedby', 'aria-controls']) {
        for (const ref of (element.getAttribute(attribute) || '').split(/\s+/)) {
          if (ref && !document.getElementById(ref)) issues.push(`${attribute} refers to missing #${ref}`);
        }
      }
    }
    const opposite = lang === 'de'
      ? /\b(the|you|your|yourself|this|that|each|will be|does|waiting for|learn|click|try again|failed|not yet|empty|choose|reward only|leading zeros|settings|leaderboard|transactions|switches|attempts|public key)\b/i
      : /\b(der|das|deine?|wähle|diese[rs]?|wird|jetzt|nächste|Grundlagen|Bestenliste|Kette|Zahlungen|Blöcke|Schwierigkeit|Einstellungen)\b/i;
    function inspect(text) {
      if (text && (opposite.test(text) || /\{\w+\}|\bundefined\b|\[object Object\]/.test(text))) issues.push(text.trim().slice(0, 130));
    }
    for (const element of document.querySelectorAll('body *')) {
      if (element.closest('[lang]:not(html), [aria-hidden=true], script, style, code, textarea, video')) continue;
      if (!element.getClientRects().length) continue;
      if (element.matches('.repeat-toggle') && !/\bAuto\b/i.test(element.getAttribute('aria-label') || '')) {
        issues.push('Keep the visible word Auto in the toggle name');
      }
      for (const attr of ['aria-label', 'aria-description', 'aria-valuetext', 'title', 'placeholder', 'data-hint', 'data-hint-title', 'alt']) inspect(element.getAttribute(attr));
      for (const node of element.childNodes) if (node.nodeType === Node.TEXT_NODE) inspect(node.textContent);
      if (element.matches('.mission-rail-bar-txt') && innerWidth < 500 && (element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > 44)) issues.push(`clipped mission progress: ${element.innerText}`);
      if (element.matches('button, a, h1, h2, h3, label, summary, legend, .top-bar, [role=dialog], dialog') && element.clientWidth > 5 && element.scrollWidth > element.clientWidth + 2 && getComputedStyle(element).textOverflow !== 'ellipsis') {
        issues.push(`overflow ${element.className || element.tagName}: ${element.scrollWidth}/${element.clientWidth} ${element.innerText?.slice(0, 45)}`);
      }
    }
    // A narrow table may break between words, never inside one.
    const range = document.createRange();
    for (const element of document.querySelectorAll('th, td button')) {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) for (const word of /** @type {Text} */ (walker.currentNode).data.matchAll(/[\p{L}\d]+/gu)) {
        range.setStart(walker.currentNode, word.index);
        range.setEnd(walker.currentNode, word.index + word[0].length);
        if (new Set([...range.getClientRects()].map(box => Math.round(box.top))).size > 1) issues.push(`broken word in a table: ${word[0]}`);
      }
    }
    return [...new Set(issues)];
  }, lang);
  for (const issue of issues) errors.add(`${id} ${issue}`);
  tested.add(id);
  if (tested.size % 40 === 0) console.log(`${tested.size}: ${id}`);
}

async function run(width, theme) {
  const page = await openPage(browser, 'first', { viewport: { width, height: width < 600 ? 844 : 960 }, colorScheme: theme, reducedMotion: 'reduce', locale: 'en-US' });
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.add(`${page.url()} ${error.message}`));
  await page.addInitScript(light => localStorage.setItem('proofofwork-light', light ? '1' : '0'), theme === 'light');
  const audit = (view, lang) => check(page, view, lang, theme, width);
  const toggle = async (target, scope = '.top-bar') => {
    await page.locator(`${scope} .language-switch`).click();
    await page.locator(`html[lang=${target}]`).waitFor();
  };
  const both = async (view, scope) => {
    await audit(view, 'en');
    await toggle('de', scope);
    await audit(view, 'de');
    await toggle('en', scope);
  };
  try {
    await page.goto(base);
    const name = page.locator('.pan-welcome .miner-name-input');
    await name.fill('Miner-42');
    await both('welcome', '.pan-welcome');
    await expect(name).toHaveValue('Miner-42');
    await page.locator('.welcome-options input').check();
    await page.locator('.pan-welcome .pan-x').click();
    await both('panorama');
    for (const lang of ['en', 'de']) {
      if (lang === 'de') await toggle('de');
      await page.locator('.chain-band-tile-face').first().click();
      const inspector = page.locator('.pan-inspector');
      await inspector.waitFor();
      await expect(inspector.locator('.selected-block-details')).toHaveCount(0);
      await inspector.locator('.header-bytes-field').last().waitFor();
      await expect(inspector.locator('.header-bytes-field[data-hint]')).toHaveCount(6);
      await eventually(async () => assert.deepEqual(await inspector.locator('.selected-block-facts, .block-tx, .selected-block-header').evaluateAll(nodes => nodes.map(n => n.className)),
        ['selected-block-facts', 'block-tx', 'selected-block-header']));
      await expect(inspector.locator('.selected-block-facts [data-hint]')).toHaveCount(3);
      await eventually(async () => assert.equal(await inspector.locator('.block-tx-list').evaluate(list => list.scrollHeight <= list.clientHeight + 1), true));
      if (width > 600) {
        const heading = inspector.locator('.selected-block-header h3');
        const sum = inspector.locator('.header-bytes-sum');
        const before = await sum.evaluate(el => getComputedStyle(el).color);
        await heading.hover();
        await page.getByRole('tooltip').getByText(await heading.getAttribute('data-hint'), { exact: true }).waitFor();
        await expect(sum).toHaveText(/4 \+ 32 \+ 32 \+ 4 \+ 4 \+ 4 = 80/, { useInnerText: true });
        await eventually(async () => assert.notEqual(await sum.evaluate(el => getComputedStyle(el).color), before));
        const fields = await inspector.locator('.header-bytes-field').all();
        await fields[0].press('Tab');
        await page.getByRole('tooltip').getByText(await fields[1].getAttribute('data-hint'), { exact: true }).waitFor();
        // Scrolling dismisses hints. Bring the taller table into view before
        // moving the pointer so an automatic scroll cannot cancel the hover.
        await page.mouse.move(1, 1);
        await inspector.locator('.header-bytes-fields').scrollIntoViewIfNeeded();
        for (const field of fields) {
          await field.locator('code').hover();
          await page.getByRole('tooltip').getByText(await field.getAttribute('data-hint'), { exact: true }).waitFor();
        }
      }
      await audit('panorama-block', lang);
      await page.locator('.pan-inspector .pan-x').click();
    }
    await toggle('en');
    await page.locator('.wb-network').click();
    await page.locator('.net-desk').waitFor();
    await both('network', '.net-desk');
    await page.locator('.net-dismiss').click();
    await page.locator('.pan-tools').getByRole('button', { name: 'Settings', exact: true }).click();
    await page.locator('.settings-dialog').waitFor();
    await both('settings', '.settings-dialog');
    await page.locator('.settings-dialog-close').click();
    await page.evaluate(() => {
      localStorage.setItem('proofofwork-step-by-step', '1');
      localStorage.setItem('proofofwork-start', 'play');
    });
    await page.reload();
    await page.locator('.wb-grid').waitFor();
    await both('simulator');
    // Real local demo, with the live pool blocked. The immutable transaction
    // bytes and the draft reappear in the other language without a reload.
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Lower difficulty' }).click();
    await page.getByRole('button', { name: 'Start demo', exact: true }).click();
    await page.locator('.mempool-card-open').first().waitFor();
    const ids = () => page.locator('.mempool-card-tx[data-txid]').evaluateAll(items => items.map(item => item.dataset.txid));
    const pending = await eventually(async () => {
      const pending = await ids();
      assert.ok(pending.length);
      return pending;
    });
    for (const lang of ['en', 'de']) {
      if (lang === 'de') await toggle('de');
      await audit('payments', lang);
      await eventually(async () => assert.deepEqual(await ids(), pending));
      for (const [view, selector] of [['wallet', '.wallets-card-row'], ['transaction', '.mempool-card-open']]) {
        await page.locator(selector).first().click();
        await page.locator('.details-modal').waitFor();
        await audit(view, lang);
        await page.locator('.details-modal-close').click();
      }
    }
    await toggle('en');
    await page.getByRole('button', { name: 'New transaction', exact: true }).click();
    const form = page.locator('.mempool-card-form');
    await form.locator('input[inputmode=decimal]').fill('0.25');
    await form.locator('.mempool-card-ref input').fill('Test 123');
    await form.locator('[type=submit]').click();
    await audit('draft-error', 'en');
    await toggle('de');
    await expect(form.locator('input[inputmode=decimal]')).toHaveValue('0,25');
    await expect(form.locator('.mempool-card-ref input')).toHaveValue('Test 123');
    await audit('draft-error', 'de');
    await toggle('en');
    await form.getByText('Cancel').click();
    for (const [view, selector] of variants) {
      await page.goto(`${base}#/${view}`);
      await page.locator(selector).first().waitFor({ state: 'attached' });
      if (view === 'hash-lab') await page.fill('#text-hash-input', 'Alice → Bob {n}');
      await both(view);
      if (view === 'page-challenge') {
        await page.locator('.challenge-choices input').nth(1).check();
        await page.locator('.challenge-actions .hint-wrap button').click();
        await page.locator('.challenge-comparison').waitFor();
        await both('challenge-result');
      }
      if (view === 'hash-lab') {
        await eventually(async () => assert.equal(await page.inputValue('#text-hash-input'), 'Alice → Bob {n}'));
        await page.getByRole('button', { name: 'Block header', exact: true }).click();
        await page.fill('#hash-lab-nonce', '-1');
        await both('header-error');
        await eventually(async () => assert.equal(await page.inputValue('#hash-lab-nonce'), '-1'));
      }
    }
    for (const experiment of ['fork', 'nodes']) {
      await page.goto(`${base}#/chain-lab/${experiment}`);
      for (const lang of ['en', 'de']) {
        if (lang === 'de') await toggle('de');
        const panel = experiment === 'fork' ? '.fork-experiment' : '.node-views';
        await page.locator(`${panel} .lab-block:visible`).first().click();
        await page.locator('.lab-block-facts').waitFor();
        await audit(`${experiment}-block`, lang);
        await page.locator('.pan-inspector .pan-x').click();
      }
      await toggle('en');
    }
    const fixture = await mockLeaderboard(page);
    await page.goto(`${base}#/pool`);
    const history = page.getByRole('region', { name: 'Finished rounds' });
    await history.waitFor();
    await both('history');
    await history.getByRole('link', { name: fixture.name }).click();
    await page.locator('.miner-profile-stats').waitFor();
    await page.getByRole('button', { name: 'Verify the block of round 900001' }).click();
    await page.getByText('Check failed. The hash is different, or the block is not tied to this name and round.').waitFor();
    await both('profile-proof');
    await page.evaluate(() => {
      localStorage.setItem('proofofwork-rail-collapsed', '0');
      localStorage.setItem('proofofwork-start', 'new');
      localStorage.removeItem('proofofwork-missions');
      localStorage.removeItem('proofofwork-tour-seen');
    });
    await page.goto(base);
    await page.reload();
    await page.locator('.workbench-tour').waitFor();
    await both('tour');
    await page.keyboard.press('Escape');
    await page.locator('.workbench-tour').waitFor({ state: 'hidden' });
    const prediction = page.locator('.mission-question:visible button').first();
    await prediction.click();
    const progress = () => page.evaluate(() => localStorage.getItem('proofofwork-missions'));
    // Predictions live in memory until review; completed work is persisted.
    await expect(prediction).toHaveAttribute('aria-pressed', 'true');
    const saved = await progress();
    await both('missions');
    await atOnce(async () => assert.equal(await progress(), saved));
    await expect(prediction).toHaveAttribute('aria-pressed', 'true');
    for (const lesson of pages) {
      await page.goto(new URL(url('en', lesson), base).href);
      await page.locator('#exercise .btn').first().waitFor();
      const choice = page.locator('.prediction input').first();
      if (await choice.count()) await choice.check();
      for (const lang of ['en', 'de']) {
        if (lang === 'de') await page.locator('header a[lang=de]').click();
        await audit(`lesson/${lesson}`, lang);
        await eventually(async () => assert.equal(new URL(page.url()).pathname, url(lang, lesson)));
        if (await choice.count()) await expect(choice).toBeChecked();
      }
    }
    await page.goto(`${base}privacy.html#${theme}`);
    await audit('privacy', 'en');
    await page.getByRole('link', { name: 'Deutsch' }).click();
    await audit('privacy', 'de');
    await eventually(async () => assert.equal(new URL(page.url()).hash, `#${theme}`));
  } catch (error) {
    errors.add(`${width}/${theme} ${page.url()} ${error.message}`);
  } finally { await page.close(); }
}

try {
  browser = await chromium.launch({ channel: 'chrome' });
  for (const theme of ['dark', 'light']) await Promise.all([1440, 390].map(width => run(width, theme)));
} finally { await browser?.close(); await server.close(); }
console.log(`Checked ${tested.size} localized views.`);
for (const error of errors) console.error(error);
assert.equal(errors.size, 0, 'Language or layout problems');
