// The parts `moves` and `flows` of the invariant checks: what must hold while somebody uses the page. Pointer,
// Tab and arrow keys, a finger, Back, a new window size, parts that arrive late or never, and one
// block from the first search to the repair. The rules that run in the page are in moves.page.js.
//
// Nothing here names a component. A survey visits every page and lists its controls; then every
// kind of control is used once, on the first page that has it. So a new control, menu or dialog
// is covered on the day it ships. What loads on demand always arrives late: it is held back
// until the page has drawn without it.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MISSIONS, STORAGE_KEY } from '../src/lib/missions.js';
import { START_KEY } from '../src/lib/startChoice.js';
import { RAIL_KEY, SHORTCUT_KEY } from '../src/lib/storedFlags.js';
import { TOUR_KEY } from '../src/lib/tour.js';
import { HTML_PAGES, isTouch, LANGUAGES, openPage, PAGES } from './invariants.helpers.mjs';
import { progressBefore } from './workbench.helpers.mjs';

/** @type {[number, number]} */
const DESK = [1366, 657];
// Here a panel fits below its button. In the low window it lies elsewhere, and the pointer does something else.
/** @type {[number, number]} */
const HIGH = [1512, 860];
/** @type {[number, number]} */
const PHONE = [390, 664];
// One window on each side of every breakpoint (web/DESIGN.md, "Screen sizes").
/** @type {[number, number][]} */
const WIDTHS = [[1194, 834], [1024, 768], [900, 700], [734, 343], [390, 664]];
// Less than this means that a rule lost its subjects, not that the app has no faults.
export const FLOOR = {
  presses: { presses: 400, unlocked: 16 },
  moves: { pages: 60, controls: 250, hovers: 60, presses: 100, stops: 600, explained: 60, late: 60, resizes: 30 },
  flows: { guided: 20, stopsLate: 6, blocks: 12, themed: 10, shortcuts: 4, lost: 6 }
};
const GERMAN = Object.assign({}, ...readdirSync(new URL('../src/i18n/de/', import.meta.url)).map(file => JSON.parse(readFileSync(new URL(`../src/i18n/de/${file}`, import.meta.url), 'utf8'))));
// Somebody who has answered the notices that lie over the first page.
const SETTLED = { 'pow.analytics.enabled': 'false', 'proofofwork-panorama-intro': 'hide', [TOUR_KEY]: '1' };
const PART = /\/assets\/[^/]+\.(?:js|css)$/;
const FENCE = '/no-part-of-the-page';

/** @typedef {(rule: string, where: string, detail: string) => void} Report */
/** @typedef {MovesControl} Control */

function parts(browser, base, { add, counts, before, only }) {
  const webkit = browser.browserType().name() === 'webkit';
  const TAB = webkit ? 'Alt+Tab' : 'Tab';
  const count = (what, n = 1) => { counts[what] = (counts[what] ?? 0) + n; };
  const place = key => key.split(' | ')[0];
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];

  // What the documents name themselves is there from the start; everything else loads on demand.
  const eager = Promise.all(['', ...HTML_PAGES].map(async path => (await (await fetch(`${base}/${path}`)).text()).match(/\/assets\/[\w./-]+\.(?:js|css)/g) ?? [])).then(lists => new Set(lists.flat()));
  /** @type {WeakMap<import('playwright').Page, { report: Report, loading: number, held: { name: string, go: () => void }[], late: boolean, lost: boolean, quiet: boolean }>} */
  const states = new WeakMap();

  /**
   * A page with the rules of this part; a crash of the app is a finding.
   * @param {string} at
   * @param {Parameters<typeof openPage>[1] & { storage?: Record<string, string> }} [look]
   */
  async function open(at, { storage = {}, ...look } = {}) {
    const page = await openPage(browser, { before, ...look });
    const state = { report: (rule, where, detail) => add([{ rule, where, detail }], at), loading: 0, held: [], late: true, lost: false, quiet: true };
    states.set(page, state);
    const counted = request => (request.url().endsWith(FENCE) ? 0 : 1);
    page.on('request', request => { state.loading += counted(request); });
    page.on('requestfinished', request => { state.loading -= counted(request); });
    page.on('requestfailed', request => { state.loading -= counted(request); });
    page.on('pageerror', error => state.report('page-error', 'page', error.message.slice(0, 200)));
    await page.context().route(PART, async route => {
      const name = new URL(route.request().url()).pathname;
      // A worker brings results, not a part of the page.
      if ((await eager).has(name) || name.includes('.worker-')) return route.continue();
      if (state.lost) return route.fulfill({ status: 404, body: '' });
      if (!state.late) return route.continue();
      state.held.push({ name, go: () => { void route.continue(); } });
    });
    await page.context().route(`**${FENCE}`, route => route.fulfill({ status: 204 }));
    await page.addInitScript(storage => {
      if (sessionStorage.getItem('moved')) return;
      sessionStorage.setItem('moved', '1');
      for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
    }, storage);
    await page.addInitScript({ path: fileURLToPath(new URL('./moves.page.js', import.meta.url)) });
    count('pages');
    return page;
  }

  // Waits until the page has drawn everything but the parts that are held back.
  async function drawn(page, frames = 2) {
    const state = states.get(page), until = Date.now() + 10_000;
    do {
      while (state.loading > state.held.length && Date.now() < until) await new Promise(resolve => { setTimeout(resolve, 5); });
      state.quiet = await page.evaluate(frames => globalThis.moves.quiet(frames), frames);
      // On a busy machine the page has asked for a part and nobody here knows: what it asks for now comes after that.
      await page.evaluate(fence => fetch(fence).catch(() => {}), FENCE);
    } while (state.loading > state.held.length && Date.now() < until);
  }
  // Lets the late parts arrive, wave by wave. What somebody already sees on a page that opens stays where
  // it is then. A press may move the page once: at once, or when its part is there, but not both.
  async function rest(page, frames = 2, does = '', pressed = '') {
    const { held, report } = states.get(page);
    await drawn(page, frames);
    const watched = does && (!pressed || (held.length > 0 && await page.evaluate(() => globalThis.moves.displaced()) !== null));
    while (held.length) {
      count('late', held.length);
      if (watched) await page.evaluate(pressed => globalThis.moves.snapshot(pressed), Boolean(pressed));
      const parts = held.splice(0);
      const size = await page.evaluate(() => globalThis.moves.size());
      for (const { go } of parts) go();
      await drawn(page, frames);
      // React shows a part up to a third of a second after it has loaded: a dialog without anything in its
      // place until then, everything else instead of its placeholder.
      if (pressed && await page.evaluate(size => globalThis.moves.grows(size), size)) await drawn(page, frames);
      if (!held.length && await page.evaluate(() => globalThis.moves.placeholder())) {
        await page.waitForFunction(() => !globalThis.moves.placeholder(), null, { timeout: 2000 }).catch(() => {});
        await drawn(page, frames);
      }
      const moved = watched && await page.evaluate(() => globalThis.moves.displaced());
      if (!moved) continue;
      const names = [...new Set(parts.map(({ name }) => name.replace(/^.*\/|-[\w-]{8}\.\w+$/g, '')))];
      report('late-moves', moved.where, `${moved.detail} when ${names.slice(0, 4).join(', ')} arrives late${pressed ? `; the press on "${pressed}" had already moved the page` : ''}`);
    }
  }
  // Old states of the app have no h1: any heading shows that the content is there.
  async function arrive(page, url = '') {
    // Another hash of the same page is no new visit.
    if (url && !await page.goto(url, { waitUntil: 'domcontentloaded' })) await page.reload({ waitUntil: 'domcontentloaded' });
    await rest(page, 2, 'opens');
    await page.waitForFunction(() => [...document.querySelectorAll('h1, h2')].some(heading => heading.textContent) && !document.querySelector('[aria-busy="true"]'));
    await rest(page, 3, 'opens');
  }
  // Opens a view with another one before it, so that Back has a place to go.
  async function begin(at, path, look) {
    const page = await open(at, look);
    if (!path.startsWith('/#/')) await arrive(page, base + path);
    else {
      await page.goto(`${base}${path === '/#/start' ? '/#/pool' : '/#/start'}`, { waitUntil: 'domcontentloaded' });
      await page.evaluate(path => { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); }, path);
      await arrive(page);
    }
    return page;
  }
  const find = async (page, key) => (await page.evaluate(() => globalThis.moves.controls())).find(control => control.key === key);

  // Rests the pointer on a control: it stays where it is, and its bubble explains without being in the way.
  async function hover(page, control, kinds) {
    const { report } = states.get(page);
    const aim = await page.evaluate(id => globalThis.moves.aim(id), control.id);
    if (!aim?.free) return;
    count('hovers');
    const onto = async aim => {
      await page.mouse.move(aim.x, aim.y);
      return page.evaluate(([id, box, panel]) => globalThis.moves.pointed(id, box, panel), /** @type {const} */ ([control.id, aim.box, aim.panel]));
    };
    let now = await onto(aim);
    if (now.moved || now.grown) {
      // Once more from a neutral place: what moves twice, and goes back when the pointer leaves, moves because
      // of the pointer. Something that runs moves by itself.
      const neutral = async () => { await page.mouse.move(1, 1); await rest(page, 6); return page.evaluate(id => globalThis.moves.aim(id), control.id); };
      const again = await neutral();
      if (!again) return;
      now = await onto(again);
      if (now.moved || now.grown) {
        const back = await neutral();
        if (!back || back.panel !== again.panel || Math.abs(again.box.left - back.box.left) + Math.abs(again.box.top - back.box.top) > 1) return;
        if (now.moved) report('hover-moves', place(control.key), `"${control.label}" moves under the pointer by ${now.moved} px`);
        else report('hover-moves', place(control.key), `the panel around "${control.label}" changes its height by ${now.grown} px under the pointer`);
        now = await onto(back);
      }
    }
    for (const bubble of now.bubbles) {
      for (const [rule, detail] of bubble.faults) report(rule, bubble.target, `the bubble of "${control.label}" ${detail}`);
      const kind = `${bubble.where} ${bubble.side} ${bubble.beyond}`;
      if (kinds.has(kind)) continue;
      kinds.add(kind);
      const stays = async () => (await page.evaluate(() => globalThis.moves.bubbles())).some(({ where, target }) => where === bubble.where && target === bubble.target);
      // What fails twice in a row fails: once may be a busy machine.
      const twice = async step => { for (let turn = 0; turn < 2; turn++) if (await step()) return; else await onto(aim); return true; };
      // The pointer may move onto the bubble to read it, and Escape closes it. It does not rest in a gap: there a
      // bubble may wait for it a moment only, and how long this machine takes says nothing about the page.
      const way = await page.evaluate(([id, bubble]) => globalThis.moves.way(id, bubble), [control.id, bubble.id]);
      // In front of a dialog no pointer reaches it.
      if (!bubble.beyond && await twice(async () => { for (const [x, y] of way) await page.mouse.move(x, y); await page.evaluate(() => globalThis.moves.frames(3)); return stays(); })) {
        report('bubble-flees', bubble.where, `the bubble of "${control.label}" closes when the pointer moves onto it${way.length > 1 ? ', across a gap' : ''}`);
      }
      // In a dialog Escape closes the dialog too.
      if (control.page && !control.dialog && await twice(async () => { await page.keyboard.press('Escape'); await page.evaluate(() => globalThis.moves.frames(3)); return !await stays(); })) {
        report('bubble-stays', bubble.where, `Escape does not close the bubble of "${control.label}"`);
      }
    }
  }

  // A pointer that rests after a click opens no bubble for what slid under it.
  async function rests(page, control, aim) {
    const under = await page.evaluate(([x, y]) => globalThis.moves.under(x, y), [aim.x, aim.y]);
    if (!under.hint || await page.evaluate(([outer, inner]) => globalThis.moves.contains(outer, inner), [control.id, under.id])) return;
    const bubble = await page.evaluate(([x, y]) => globalThis.moves.uninvited(x, y), [aim.x, aim.y]);
    if (bubble) states.get(page).report('bubble-uninvited', place(control.key), `after a click on "${control.label}" the resting pointer opens the bubble of "${bubble}"`);
  }

  // A finger cannot rest on a control: the explain mode shows what a pointer would find.
  async function explain(page, keys) {
    const { report } = states.get(page);
    const toggle = await page.evaluate(() => globalThis.moves.explainer());
    // The switch belongs to the page. A dialog in front of it repeats controls of the page.
    if (!toggle && await page.evaluate(() => globalThis.moves.modal())) return;
    if (!toggle) { report('touch-unexplained', 'body', `${keys.length} explanations, and no way to open them with a finger`); return; }
    if (!await press(page, toggle, false)) return;
    for (const key of keys) {
      const hint = (await page.evaluate(() => globalThis.moves.hints())).find(hint => hint.key === key);
      const aim = hint && await page.evaluate(id => globalThis.moves.tapped(id), hint.id);
      if (!aim) continue;
      count('explained');
      if (aim.covered) { report('touch-unexplained', place(key), `no finger reaches "${hint.label}" in explain mode: it stays behind ${aim.covered}`); continue; }
      const look = () => page.evaluate(() => globalThis.invariants.look());
      const before = await look();
      await touch(page, aim);
      let bubbles = await page.evaluate(() => globalThis.moves.explained());
      // The first tap may only have closed the bubble of the last one.
      if (!bubbles.length) {
        await touch(page, aim);
        bubbles = await page.evaluate(() => globalThis.moves.explained());
      }
      if (!bubbles.length) report('touch-unexplained', place(key), `a tap in explain mode does not explain "${hint.label}"`);
      for (const bubble of bubbles) for (const [rule, detail] of bubble.faults) if (rule !== 'bubble-covers') report(rule, bubble.target, `the bubble of "${hint.label}" ${detail} in explain mode`);
      const after = await look();
      if (after === before) continue;
      // A note that ends by itself changes the page once. What a tap presses changes it with every tap, or opens a dialog.
      if (!await page.evaluate(() => globalThis.moves.modal())) { await touch(page, aim); await page.evaluate(() => globalThis.moves.explained()); if (await look() === after) continue; }
      report('touch-acts', place(key), `a tap in explain mode presses "${hint.label}"`);
      return;
    }
  }

  // Walks with Tab until it comes back to a control it knows, or leaves the given ones.
  async function walk(page, kinds, inside = null) {
    const { report } = states.get(page);
    const stops = new Set();
    for (let n = 0; n < 200; n++) {
      await page.keyboard.press(TAB);
      let stop = await page.evaluate(() => globalThis.moves.stop());
      if (!stop) { if (n) break; continue; }
      if (stop.fault) {
        // Something may still have pushed the page: only what the key finds twice counts.
        await page.keyboard.press(`Shift+${TAB}`);
        await page.keyboard.press(TAB);
        const again = await page.evaluate(() => globalThis.moves.stop());
        if (again?.id === stop.id) stop = again;
      }
      if (stops.has(stop.id) || (inside && !inside.has(stop.id))) break;
      stops.add(stop.id);
      count('stops');
      if (stop.fault) report('tab-hidden', stop.key, `Tab reaches "${stop.label}", which ${stop.fault}`);
      else if (!kinds.has(stop.kind)) { kinds.add(stop.kind); await ring(page, stop); }
    }
  }

  // The focus shows on the control, in both themes.
  async function ring(page, stop) {
    count('rings');
    let unclear = await page.evaluate(() => globalThis.moves.ring.unclear());
    // A busy machine can take a picture too early: only two bad pairs in a row count.
    for (let turn = 0; unclear.length && turn < 2; turn++) {
      if (turn) {
        // Only a key brings back the line that a key had drawn.
        await page.keyboard.press(`Shift+${TAB}`);
        await page.keyboard.press(TAB);
        if ((await page.evaluate(() => globalThis.moves.stop()))?.id !== stop.id) return;
      }
      const { theme, clip } = await page.evaluate(() => globalThis.moves.ring.start());
      if (clip.width <= 16 || clip.height <= 16) return;
      const pictures = [];
      for (const look of [...unclear, null, ...unclear]) {
        await page.evaluate(look => globalThis.moves.ring.next(look), look);
        if (look !== null) pictures.push((await page.screenshot({ clip })).toString('base64'));
      }
      const unseen = [];
      for (const [index, look] of unclear.entries()) {
        const clear = await page.evaluate(([on, off]) => globalThis.moves.ring.compare(on, off), [pictures[index], pictures[index + unclear.length]]);
        if (clear >= Math.min(clip.width, clip.height) - 16) continue;
        unseen.push(look);
        if (turn) states.get(page).report('focus-unseen', stop.key, `"${stop.label}" looks the same with the focus${look ? ` in the ${look} theme` : ''}`);
      }
      await page.evaluate(theme => globalThis.moves.ring.end(theme), theme);
      unclear = unseen;
    }
  }

  // The arrow keys of a menu lead to entries that can be seen, and none of them is a dead end
  // while End or Home still lead further.
  async function arrows(page, entries) {
    const { report } = states.get(page);
    let last = await page.evaluate(() => globalThis.moves.stop());
    if (!last || last.choice || !entries.some(({ id }) => id === last.id)) return;
    // A key that the menu does not know scrolls it, and the next step then lies out of sight. From the
    // top this shows on any machine: End, and at once one entry up.
    const press = async key => { await page.keyboard.press(key); return page.evaluate(() => globalThis.moves.stop()); };
    let top = await press('ArrowDown');
    if (top && top.id !== last.id) {
      for (let n = 0; n < entries.length && top && top.id !== entries[0].id; n++) top = await press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      count('keys');
      // Both keys within one picture: the scrolling of the first arrives after the second.
      await Promise.all(['End', 'ArrowUp'].map(key => page.keyboard.press(key)));
      await rest(page, 6);
      last = await page.evaluate(() => globalThis.moves.stop()) ?? last;
      if (last.fault) report('key-hidden', last.key, `ArrowUp right after End leads to "${last.label}", which ${last.fault}`);
    }
    for (const [arrow, far] of [['ArrowDown', 'End'], ['ArrowUp', 'Home']]) {
      let stuck = false;
      for (let n = 0; n <= entries.length; n++) {
        const key = n === entries.length || stuck ? far : arrow;
        await page.keyboard.press(key);
        const now = await page.evaluate(() => globalThis.moves.stop());
        // Not every group uses these keys.
        if (!n && now?.id === last.id) break;
        count('keys');
        if (!now) { report('key-hidden', last.key, `${key} leaves the focus nowhere`); return; }
        if (now.fault) report('key-hidden', now.key, `${key} leads to "${now.label}", which ${now.fault}`);
        if (stuck && now.id !== last.id) report('key-stuck', last.key, `${arrow} does not lead on from "${last.label}", but ${far} does`);
        if (key === far) { last = now; break; }
        stuck = now.id === last.id;
        last = now;
      }
    }
  }

  // Whoever turns the device or resizes the window keeps the text being written.
  async function resize(page, field) {
    if (!await page.evaluate(id => globalThis.moves.write(id), field.id)) return states.get(page).report('sweep-blind', place(field.key), `the field "${field.label}" is gone before anybody can type`);
    await page.keyboard.type('12');
    await drawn(page, 1);
    const [hidden] = await page.evaluate(() => globalThis.moves.inWay());
    if (hidden) states.get(page).report('bubble-typing', place(field.key), `the explanation of "${hidden.of}" stays open while somebody types and covers "${hidden.hides}"`);
    const say = ({ field, value, selection }) => `${field} "${value}" ${selection}`;
    const draft = say(await page.evaluate(() => globalThis.moves.draft(true)));
    const own = page.viewportSize() ?? { width: DESK[0], height: DESK[1] };
    for (const [width, height] of [...WIDTHS, DESK]) {
      await page.setViewportSize({ width, height });
      await rest(page, 1);
      count('resizes');
      const now = say(await page.evaluate(() => globalThis.moves.draft()));
      if (now === draft) continue;
      states.get(page).report('resize-loses', place(field.key), `${draft} becomes ${now} at ${width} × ${height}`);
      break;
    }
    await page.setViewportSize(own);
    await rest(page, 1);
  }

  /** Where the page itself said that the control is free: here the coordinates are the point. */
  async function touch(page, { x, y }, mouse = false) {
    // eslint-disable-next-line no-restricted-syntax, no-restricted-properties -- a tap of the locator would scroll and wait until a covered control is free
    await (mouse ? page.mouse.click(x, y) : page.touchscreen.tap(x, y));
  }

  async function press(page, control, mouse) {
    const aim = await page.evaluate(id => globalThis.moves.aim(id), control.id);
    if (!aim?.free) return null;
    count('presses');
    await page.evaluate(() => { globalThis.moves.remember(); globalThis.moves.snapshot(); });
    await touch(page, aim, mouse);
    await rest(page, 2, 'presses', control.label || place(control.key));
    return aim;
  }

  // What a press opened: its entries like those of the page, then the ones it folds away itself.
  async function opened(page, control, entries, kinds, mouse) {
    const { report } = states.get(page);
    // Whatever says that it opens something shows it.
    const start = async (control, entries) => {
      if (!control.opener) return;
      const hidden = entries => page.evaluate(ids => globalThis.moves.startOf(ids), entries.map(({ id }) => id));
      let fault = await hidden(entries);
      // React shows two parts that arrive together one after the other, up to 300 ms apart.
      for (let turn = 0; fault && turn < 5; turn++) { await rest(page, 6); fault = await hidden(await page.evaluate(() => globalThis.moves.fresh())); }
      if (fault) report('opens-hidden', place(control.key), `what "${control.label}" opens ${fault}`);
    };
    count('opened');
    await start(control, entries);
    // A dialog that is still opening may take the focus a moment later.
    let behind = await page.evaluate(() => globalThis.moves.focusBehind());
    for (let turn = 0; behind && turn < 5; turn++) { await rest(page, 6); behind = await page.evaluate(() => globalThis.moves.focusBehind()); }
    if (behind) report('focus-behind', place(control.key), `"${control.label}" opens a dialog, but the focus stays on ${behind}`);
    // The pointer first: a panel may close when Tab has left it.
    if (mouse) for (const entry of few(entries, 2)) await hover(page, entry, kinds);
    await arrows(page, entries);
    await walk(page, kinds, new Set(entries.map(({ id }) => id)));
    for (const entry of entries.filter(entry => entry.opener)) {
      if (!await press(page, entry, mouse)) continue;
      const more = await page.evaluate(() => globalThis.moves.fresh());
      if (more.length) await start(entry, more);
    }
  }

  // Back leaves nothing of this page open above the one before.
  async function back(page, control) {
    count('backs');
    await page.goBack();
    await rest(page);
    const open = await page.evaluate(() => globalThis.moves.overlays());
    if (open.length) states.get(page).report('back-open', place(control.key), `Back leaves open what "${control.label}" opened: ${open[0]}`);
    await page.goForward();
    await arrive(page);
  }

  // Closes what is still open, the way a keyboard user does.
  async function closed(page) {
    for (let turn = 0; turn < 2; turn++) {
      await page.keyboard.press('Escape');
      await rest(page);
      if (!(await page.evaluate(() => globalThis.moves.overlays())).length) return true;
    }
    return false;
  }

  // ---------- the survey, and what each page has to show for it ----------

  /** @type {{ path: string, visitor: string, size: [number, number], controls: Control[], hints: Control[] }[]} */
  const catalog = [];
  const VISITS = [
    .../** @type {const} */ (['play', 'first', 'edited', 'guided']).map(visitor => ({ path: '/#/', visitor })),
    // Whoever comes for the first time meets the usage notice on every page but the main view.
    ...PAGES.filter(path => path !== '/#/').map(path => ({ path, visitor: /** @type {const} */ ('first') }))
  ];
  /** @typedef {typeof VISITS[number] & { size: [number, number], locale: string }} Visit */
  const nameOf = (what, { path, visitor, size, locale }) => `${what} ${size.join(' × ')} ${locale} ${path} ${visitor}`;

  // Opens a page, walks through it with Tab and lists what it has.
  /** @param {Visit} visit */
  function survey(visit) {
    const at = nameOf('survey', visit);
    return { name: at, run: async () => {
      const page = await begin(at, visit.path, visit);
      try {
        // The bars around the pages are the same everywhere: they belong to the main view.
        const mine = control => visit.path === '/#/' || control.page;
        const controls = (await page.evaluate(() => globalThis.moves.controls())).filter(mine);
        const hints = (await page.evaluate(() => globalThis.moves.hints())).filter(mine);
        count('controls', controls.length);
        catalog.push({ ...visit, controls, hints });
        if (visit.visitor !== 'guided') for (const where of await page.evaluate(() => globalThis.moves.guides())) states.get(page).report('guide-uninvited', where, 'the guide points at something although the missions are closed');
        await walk(page, new Set());
        if (!visit.path.startsWith('/#/')) return;
        await page.goBack();
        await rest(page);
        const line = await page.evaluate(() => globalThis.moves.strayLine());
        if (line) states.get(page).report('focus-stray', line.where, `after Back the page shows a focus line: ${line.detail}`);
      } finally { await page.context().close(); }
    } };
  }

  // Of many controls of one kind the first ones: a list of a hundred rows is one row.
  function few(controls, most) {
    const kinds = new Map();
    return controls.filter(({ key }) => { const n = kinds.get(place(key)) ?? 0; kinds.set(place(key), n + 1); return n < most; });
  }
  // Every kind of control belongs to the first page that has it.
  function own(visit, what) {
    const taken = new Set(), order = VISITS.map(({ path, visitor }) => `${path} ${visitor}`);
    const pages = catalog.filter(({ size }) => same(size, visit.size)).sort((a, b) => order.indexOf(`${a.path} ${a.visitor}`) - order.indexOf(`${b.path} ${b.visitor}`));
    for (const page of pages) {
      const mine = few(page[what].filter(({ key }) => !taken.has(place(key))), 2);
      if (page.path === visit.path && page.visitor === visit.visitor) return mine.map(({ key }) => key);
      for (const { key } of page[what]) taken.add(place(key));
    }
    return [];
  }

  // Uses every control that belongs to a page: rests the pointer on it, presses it, looks at what opened, goes back.
  /** @param {Visit} visit */
  function sweep(visit, planned, share = 0, shares = 1) {
    const at = nameOf('sweep', visit);
    const mouse = !isTouch(visit.size), hash = visit.path.startsWith('/#/');
    return { name: `${at} ${share + 1}/${shares}`, run: async () => {
      await planned;
      const keys = own(visit, 'controls').filter((_, index) => index % shares === share);
      const hints = own(visit, 'hints').filter((_, index) => index % shares === share);
      if (!keys.length && !hints.length) return;
      let page = await begin(at, visit.path, visit);
      const { report } = states.get(page);
      const kinds = new Set();
      let used = false;
      try {
        // Words that explain themselves are no controls, but their bubbles lie over the same page.
        if (mouse) for (const hint of (await page.evaluate(() => globalThis.moves.hints())).filter(({ key }) => hints.includes(key))) await hover(page, hint, kinds);
        for (const key of keys) {
          // What an earlier control left behind may be in the way: then the page starts again.
          const ready = async () => {
            const control = await find(page, key);
            return control && (await page.evaluate(id => globalThis.moves.aim(id), control.id))?.free ? control : null;
          };
          let control = used ? null : await ready();
          if (!control) {
            await page.context().close();
            page = await begin(at, visit.path, visit);
            control = await ready();
            // React may still hold back a part that has no placeholder, as the explanations below the workbench.
            if (!control && !await find(page, key)) {
              await page.evaluate(() => globalThis.moves.grows(globalThis.moves.size()));
              await rest(page);
              control = await ready();
            }
            used = false;
          }
          // Nobody notices a control that is skipped: whoever loses one that the survey has seen says so.
          if (!control && !await find(page, key)) report('sweep-blind', place(key), `the survey has found "${key.split(' | ')[1]}", and a fresh page does not have it`);
          if (!control) continue;
          if (mouse) await hover(page, control, kinds);
          if (control.field && mouse) await resize(page, control);
          if (control.link || control.choice) continue;
          const url = page.url();
          const aim = await press(page, control, mouse);
          if (!aim) continue;
          if (mouse) await rests(page, control, aim);
          if (page.url() !== url) { await page.goBack(); await arrive(page); continue; }
          const entries = await page.evaluate(() => globalThis.moves.fresh());
          if (entries.length) await opened(page, control, entries, kinds, mouse);
          const field = mouse && entries.find(entry => entry.field);
          if (field) await resize(page, field);
          if (hash && (await page.evaluate(() => globalThis.moves.overlays())).length) await back(page, control);
          else if (visit.path === '/#/' && !entries.length) {
            const again = await find(page, key);
            // A switch goes back with a second press. What a press took away stays away.
            if (again) await press(page, again, mouse);
            else if (await page.evaluate(id => globalThis.moves.gone(id), control.id) && !await page.evaluate(() => globalThis.moves.busy())) {
              await back(page, control);
              if (await find(page, key)) report('comes-back', place(key), `"${control.label}" is there again after a visit to another page`);
            }
          }
          // Something that keeps running makes room for a page that stands still.
          used = !states.get(page).quiet || (await page.evaluate(() => globalThis.moves.overlays())).length > 0 && !await closed(page);
        }
        if (!hints.length || mouse) return;
        // What the last press left behind may cover the switch: the page starts again.
        if (keys.length) { await page.context().close(); page = await begin(at, visit.path, visit); }
        await explain(page, hints);
      } finally { await page.context().close(); }
    } };
  }

  // ---------- flows ----------

  // Show me leads to the control that the step needs: in view, with the focus, from anywhere.
  // It works on a new chain too, where some steps have to wait for a first block.
  function guide(mission, size, locale) {
    const at = `guide ${size.join(' × ')} ${locale} ${mission.id}`;
    return { name: at, run: async () => {
      const page = await open(at, { size, locale, visitor: 'first', storage: { ...SETTLED, [STORAGE_KEY]: JSON.stringify(progressBefore(mission.id)), [START_KEY]: 'play', [RAIL_KEY]: '0' } });
      const { report } = states.get(page);
      const paths = PAGES.filter(path => path.startsWith('/#/')), view = path => path.split('/')[2];
      const mine = mission.view === 'workbench' ? '' : mission.view;
      try {
        // From another view, whose code is there while that of the mission is not; then from another place in its own view.
        for (const path of [paths.find(path => view(path) !== mine && (mine || view(path))), ...(mine ? paths.filter(path => view(path) === mine).slice(-1) : [])]) {
          await arrive(page, base + path);
          const show = page.getByRole('button', { name: /^(Show me|Zeig mir, wo)$/ }).filter({ visible: true });
          if (!await show.count()) await page.getByRole('button', { name: /mission/i, expanded: false }).filter({ visible: true }).first().click();
          await show.first().click();
          count('guided');
          await rest(page);
          for (const [rule, where, detail] of await page.evaluate(() => globalThis.moves.guided())) report(rule, where === 'body' ? `body, mission ${mission.id}` : where, `Show me in ${path}: ${detail}`);
        }
        // Whoever hides the missions sees nothing of them.
        await page.evaluate(key => localStorage.setItem(key, '1'), RAIL_KEY);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await arrive(page);
        for (const where of await page.evaluate(() => globalThis.moves.guides())) report('guide-uninvited', where, 'the guide points at something although the missions are closed');
      } finally { await page.context().close(); }
    } };
  }

  // The tour ends up at the same place whether the other parts of the page are there or still arrive.
  function tour(size, locale) {
    const at = `tour ${size.join(' × ')} ${locale}`;
    const start = async () => {
      const page = await open(at, { size, locale, visitor: 'first', storage: { ...SETTLED, [TOUR_KEY]: '', [START_KEY]: 'new', [RAIL_KEY]: '0' } });
      await page.goto(`${base}/#/`, { waitUntil: 'domcontentloaded' });
      return page;
    };
    const card = page => page.locator('[data-tour-stop]');
    const place = page => page.evaluate(() => globalThis.moves.tour());
    // The next region, or the end of the tour.
    const turned = (page, stop) => page.waitForFunction(stop => document.querySelector('[data-tour-stop]')?.getAttribute('data-tour-stop') !== stop, stop);
    return { name: at, run: async () => {
      const planned = [];
      const page = await start();
      try {
        await rest(page, 3);
        await card(page).waitFor();
        for (let now = await place(page); now && !planned.some(({ stop }) => stop === now.stop); now = await place(page)) {
          planned.push(now);
          await card(page).getByRole('button').last().click();
          await turned(page, now.stop);
          await rest(page, 3);
        }
      } finally { await page.context().close(); }
      for (const [index, { stop, region }] of planned.entries()) {
        const page = await start();
        try {
          const { held, report } = states.get(page);
          await drawn(page);
          // Only the texts and the tour itself are there.
          for (const until = Date.now() + 10_000; Date.now() < until && !await card(page).count();) {
            const blank = !await page.getByRole('button').count();
            for (const part of held.filter(({ name }) => blank || /tour/i.test(name))) { held.splice(held.indexOf(part), 1); part.go(); }
            await drawn(page);
          }
          for (const { stop } of planned.slice(0, index)) {
            if (await card(page).getAttribute('data-tour-stop') !== stop) break;
            await card(page).getByRole('button').last().click();
            await turned(page, stop);
            await drawn(page, 3);
          }
          // The other parts arrive one after the other, and the ring follows its region each time.
          let beside = 0;
          while (held.length) {
            held.shift().go();
            await drawn(page, 3);
            const now = await place(page);
            if (now?.ring.height && (now.ring.top > Math.max(now.region.top, 2) + 3 || now.ring.top < now.region.top - 12)) beside ||= Math.round(now.ring.top - now.region.top);
          }
          await drawn(page, 4);
          count('stopsLate');
          const now = await place(page);
          if (now?.stop !== stop) report('late-differs', stop, `the tour shows ${now?.stop ?? 'nothing'} instead of ${stop} when the other parts arrive late`);
          else if (now.region.top < Math.min(region.top, 0) - 8 || now.region.top > size[1] - Math.min(region.height, 120)) report('late-differs', stop, `the region of the tour starts ${Math.round(now.region.top)} px from the top instead of ${Math.round(region.top)} px, out of view, when the other parts arrive late`);
          else if (beside) report('late-differs', stop, `the ring of the tour stands ${beside} px beside its region`);
        } finally { await page.context().close(); }
      }
    } };
  }

  // One block after the other: the changed one repaired, a new one mined, then automatic rounds. What
  // stands on the page before and after stands there in between, and the keyboard stays where it was.
  function block(size, locale) {
    const at = `block ${size.join(' × ')} ${locale}`;
    const named = text => new RegExp(`^${(locale.startsWith('de') ? GERMAN[text] : text).replace(/\{\w+\}/, '\\d+')}`);
    return { name: at, run: async () => {
      const page = await begin(at, '/#/', { size, locale, visitor: 'edited' });
      const { report } = states.get(page);
      // Mining asks for its worker when it starts: nobody waits here to let it through.
      states.get(page).late = false;
      const button = text => page.locator('main').getByRole('button', { name: named(text), disabled: false }).filter({ visible: true }).first();
      const enter = async locator => { await locator.focus(); await page.keyboard.press('Enter'); };
      const shoot = async (what, act, alone = false) => {
        await page.evaluate(() => globalThis.moves.film());
        await act();
        await drawn(page, 6);
        for (const [rule, where, detail] of await page.evaluate(alone => globalThis.moves.cut(alone), alone)) report(`block-${rule}`, `${where}, while ${what}`, detail);
        if (await page.evaluate(() => document.activeElement === document.body)) report('focus-lost', `main, while ${what}`, 'the keyboard focus ends up nowhere');
        count('blocks');
      };
      const next = () => page.evaluate(() => globalThis.moves.next());
      try {
        await shoot('the changed blocks are mined again', async () => {
          if (await button('Undo edit in block #{next}').count()) await enter(button('Undo edit in block #{next}'));
          for (;;) {
            await button('Re-mine block #{next}').or(button('Mine block')).first().waitFor();
            if (await button('Mine block').count()) break;
            await enter(button('Re-mine block #{next}'));
            await page.evaluate(() => globalThis.moves.frames(2));
          }
        });
        // Two zeros take long enough to see what a search looks like.
        await button('Raise difficulty').click();
        await shoot('a block is mined', async () => {
          await enter(button('Mine block'));
          await button('Pause').or(button('Mine block')).first().waitFor();
          await button('Mine block').waitFor();
        });
        await button('Auto-mine').click();
        await shoot('blocks are mined one after the other', async () => {
          const first = await next();
          await enter(button('Mine block'));
          await page.waitForFunction(first => globalThis.moves.next() >= first + 3, first, { timeout: 20_000 });
        }, true);
        await enter(button('Pause'));
        await button('Mine block').waitFor();
      } finally { await page.context().close(); }
    } };
  }

  // The theme somebody chose holds on every page of the site, whatever the system prefers.
  function themes(theme, locale) {
    const at = `themes ${theme} ${locale}`;
    return { name: at, run: async () => {
      const page = await open(at, { locale, size: DESK, visitor: 'first', theme: theme === 'light' ? 'dark' : 'light', storage: { [START_KEY]: 'play', 'proofofwork-panorama-intro': 'hide' } });
      try {
        states.get(page).late = false;
        await arrive(page, `${base}/#/`);
        const now = () => page.evaluate(() => globalThis.moves.tone());
        const turn = () => page.getByRole('button', { name: /theme|light|dark|hell|dunk/i }).filter({ visible: true }).first().click();
        await turn();
        if (await now() !== theme) await turn();
        if (await now() !== theme) { states.get(page).report('theme-lost', 'body', `the ${theme} theme cannot be chosen`); return; }
        // A page without scripts learns the theme from the link that leads to it.
        const links = new Map(), left = new Set(['/', ...HTML_PAGES.map(path => `/${path}`)]);
        for (let path = '/'; path; path = [...left].find(path => links.has(path)) ?? [...left][0]) {
          left.delete(path);
          await arrive(page, base + (path === '/' ? '/#/start' : links.get(path) ?? path));
          count('themed');
          if (await now() !== theme) states.get(page).report('theme-lost', path, `is ${theme === 'light' ? 'dark' : 'light'} although the visitor chose the ${theme} theme`);
          for (const { pathname, hash } of await page.evaluate(() => globalThis.moves.links())) if (!links.has(pathname)) links.set(pathname, pathname + hash);
        }
      } finally { await page.context().close(); }
    } };
  }

  // A key that a control announces does what the control does, nothing while something lies over the page,
  // and nothing for somebody who switched keys of one letter off: speech input types them by accident.
  function keys(visitor, locale) {
    const at = `keys ${locale} /#/ ${visitor}`;
    return { name: at, run: async () => {
      const fresh = async () => { const page = await open(at, { locale, size: DESK, visitor }); states.get(page).late = false; await arrive(page, `${base}/#/`); return page; };
      let page = await fresh();
      try {
        // The button that announces a key may stand in a part of its own.
        await page.waitForFunction(() => globalThis.moves.shortcuts().length > 0);
        const announced = await page.evaluate(() => globalThis.moves.shortcuts());
        for (const control of announced) {
          const { report } = states.get(page);
          const here = (await page.evaluate(() => globalThis.moves.shortcuts())).find(({ key }) => key === control.key);
          const over = here && (await page.evaluate(() => globalThis.moves.controls())).filter(({ opener, page }) => opener && !page);
          for (const opener of over ?? []) {
            // What opened may still be drawing when the key comes: a fault shows on a second page too. Not twice
            // on the same one, because a key that starts something is often switched off while that runs.
            let acts = true, opened = false;
            for (let turn = 0; acts && turn < 2; turn++) {
              if (turn) { await page.context().close(); page = await fresh(); }
              const now = await find(page, opener.key);
              opened = Boolean(now && await press(page, now, true) && await page.evaluate(() => globalThis.moves.over()));
              if (!opened) break;
              await rest(page, 4);
              const before = await page.evaluate(() => globalThis.invariants.look());
              await page.keyboard.press(control.shortcut);
              await drawn(page, 4);
              acts = await page.evaluate(() => globalThis.invariants.look()) !== before;
            }
            if (!opened) continue;
            count('shortcuts');
            if (acts) {
              report('shortcut-behind', place(control.key), `${control.shortcut} acts behind what "${opener.label}" opened`);
              await page.context().close();
              page = await fresh();
            } else {
              await page.keyboard.press('Escape');
              await rest(page);
            }
          }
          await page.keyboard.press(control.shortcut);
          const byKey = await page.evaluate(([key, label]) => globalThis.moves.changes(key, label), [control.key, control.label]);
          await page.context().close();
          page = await fresh();
          const again = await find(page, control.key);
          await press(page, again, true);
          count('shortcuts');
          if (await page.evaluate(([key, label]) => globalThis.moves.changes(key, label), [control.key, control.label]) && !byKey) report('shortcut-dead', place(control.key), `"${control.label}" announces ${control.shortcut}, but the key does nothing`);
          await page.context().close();
          page = await fresh();
        }
        await page.context().close();
        page = await open(at, { locale, size: DESK, visitor, storage: { [SHORTCUT_KEY]: '0' } });
        states.get(page).late = false;
        await arrive(page, `${base}/#/`);
        for (const { key, label, shortcut } of announced) {
          await page.evaluate(() => /** @type {HTMLElement} */ (document.activeElement).blur());
          await page.keyboard.press(shortcut);
          count('shortcuts');
          if (await page.evaluate(([key, label]) => globalThis.moves.changes(key, label), [key, label])) states.get(page).report('shortcut-stays', place(key), `${shortcut} still presses "${label}" although the visitor switched the key off`);
        }
      } finally { await page.context().close(); }
    } };
  }

  // After a release an open tab asks for parts that are gone: it gets the new version, once.
  function lost(path, locale, forever = false) {
    const at = `lost ${path}${forever ? ' forever' : ''}`;
    return { name: at, run: async () => {
      const page = await open(at, { locale, size: DESK });
      const state = states.get(page);
      state.late = false;
      let loads = 0;
      try {
        await arrive(page, `${base}/#/start`);
        const html = await (await fetch(`${base}/`)).text(), [entry] = html.match(/\/assets\/index-[\w-]+\.js/) ?? [];
        const next = entry.replace(/-[\w-]+\.js$/, '-ANewer00.js'), code = await (await fetch(base + entry)).text();
        await page.context().route(url => url.pathname === '/' || url.pathname === next, route => {
          if (new URL(route.request().url()).pathname === next) return route.fulfill({ contentType: 'text/javascript', body: code });
          if (route.request().isNavigationRequest()) { loads++; state.lost = forever; }
          return route.fulfill({ contentType: 'text/html', body: html.replaceAll(entry, next) });
        });
        state.lost = true;
        await page.evaluate(path => { location.hash = path; }, path.slice(1));
        await page.waitForFunction(entry => document.querySelector('script[type="module"][src]')?.getAttribute('src') === entry, next).catch(() => {});
        await arrive(page);
        count('lost');
        if (loads !== 1) state.report('lost-parts', path, `an open tab loads the page ${loads} times after a release, not once`);
        else if (!forever && new URL(page.url()).hash !== path.slice(1)) state.report('lost-parts', path, `after a release an open tab ends at ${new URL(page.url()).hash}`);
      } finally { await page.context().close(); }
    } };
  }

  // ---------- jobs ----------

  // The two languages take turns: their texts differ in length, not in behavior.
  const turns = jobs => jobs.map((job, index) => job(LANGUAGES[index % LANGUAGES.length]));
  return {
    // Every machine surveys the pages itself; what follows from the survey can be shared out.
    moves() {
      // ONLY='390 .* /#/start first' surveys only those pages: enough to look into one finding.
      const asked = visit => ['survey', 'sweep'].some(what => only.test(nameOf(what, visit)));
      // A page has one language in one window and the other in the next one. It belongs to the visit: a sweep
      // finds what the survey has listed by its words.
      const visits = [DESK, PHONE, HIGH].flatMap((size, turn) => (size === HIGH ? VISITS.slice(0, 1) : VISITS)
        .map((visit, index) => ({ ...visit, size, locale: LANGUAGES[(index + turn) % LANGUAGES.length] }))).filter(asked);
      let left = visits.length, done = () => {};
      const planned = new Promise(resolve => { done = () => resolve(undefined); });
      return [
        ...visits.map(visit => {
          const { name, run } = survey(visit);
          return { name, survey: true, run: () => run().finally(() => { if (--left === 0) done(); }) };
        }),
        ...visits.flatMap(visit => {
          const shares = visit.path === '/#/' && visit.visitor === 'play' ? 4 : 1;
          return Array.from({ length: shares }, (_, share) => sweep(visit, planned, share, shares));
        })
      ];
    },
    flows() {
      // One page of each view.
      const views = new Map(PAGES.filter(path => path.startsWith('/#/') && !path.startsWith('/#/start')).map(path => [path.split('/')[2], path]));
      return turns([
        ...MISSIONS.map((mission, index) => locale => guide(mission, index % 2 ? PHONE : DESK, locale)),
        ...[DESK, PHONE].flatMap(size => [locale => tour(size, locale), ...LANGUAGES.map(locale => () => block(size, locale))]),
        ...['light', 'dark'].map(theme => locale => themes(theme, locale)),
        ...(/** @type {const} */ (['play', 'guided'])).map(visitor => locale => keys(visitor, locale)),
        ...[...views.values()].map(path => locale => lost(path, locale)),
        locale => lost('/#/hash-lab', locale, true)
      ]);
    }
  };
}
export const moves = (browser, base, tools) => parts(browser, base, tools).moves();
export const flows = (browser, base, tools) => parts(browser, base, tools).flows();
