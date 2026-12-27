// Rules that hold for any page, state, language and window size, checked over all of them.
// Unlike the other acceptance scripts this one names no component: pages, controls and texts come
// from the site itself, so what is added tomorrow is checked tomorrow. The rules live in
// page-rules.page.js; an exception needs a line with a reason in EXCEPTIONS below.
//
//   npm run build:checked && node scripts/invariants.acceptance.mjs [views] [breakpoints] [mining] [presses] [contrast] [moves] [flows]
//
// BASE_URL checks a running site instead of dist/, BROWSER=webkit uses Safari's engine,
// SHARD=1/4 takes every fourth job, ONLY='sweep.*pool' the jobs with that name, OUT=file writes the findings as JSON and always succeeds.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import process from 'node:process';
import { chromium, webkit } from 'playwright';
import { collector, isTouch, LANGUAGES, openPage, PAGES, runJobs, serveBuild, settled, SIZES, visit } from './invariants.helpers.mjs';
import { FLOOR, flows, moves } from './invariants.moves.mjs';

/**
 * Places where a rule does not apply, each with the reason. One that matches nothing any more is a finding.
 * @type {{ rule: string, where?: string, detail?: string, at?: RegExp, why: string }[]}
 */
const EXCEPTIONS = [
  { rule: 'covered', detail: 'hint-help-', why: 'Explain mode catches every tap on purpose: it explains the control instead of pressing it.' },
  { rule: 'covered', where: 'top-bar-menu-nav', detail: 'hint-layer', why: 'The entry with the focus explains itself; the bubble moves on with the next key.' },
  { rule: 'hidden-choices', where: 'double-spend-chips', why: 'The blocks of a chain, not a choice: the picture scrolls in its own box.' },
  { rule: 'cut-label', where: 'tx-name', why: 'A wallet name of up to twenty letters; the row opens the payment with both names.' },
  { rule: 'cut-label', where: 'block-tx-row > small', why: 'A preview of the data; the row opens all of it.' },
  { rule: 'cut-label', where: 'leaderboard-ticker-name', why: 'The name of another miner; the leaderboard behind the strip shows it in full.' },
  { rule: 'cut-label', where: 'pan-success > strong', why: 'The visitor\'s own miner name, up to twenty letters, on the line of the strip after a found block.' },
  { rule: 'first-screen', where: 'next-block-repair-row', why: 'The visitor broke the chain a moment ago: first the broken block, then the way back.' },
  { rule: 'first-screen', at: / guided$/, why: 'With the missions open the task comes first, and its button leads to Mine block.' },
  { rule: 'first-screen', detail: '"Pause"', at: /^320 × 568/, why: 'The hardest challenge shows ten target digits; on the smallest phone they take a line of their own.' },
  { rule: 'hidden-result', at: /^1512 × 860/, why: 'The lane of the third miner ends 44 px below this window. Smaller blocks from 860 px on would show it; that is a decision about the look.' },
  { rule: 'broken-word', where: 'pool-panel-cell-name', why: 'The name of a miner, up to twenty letters without a space; the table shows all of them.' },
  { rule: 'first-screen', at: /^[3-7]\d\d × .* asked/, why: 'In a narrow window the question about counted usage stands above the page until it is answered.' },
  { rule: 'pushed-down', at: /^320 × 568 .* (asked|first)/, why: 'The same question on the smallest phone, where it takes four lines.' },
  { rule: 'covered', detail: 'section.usage-consent', at: / asked: /, why: 'On the other views the question floats over the page until it is answered. It makes way for the control with the focus.' },
  { rule: 'first-screen', where: 'pool-panel-join', why: 'The leaderboard comes first; mining starts in Panorama.' },
  { rule: 'first-screen', at: /\/lessons\/classroom\//, why: 'Step 2 of a lesson plan: the class predicts first.' },
  { rule: 'cut-text', where: 'next-block-hx', why: 'A running hash only has to show its start; the found one is written out in the block.' },
  { rule: 'small-text', where: 'block-display', why: 'The display drawn on the small block; the same count runs in the lane below.' },
  { rule: 'small-text', where: 'pan-screen', at: / first$/, why: 'The welcome card shows a small picture of the block; the block itself is readable in Panorama.' },
  { rule: 'late-moves', where: 'pan-welcome > button.round-button.close-button', why: 'The welcome window says that it is loading and grows once when it has loaded.' },
  { rule: 'block-jumps', where: 'while the changed blocks are mined again', why: 'Each repaired block is a race of its own: the lanes take the place of the next step, then the step after it takes theirs.' },
  { rule: 'name-mismatch', where: 'chain-band-tile-face', why: 'The tile is a small picture of the block. Its name starts with the number written above it.' }
];

const PARTS = { views, breakpoints, mining, presses, contrast,
  moves: (browser, base) => moves(browser, base, { add: found.add, counts, before, only }), flows: (browser, base) => flows(browser, base, { add: found.add, counts, before, only }) };
const parts = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(PARTS);
const engine = process.env.BROWSER === 'webkit' ? webkit : chromium;
const [shard, shards] = (process.env.SHARD ?? '1/1').split('/').map(Number);
const before = process.env.SAVED_BEFORE ?? '9999';
const only = new RegExp(process.env.ONLY ?? '');
const excused = new Set();
const isExcused = ({ rule, where, detail, at }) => {
  const exception = EXCEPTIONS.find(entry => entry.rule === rule && where.includes(entry.where ?? '') && detail.includes(entry.detail ?? '') && (entry.at ?? /./).test(at));
  if (exception) excused.add(exception);
  return Boolean(exception);
};
const found = collector(isExcused);
const counts = { scans: 0, presses: 0, unlocked: 0, pages: 0 };
const seen = new Set();

const scan = async (page, at, only) => {
  counts.scans++;
  const findings = await page.evaluate(only => globalThis.invariants(only), only);
  const open = findings.filter(finding => !isExcused({ ...finding, at }));
  if (!open.length) return;
  // Once more: a page that was still changing is no finding, and what a visitor sees stays.
  await settled(page, 10);
  const again = await page.evaluate(only => globalThis.invariants(only), [...new Set(open.map(({ rule }) => rule))]);
  found.add(open.filter(({ rule, where }) => again.some(finding => finding.rule === rule && finding.where === where)), at);
};

/** All rules but the one about the first screen. */
const layoutRules = page => page.evaluate(() => globalThis.invariants.rules.filter(rule => rule !== 'first-screen'));

// Every page in every language and window size, then with twice the text size. The workbench is
// looked at as a new visitor, before and after the answer about counted usage, with an edited chain,
// and with the missions open.
const LOOKS = [
  .../** @type {const} */ (['first', 'asked', 'play', 'edited', 'guided']).map(visitor => ({ path: '/#/', visitor })),
  ...PAGES.filter(path => path !== '/#/').map(path => ({ path, visitor: /** @type {const} */ ('play') }))
];

function views(browser, base) {
  const titles = new Map();
  /** @type {Map<string, { share: number, at: string }>} */
  const drawings = new Map();
  const jobs = [];
  for (const locale of LANGUAGES) for (const { path, visitor } of LOOKS) for (const touch of [true, false]) {
    const at = `${locale} ${path}${path === '/#/' ? ` ${visitor}` : ''}`;
    jobs.push({ name: `views ${at}`, run: async () => {
      const sizes = SIZES.filter(size => isTouch(size) === touch);
      // A phone that was on its side and stands again.
      if (touch) sizes.push([844, 390], [390, 844]);
      const page = await openPage(browser, { locale, visitor, size: sizes[0], before });
      try {
        await visit(page, base + path);
        for (const [width, height] of sizes) {
          await page.setViewportSize({ width, height });
          await settled(page);
          await scan(page, `${width} × ${height} ${at}`);
          for (const [part, share] of Object.entries(await page.evaluate(() => globalThis.invariants.drawn()))) {
            const first = drawings.get(part);
            if (!first) drawings.set(part, { share, at: `${width} × ${height} ${at}` });
            else if (Math.abs(first.share - share) > 2) found.add([{ rule: 'drawn-differently', where: part, detail: `takes ${share} % of its drawing, but ${first.share} % in ${first.at}` }], `${width} × ${height} ${at}`);
          }
        }
        const links = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map(link => /** @type {HTMLAnchorElement} */ (link)).filter(link => link.origin === location.origin).map(link => link.pathname + link.hash));
        for (const link of links) {
          const target = link.startsWith('/#/') ? link : link.replace(/#.*/, '').replace(/index\.html$/, '');
          // A view without an id opens its current or first entry.
          if (target !== '/' && !target.startsWith('/#/pool/') && !PAGES.some(known => known === target || known.startsWith(`${target}/`))) found.add([{ rule: 'unknown-page', where: target, detail: 'linked from the site, but not in PAGES (invariants.helpers.mjs)' }], path);
        }
        const title = `${locale} ${await page.title()}`;
        if (titles.has(title) && titles.get(title) !== path) found.add([{ rule: 'same-title', where: path, detail: `"${title}" is also the title of ${titles.get(title)}` }], locale);
        titles.set(title, path);
        if (touch) {
          await page.setViewportSize({ width: 390, height: 664 });
          await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
          await settled(page);
          await scan(page, `390 × 664 ${at} with 200 % text`, ['page-width', 'cut-text', 'spill']);
        }
      } finally { await page.context().close(); }
    } });
  }
  return jobs;
}

const STEPS = Array.from({ length: 38 }, (_, index) => 336 + 32 * index);
// Both sides of every breakpoint that styles something on the page: there a layout is tightest.
// German, because its words are longer; the workbench in both languages.
function breakpoints(browser, base) {
  const jobs = [];
  for (const { path, visitor } of LOOKS) for (const locale of path === '/#/' ? LANGUAGES : ['de-DE']) for (const share of path === '/#/' ? [0, 1, 2] : [0]) {
    jobs.push({ name: `breakpoints ${locale} ${path} ${visitor}`, run: async () => {
      const page = await openPage(browser, { locale, visitor, size: [390, 664], before });
      try {
        await visit(page, base + path);
        const edges = await page.evaluate(() => globalThis.invariants.sizes('width'));
        if (path === '/#/' && edges.length < 20) found.add([{ rule: 'runner', where: path, detail: `only ${edges.length} widths come from the breakpoints` }], 'breakpoints');
        // Cards that look at their own width change in between.
        const widths = visitor === 'play' ? [...new Set([...edges, ...STEPS])].sort((a, b) => a - b) : edges;
        const least = new Map();
        for (const width of path === '/#/' ? widths.filter((_, index) => index % 3 === share) : widths) {
          const height = width < 600 ? 664 : width < 1024 ? 1024 : 657; // phone, tablet, laptop
          await page.setViewportSize({ width, height });
          await settled(page);
          await scan(page, `${width} × ${height} ${locale} ${path} ${visitor}`);
          if (visitor === 'play') found.add(await page.evaluate(() => globalThis.invariants.menus()), `${width} × ${height} ${locale} ${path} ${visitor}, a menu open`);
          // The same items in a wider line never need more rows: otherwise a tight layout ends too early.
          for (const [key, line] of Object.entries(await page.evaluate(() => globalThis.invariants.rows()))) {
            const before = least.get(key);
            if (before && line.width >= before.width && line.rows > before.rows) found.add([{ rule: 'wraps-when-wider', where: key.split(' | ')[0], detail: `"${key.split(' | ')[1]}" takes ${line.rows} rows in ${line.width} px, but ${before.rows} in ${before.width} px` }], `${width} × ${height} ${locale} ${path} ${visitor}`);
            if (!before || line.rows < before.rows) least.set(key, line);
          }
        }
      } finally { await page.context().close(); }
    } });
  }
  // Low windows: a phone on its side and a small notebook.
  for (const { path, visitor } of LOOKS.filter(({ path }) => path === '/#/')) for (const locale of LANGUAGES) jobs.push({ name: `heights ${locale} ${visitor}`, run: async () => {
    const page = await openPage(browser, { locale, visitor, size: [1180, 657], before });
    try {
      await visit(page, base + path);
      const heights = await page.evaluate(() => globalThis.invariants.sizes('height'));
      if (heights.length < 2) found.add([{ rule: 'runner', where: path, detail: `only ${heights.length} heights come from the breakpoints` }], 'breakpoints');
      for (const height of heights.filter(height => height <= 1100)) {
        const width = height < 480 ? 844 : 1180;
        await page.setViewportSize({ width, height });
        await settled(page);
        await scan(page, `${width} × ${height} ${locale} ${path} ${visitor}`);
      }
      // Layouts for windows that are low and narrow at once: between their limits nothing fits by chance.
      for (const [width, height] of await page.evaluate(() => globalThis.invariants.corners())) {
        await page.setViewportSize({ width, height });
        await settled(page);
        await scan(page, `${width} × ${height} ${locale} ${path} ${visitor}`);
      }
    } finally { await page.context().close(); }
  } });
  return jobs;
}

// The workbench while a search runs and right after a block was found.
function mining(browser, base) {
  const jobs = [];
  for (const locale of LANGUAGES) for (const touch of [true, false]) {
    const sizes = SIZES.filter(size => isTouch(size) === touch);
    // The hardest challenge: the search is still running after the last scan.
    for (const visitor of /** @type {const} */ (['play', 'guided'])) jobs.push({ name: `mining ${locale} ${visitor} search`, run: async () => {
      const page = await openPage(browser, { locale, visitor, size: sizes[0], zeros: 10, before });
      try {
        await visit(page, `${base}/#/`);
        await startMining(page);
        // Counters have their full width only after a while.
        if (before === '9999') await page.waitForFunction(() => globalThis.invariants.count() >= 100_000);
        for (const [width, height] of sizes) {
          await page.setViewportSize({ width, height });
          await settled(page, 1);
          // With the missions open the task comes first, and the visitor has scrolled to the button.
          await scan(page, `${width} × ${height} ${locale} ${visitor} while mining`, visitor === 'guided' ? await layoutRules(page) : undefined);
          if (visitor === 'guided') continue;
          const { cards, hidden, partly } = await page.evaluate(() => globalThis.invariants.moving());
          const at = `${width} × ${height} ${locale} ${visitor} while mining`;
          if (!cards) found.add([{ rule: 'runner', where: 'mining', detail: 'nothing moves while a search runs' }], at);
          // On a phone one card is enough, on larger windows each one that runs shows a part of it.
          else if (hidden.length === cards || width >= 1024) found.add(hidden.map(where => ({ rule: 'hidden-result', where, detail: 'numbers run here, but all of them are outside the window' })), at);
          // A window of this size has room for all of them.
          if (width >= 1024 && height >= 800) found.add(partly.map(where => ({ rule: 'hidden-result', where, detail: 'some of the numbers that run here are outside the window' })), at);
        }
      } finally { await page.context().close(); }
    } });
    for (const size of sizes) jobs.push({ name: `mining ${locale} ${size} found`, run: async () => {
      const page = await openPage(browser, { locale, size, zeros: 1, before });
      try {
        await visit(page, `${base}/#/`);
        const blocks = () => page.evaluate(() => Math.max(...[...document.querySelectorAll('[data-index]')].map(tile => Number(tile.getAttribute('data-index')))));
        const height = await blocks();
        await startMining(page);
        await page.waitForFunction(height => document.querySelector(`[data-index="${height + 1}"]`), height);
        for (const moment of ['found', 'a moment after']) {
          await scan(page, `${size.join(' × ')} ${locale} ${moment}`);
          await settled(page, 6);
        }
      } finally { await page.context().close(); }
    } });
  }
  return jobs;
}

/** Presses the control that announces the key M (web/DESIGN.md, "Key M"). */
async function startMining(page) {
  const mine = page.locator('[aria-keyshortcuts="M"]:visible').first();
  // Releases before the key M are only replayed: there the button goes by its name.
  if (process.env.SAVED_BEFORE && !await mine.count()) { await page.getByRole('button', { name: /^(Mine block|Mine|Block \S+ finden|Block minen)/ }).first().click(); await settled(page); return; }
  const label = await mine.textContent();
  await mine.click();
  await page.waitForFunction(label => { const mine = document.querySelector('[aria-keyshortcuts="M"]'); return mine?.textContent !== label || mine.matches(':disabled'); }, label);
}

// Both themes through axe: contrast, names, roles. Every choice of a group is looked at while it is
// the chosen one, because only then it has the colors of a chosen one.
const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
function contrast(browser, base) {
  const audit = async (page, at, scope) => {
    counts.scans++;
    found.add(await page.evaluate(async scope => (await globalThis.axe.run(scope ?? document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } })).violations
      .flatMap(({ id, help, nodes }) => nodes.map(({ target, any }) => ({ rule: `axe ${id}`, where: String(target.at(-1)).replace(/:nth-child\(\d+\)|#[\w-]+/g, ''), detail: `${help}. ${any[0]?.message ?? ''}` }))), scope), at);
  };
  return LOOKS.flatMap(({ path, visitor }, index) => /** @type {const} */ (['dark', 'light']).map((theme, turn) => ({ name: `contrast ${path} ${theme}`, run: async () => {
    // Languages and sizes take turns: colors depend on neither.
    const locale = LANGUAGES[(index + turn) % 2], size = SIZES[(index + turn) % 2 ? 1 : 7];
    const page = await openPage(browser, { locale, visitor, theme, size, before });
    try {
      await page.addInitScript({ path: AXE });
      await visit(page, base + path);
      const at = `${size.join(' × ')} ${locale} ${path} ${visitor} ${theme}`;
      await audit(page, at);
      const groups = await page.evaluate(() => globalThis.invariants.choices());
      for (const choice of groups) {
        if (!await page.evaluate(choice => globalThis.invariants.choose(choice), choice)) continue;
        await settled(page);
        await audit(page, `${at}, "${choice.name}" chosen`, `[data-invariants="${choice.group}"]`);
      }
    } finally { await page.context().close(); }
  } })));
}

// Every control a visitor can reach, pressed with the keyboard on a fresh page; then what it opened
// is closed again. Nothing may be lost on the way: the focus, the way back, the layout.
/** @type {[number, number][]} */
const PRESS_SIZES = [[390, 664], [734, 343], [1366, 657]];
/** The least room there is, for the language with the longest words.
 * @type {[number, number]} */
const TIGHTEST = [320, 568];

function presses(browser, base) {
  const jobs = [];
  // The bars around the pages are the same everywhere: one press per window size is enough.
  const pressed = new Set();
  const isNew = (size, visitor, key) => {
    const once = `${size} ${visitor} ${key}`;
    if (pressed.has(once)) return false;
    pressed.add(once);
    return true;
  };
  let turn = 0;
  for (const { path, visitor } of LOOKS) for (const size of path === '/#/' ? [TIGHTEST, ...PRESS_SIZES] : [PRESS_SIZES[0], PRESS_SIZES.at(-1)]) {
    // The two languages take turns; the views above look at both everywhere.
    const locale = size === TIGHTEST ? 'de-DE' : LANGUAGES[turn++ % LANGUAGES.length];
    const at = `${size.join(' × ')} ${locale} ${path} ${visitor}`;
    // One page presses every fourth control: the parts run side by side.
    const shares = path === '/#/' ? 4 : 1;
    for (let share = 0; share < shares; share++) jobs.push({ name: `presses ${at}`, run: async () => {
      const fresh = async () => {
        const page = await openPage(browser, { locale, size, visitor, before });
        counts.pages++;
        page.on('pageerror', crash);
        await visit(page, base + path);
        return page;
      };
      const crash = error => found.add([{ rule: 'page-error', where: path, detail: error.message.slice(0, 200) }], at);
      let page = await fresh();
      try {
        const keys = await page.evaluate(() => globalThis.invariants.controls().map(({ key }) => key));
        if (keys.length < 5 && path.startsWith('/#/')) found.add([{ rule: 'runner', where: path, detail: `only ${keys.length} controls` }], at);
        const exercise = share === 0 && await page.locator('main :is(button, fieldset):disabled').count() > 0;
        let clean = await page.evaluate(() => globalThis.invariants.look());
        for (const key of keys.filter((_, index) => index % shares === share)) {
          if (!isNew(size, visitor, key)) continue;
          const url = page.url();
          await press(page, key, `${at}: ${key}`);
          if (page.url() !== url) { await page.goBack(); await settled(page, 6); }
          // What did not go back by itself needs a new page.
          if (await page.evaluate(() => globalThis.invariants.look()) !== clean) {
            await page.context().close();
            page = await fresh();
            clean = await page.evaluate(() => globalThis.invariants.look());
          }
        }
        if (!exercise) return;
        // An exercise unlocks one step after the other: every question gets an answer, then each
        // control that was not there before is pressed, until nothing new comes.
        await page.context().close();
        page = await fresh();
        await page.evaluate(() => globalThis.invariants.answer());
        for (const field of await page.locator('main :is(textarea, input[type="text"]):visible').all()) if (!await field.inputValue()) await field.fill('because');
        await settled(page);
        const known = new Set(keys), url = page.url();
        for (let step = 0; step < 20 && page.url() === url; step++) {
          const next = (await page.evaluate(() => globalThis.invariants.controls().map(({ key }) => key))).find(key => !known.has(key));
          if (!next) break;
          known.add(next);
          counts.unlocked++;
          await press(page, next, `${at}, answered: ${next}`);
        }
      } finally { await page.context().close(); }
    } });
  }
  return jobs;
}

/** Presses one control with Enter, looks at the result and closes what it opened. */
async function press(page, key, at) {
  const control = await page.evaluate(key => globalThis.invariants.reach(key), key);
  // Fields are typed into, not pressed; a link that leaves the app is somebody else's page.
  if (!control || control.field || control.leaves) return;
  const report = (rule, detail) => found.add([{ rule, where: key.split(' | ')[0], detail }], at);
  const label = `"${key.split(' | ')[1]}"`;
  counts.presses++;
  await page.evaluate(() => { globalThis.invariants.measure(); });
  await page.keyboard.press('Enter');
  await settled(page);
  for (const { where, text, from, to } of await page.evaluate(() => globalThis.invariants.resized())) {
    found.add([{ rule: 'control-grows', where, detail: `the frame of "${text}" takes ${to} px instead of ${from} px after a press on ${label}` }], at);
  }
  // A view that loads on demand takes the focus when it is there: give it a second.
  await page.waitForFunction(() => { const { focus } = globalThis.invariants.state(''); return !focus.lost && focus.visible; }, null, { timeout: 1000 }).catch(() => {});
  // On a busy machine the answer to a press can take longer than a quiet moment.
  if (control.expanded !== null) await page.waitForFunction(([key, expanded, look]) => { const now = globalThis.invariants.state(key); return now.expanded !== expanded || now.look !== look; }, [key, control.expanded, control.look], { timeout: 1000 }).catch(() => {});
  const after = await page.evaluate(key => globalThis.invariants.state(key), key);
  if (after.focus.lost) report('focus-lost', `Enter on ${label} leaves the keyboard focus nowhere`);
  else if (!after.focus.visible) report('focus-hidden', `Enter on ${label} puts the focus on ${after.focus.where}, which nobody sees`);
  else if (after.modal && !after.focus.modal) report('focus-behind', `${label} opens a dialog, but the focus stays behind it on ${after.focus.where}`);
  if (after.focus.destructive && !control.destructive) report('focus-danger', `${label} puts the focus on ${after.focus.where}, which deletes something`);
  if (control.expanded !== null && after.expanded === control.expanded && after.look === control.look) report('dead-toggle', `${label} says it opens or closes something, but nothing changes`);
  // The same picture needs one scan, whichever control led to it.
  // What a press opens may push the main action down; the views above look at the first screen.
  if (!seen.has(`${after.size} ${after.scene}`)) { seen.add(`${after.size} ${after.scene}`); await scan(page, at, await layoutRules(page)); }
  if (after.url !== control.url) {
    if (!after.heading && after.scroll > 0) report('starts-below', `${label} opens a page at ${Math.round(after.scroll)} px, below its heading`);
    return;
  }
  if (!after.modal && !(after.expanded === 'true' && control.expanded !== 'true')) return;
  // Escape closes it: the first one may close a hint bubble on top.
  let closed = after;
  let late = !after.modal;
  for (let left = 2; left && (closed.modal || closed.expanded === 'true'); left--) {
    await page.keyboard.press('Escape');
    await settled(page);
    await page.waitForFunction(() => !globalThis.invariants.state('').focus.lost, null, { timeout: 1000 }).catch(() => {});
    closed = await page.evaluate(key => globalThis.invariants.state(key), key);
    // A dialog that loads on demand can come after the first Escape. It gets its own two.
    if (closed.modal && late) { late = false; left = 3; }
  }
  if (closed.modal && !control.modal) report('escape', `Escape does not close what ${label} opened`);
  if (closed.focus.lost) report('focus-lost', `closing what ${label} opened leaves the keyboard focus nowhere`);
}

// The notice about counted usage only comes in a build with a token, and then it lies over the page.
if (!process.env.BASE_URL) {
  const assets = new URL('../dist/assets/', import.meta.url);
  if (!readdirSync(assets).some(file => file.endsWith('.js') && /['"`]phc_\w+['"`]/.test(readFileSync(new URL(file, assets), 'utf8')))) throw new Error('This build never shows the usage notice. Build with: npm run build:checked');
}
const site = process.env.BASE_URL ? { base: process.env.BASE_URL, close: async () => {} } : await serveBuild();
const browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {});
const started = Date.now();
try {
  const jobs = parts.flatMap(part => PARTS[part](browser, site.base)).filter(({ name, survey }, index) => survey || (index % shards === shard - 1 && only.test(name)));
  await runJobs(jobs, found, Number(process.env.WORKERS ?? Math.max(2, Math.min(8, availableParallelism() - 1))));
} finally {
  await browser.close();
  await site.close();
}

// A check that found too little to look at has not checked: that is a finding, not a success.
// Shards do not get equal parts of everything: there half of an equal part is enough.
const share = shards > 1 ? shards * 2 : 1;
if (!process.env.ONLY) for (const part of parts) for (const [what, least] of Object.entries(FLOOR[part] ?? {})) {
  if ((counts[what] ?? 0) * share < least) found.add([{ rule: 'runner', where: `${part}: ${what}`, detail: `only ${counts[what] ?? 0}, expected at least ${Math.ceil(least / share)}` }], part);
}
const findings = found.list();
// Everything ran on today's app: an exception nobody needs any more goes.
if (shards === 1 && parts.length === Object.keys(PARTS).length && !process.env.BASE_URL && engine === chromium) {
  for (const { rule, where = '', detail = '', why } of EXCEPTIONS.filter(entry => !excused.has(entry))) findings.push({ rule: 'unused-exception', where: `${rule} ${where}${detail}`, detail: `matches nothing: "${why}"`, times: 1, at: ['EXCEPTIONS'] });
}
console.log(`${Object.entries(counts).filter(([, n]) => n).map(([what, n]) => `${n} ${what}`).join(', ')} in ${Math.round((Date.now() - started) / 1000)} s`);
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(findings, null, 1));
for (const { rule, where, detail, times, at } of findings) console.log(`${rule}: ${where}\n    ${detail}\n    ${times} ×, for example ${at.slice(0, 2).join('; ')}`);
if (findings.length && !process.env.OUT) process.exitCode = 1;
