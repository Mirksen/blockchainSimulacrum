// Runs inside the page, after page-rules.page.js: what the part `moves` asks about controls,
// bubbles, the focus and what moved. Subjects come from the document, never from component names.
// The steps and the verdicts are in invariants.moves.mjs.
(() => {
  const CONTROL = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="menuitem"], [tabindex="0"]';
  const FIELD = ':is(input:not([type="hidden"], [type="checkbox"], [type="radio"], [type="range"], [type="button"], [type="submit"]), textarea):not([readonly])';
  // Entries that belong together: the bubble of one must not cover another.
  const groupOf = element => {
    for (let node = element; node; node = node.parentElement) {
      if (node.matches('[role="menu"], nav, dialog, [role="dialog"]') || (node.id && document.querySelector(`[aria-expanded="true"][aria-controls~="${CSS.escape(node.id)}"]`))) return node;
    }
    return null;
  };
  // The part of the page something belongs to: its content, a dialog, a rail or a bar beside it.
  const regionOf = element => element.closest('dialog, [role="dialog"], aside, nav, main, header:not(main *), footer:not(main *)');
  const frames = async count => { for (let n = 0; n < count; n++) await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve))); };
  // Resolves when nothing was added, removed, resized or scrolled for a few frames, or after a while
  // when something always is. Says which of the two. A smooth scroll takes longer than the rest.
  let scrolls = 0;
  addEventListener('scroll', () => { scrolls++; }, { capture: true, passive: true });
  const quiet = async (count = 2, most = 30) => {
    const before = scrolls;
    let last = '', same = 0;
    for (let n = 0; same < count && n < (before === scrolls ? most : 4 * most); n++) {
      await new Promise(resolve => { requestAnimationFrame(resolve); });
      const now = `${document.getElementsByTagName('*').length} ${document.documentElement.scrollHeight} ${scrolls}`;
      same = now === last ? same + 1 : 0;
      last = now;
    }
    return same >= count;
  };
  // Whether the page gets something it did not have, now or in a moment.
  const size = () => document.body.getElementsByTagName('*').length;
  const grows = async (before, wait = 400) => {
    for (const until = performance.now() + wait; size() === before && performance.now() < until;) await frames(1);
    return size() !== before;
  };
  const seen = element => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const name = element => element.tagName.toLowerCase() + [...element.classList].filter(name => !/^(is|has)-/.test(name)).slice(0, 2).map(name => `.${name}`).join('');
  const where = element => {
    const path = [];
    for (let node = element; node && node !== document.body && path.length < 3; node = node.parentElement) path.unshift(name(node));
    return path.join(' > ') || 'body';
  };
  const say = element => (element.getAttribute('aria-label') || element.textContent || element.value || '').trim().replace(/\s+/g, ' ').slice(0, 50);
  const boxOf = element => { const { left, top, width, height } = element.getBoundingClientRect(); return { left, top, width, height }; };
  // How far a box moved or grew. A control may lift itself by a pixel or two.
  const shift = (a, b) => { const most = Math.max(...['left', 'top', 'width', 'height'].map(side => Math.abs(a[side] - b[side]))); return most > 3 ? Math.round(most) : 0; };

  // A number for each control, so that the runner can come back to it after a render.
  const numbers = new WeakMap();
  /** @type {Element[]} */
  const byNumber = [];
  const numberOf = element => {
    if (!numbers.has(element)) { numbers.set(element, byNumber.length); byNumber.push(element); }
    return numbers.get(element);
  };
  // A field without a box of its own shows through its label.
  const face = element => {
    const { width, height } = element.getBoundingClientRect();
    return element.matches('input, select') && ((width <= 2 && height <= 2) || Number(getComputedStyle(element).opacity) < .1) ? element.closest('label') ?? element.labels?.[0] ?? element : element;
  };
  const describe = (element, key = where(element)) => {
    const href = element.getAttribute('href');
    return { id: numberOf(element), key, label: say(element), field: element.matches(FIELD), choice: element.matches('select, input'),
      link: href !== null, page: Boolean(element.closest('main')), dialog: Boolean(element.closest('dialog, [role="dialog"]')),
      opener: element.matches('summary, [aria-expanded="false"], [aria-haspopup]') };
  };
  // Every control a visitor can use now, with a key that finds it again after a render. A box
  // without a size of its own (display: contents) hides nothing.
  const hidden = element => {
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node), { width, height } = node.getBoundingClientRect();
      if (Number(style.opacity) < .1 || style.clipPath === 'inset(50%)' || (style.display !== 'contents' && width <= 2 && height <= 2)) return true;
    }
    return false;
  };
  const front = () => [...document.querySelectorAll('dialog:modal, [role="dialog"][aria-modal="true"]')].filter(seen).at(-1) ?? document.body;
  const list = () => {
    const count = new Map();
    return [...front().querySelectorAll(CONTROL)].filter(element => !element.matches(':disabled') && !element.closest('[inert], [aria-hidden="true"]') && seen(face(element)) && !hidden(face(element))).map(element => {
      const base = `${where(element)} | ${say(element).replace(/\d+/g, '#')}`;
      const n = count.get(base) ?? 0;
      count.set(base, n + 1);
      return { key: n ? `${base} (${n})` : base, element };
    });
  };
  const controls = () => list().map(({ key, element }) => describe(element, key));

  /** The bubbles that explain something right now: tooltips, and what describes a control from a layer of its own. */
  const bubbles = () => {
    const found = new Set(document.querySelectorAll('[role="tooltip"]'));
    for (const control of document.querySelectorAll('[aria-describedby]')) {
      if (!control.matches(':hover, :focus, :has(:hover), :has(:focus)') && !control.parentElement?.matches(':hover')) continue;
      for (const id of control.getAttribute('aria-describedby').split(/\s+/)) {
        const text = document.getElementById(id);
        if (text && ['absolute', 'fixed'].includes(getComputedStyle(text).position)) found.add(text);
      }
    }
    return [...found].filter(bubble => seen(bubble) && bubble.getBoundingClientRect().width > 2);
  };
  // A bubble in the top layer lies above an open dialog, but the dialog keeps the pointer from it.
  const beyond = bubble => bubble.matches('[popover]:popover-open') && Boolean(document.querySelector('dialog:modal')) && !bubble.closest('dialog');
  const targetOf = bubble => document.querySelector(`[aria-describedby~="${CSS.escape(bubble.id)}"]`) ?? bubble.parentElement;
  // Whether a bubble lies on a control: a third of it is enough to miss it, or not to find it.
  const covers = (bubble, element) => {
    const { left, top, right, bottom } = bubble.getBoundingClientRect(), box = face(element).getBoundingClientRect();
    const from = [Math.max(left, box.left), Math.max(top, box.top)], to = [Math.min(right, box.right), Math.min(bottom, box.bottom)];
    return to[0] > from[0] && to[1] > from[1] && (to[0] - from[0]) * (to[1] - from[1]) * 3 >= box.width * box.height
      && bubble.contains(document.elementFromPoint((from[0] + to[0]) / 2, (from[1] + to[1]) / 2));
  };
  const related = (a, b) => a.contains(b) || b.contains(a);
  // The controls that an open bubble hides while somebody types.
  const inWay = () => bubbles().filter(bubble => !beyond(bubble)).flatMap(bubble => list()
    .filter(({ element }) => !targetOf(bubble).contains(element) && !bubble.contains(element) && covers(bubble, element)).map(({ element }) => ({ of: say(targetOf(bubble)), hides: say(element) })));
  // What a bubble must not do, whatever it explains.
  const judge = bubble => {
    const { left, top, right, bottom } = bubble.getBoundingClientRect();
    const faults = [];
    const out = Math.max(-left, -top, right - innerWidth, bottom - innerHeight);
    if (out > 1) faults.push(['bubble-outside', `lies ${Math.round(out)} px outside the window`]);
    const inset = Math.min(12, (right - left) / 4, (bottom - top) / 4);
    // A bubble that lets the pointer through is still seen, or not.
    const through = bubble.style.pointerEvents;
    bubble.style.pointerEvents = 'auto';
    for (const [x, y] of [[(left + right) / 2, (top + bottom) / 2], [left + inset, top + inset], [right - inset, top + inset], [left + inset, bottom - inset], [right - inset, bottom - inset]]) {
      const hit = document.elementFromPoint(x, y);
      if (hit && !beyond(bubble) && !bubble.contains(hit) && !hit.contains(bubble)) { faults.push(['bubble-behind', `lies behind ${where(hit)}`]); break; }
    }
    bubble.style.pointerEvents = through;
    const target = targetOf(bubble);
    const group = groupOf(target), region = regionOf(target);
    // A press goes through a bubble that is beyond the dialog.
    if (!beyond(bubble)) for (const { element } of list()) {
      if (element.contains(target) || target.contains(element) || bubble.contains(element) || !covers(bubble, element)) continue;
      const other = regionOf(element);
      if (group?.contains(element)) faults.push(['bubble-covers', `covers "${say(element)}" beside it`]);
      // The bars and the rail around the page stay in reach; their own bubbles have to lie over the page.
      else if (region?.matches('main') && other !== region) faults.push(['bubble-covers', `covers "${say(element)}" in ${where(other ?? document.body)}`]);
    }
    return { id: numberOf(bubble), beyond: beyond(bubble), where: where(bubble), target: where(target), side: bubble instanceof HTMLElement ? bubble.dataset.side ?? '' : '', box: boxOf(bubble), faults };
  };

  // The straight way of the pointer from a control onto its bubble: the places it is seen at, first the one that belongs to neither.
  /** @returns {[number, number][]} */
  const way = (id, number) => {
    const bubble = byNumber[number], from = face(byNumber[id]).getClientRects()[0], to = bubble.getBoundingClientRect();
    const start = [from.left + from.width / 2, from.top + from.height / 2];
    // Well inside: the round corners of a bubble are not part of it.
    const inset = Math.min(24, to.width / 2);
    /** @type {[number, number]} */
    const end = [Math.max(to.left + inset, Math.min(start[0], to.right - inset)), Math.max(to.top + 6, Math.min(start[1], to.bottom - 6))];
    const target = targetOf(bubble), length = Math.max(Math.abs(end[0] - start[0]), Math.abs(end[1] - start[1])) * 2;
    for (let n = 0; n < length; n++) {
      const [x, y] = start.map((from, axis) => from + (end[axis] - from) * n / length);
      const hit = document.elementFromPoint(x, y);
      if (!target.contains(hit) && !bubble.contains(hit)) return [[x, y], end];
    }
    return [end];
  };

  // Scrolls a control into the middle and says where a pointer would press it.
  // The panel a control stands in, when it floats over the page: whoever makes it taller moves it.
  const panelOf = element => {
    for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) if (/absolute|fixed/.test(getComputedStyle(box).position) && box.querySelectorAll('a, button, input, select').length > 1) return box;
    return null;
  };
  const heightOf = element => Math.round(panelOf(element)?.getBoundingClientRect().height ?? 0);
  const aim = async id => {
    const element = byNumber[id];
    if (!element?.isConnected || !seen(element)) return null;
    const before = boxOf(face(element));
    face(element).scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const now = boxOf(face(element));
    // A long row draws other blocks for another place.
    if (before.top !== now.top || before.left !== now.left) await quiet();
    const box = face(element).getClientRects()[0];
    if (!box?.width || !box.height) return null;
    const x = box.left + box.width / 2, y = box.top + box.height / 2;
    const hit = document.elementFromPoint(x, y);
    return { x, y, free: Boolean(hit && (face(element).contains(hit) || hit.contains(element))), box: boxOf(face(element)), panel: heightOf(element) };
  };
  // In explain mode a clear layer lies over the page. A finger finds what is not behind something else on it.
  const tapped = async id => {
    const element = byNumber[id], spot = await aim(id);
    if (!spot) return null;
    const { left, top, width, height } = spot.box;
    let covered = '';
    for (const part of [.5, .25, .75, .1, .9]) {
      const x = left + width / 2, y = top + height * part, stack = document.elementsFromPoint(x, y);
      if (!stack.some(node => element.contains(node))) continue;
      const { width: wide, height: high } = stack[0].getBoundingClientRect();
      if (element.contains(stack[0]) || stack[0].closest('[role="tooltip"]') || (wide >= innerWidth && high >= innerHeight)) return { x, y, covered: '' };
      covered = where(stack[0]);
    }
    return covered ? { x: 0, y: 0, covered } : null;
  };
  // Everything that explains itself, the switch that lets a finger ask, and the answer to a tap.
  // What lies behind a modal dialog is out of reach on purpose.
  const reach = () => [...document.querySelectorAll('dialog:modal')].at(-1) ?? document;
  const hints = () => [...reach().querySelectorAll('[data-hint]')].filter(node => seen(node) && !hidden(node) && !node.closest('[inert], [aria-hidden="true"]') && !node.matches('[data-hint-help-toggle]'))
    .map(node => describe(node)).map(hint => ({ ...hint, key: `${hint.key} | ${hint.label.replace(/\d+/g, '#')}` }));
  const explainer = () => list().filter(({ element }) => element.matches('[data-hint-help-toggle]')).map(({ key, element }) => describe(element, key))[0] ?? null;
  const explained = async (wait = 700) => {
    const until = performance.now() + wait;
    do await frames(1); while (!bubbles().length && performance.now() < until);
    return bubbles().map(judge);
  };
  // What the pointer on a control changed. A bubble opens after a delay: wait for it, not for the clock.
  const pointed = async (id, before, panel = 0, wait = 700) => {
    const element = byNumber[id];
    const until = performance.now() + wait;
    await frames(1);
    if (element.closest('[data-hint], [aria-describedby]')) while (!bubbles().length && performance.now() < until) await frames(1);
    return { moved: element.isConnected ? shift(before, boxOf(face(element))) : 0, grown: element.isConnected && panel ? heightOf(element) - panel : 0,
      // The keyboard may hold open the bubble of something else.
      bubbles: bubbles().filter(bubble => related(targetOf(bubble), element)).map(judge) };
  };

  // Whether somebody can see a control: what is wrong with its place, or nothing.
  const sight = element => {
    const target = face(element);
    const box = target.getClientRects()[0] ?? target.getBoundingClientRect();
    if (!seen(target) || !box.width || !box.height || (box.width <= 2 && box.height <= 2)) return 'is not visible';
    // The part inside the window: a scroll area may be larger than that.
    const [left, right] = [Math.max(0, box.left), Math.min(innerWidth, box.right)], [top, bottom] = [Math.max(0, box.top), Math.min(innerHeight, box.bottom)];
    if (right - left < Math.min(box.width, 12) || bottom - top < Math.min(box.height, 12)) return 'lies outside the window';
    const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    if (!hit || target.contains(hit) || hit.contains(target) || hit.closest('[role="tooltip"]') || hit.closest('label')?.contains(element)) return '';
    return `lies behind ${where(hit)}`;
  };
  // A page may still scroll to the control: a fault counts when it lasts.
  const lasting = async element => {
    let fault = sight(element);
    for (let n = 0; fault && n < 30; n++) { await frames(1); fault = sight(element); }
    return fault;
  };
  // Where the keyboard is, and whether its user can see it.
  const stop = async () => {
    const element = document.activeElement;
    if (!element || element === document.body || element === document.documentElement) return null;
    return { ...describe(element), fault: await lasting(element), kind: `${where(element)} ${['pressed', 'checked', 'expanded', 'current'].map(state => element.getAttribute(`aria-${state}`) ?? '').join('')}` };
  };
  // The focus after a change of the page belongs to a region, not to a control: it shows no line.
  const strayLine = () => {
    const element = document.activeElement;
    if (!element || element === document.body || element.getAttribute('tabindex') !== '-1') return null;
    const { outlineStyle, outlineWidth } = getComputedStyle(element);
    return outlineStyle !== 'none' && parseFloat(outlineWidth) > 0 ? { where: where(element), detail: `${outlineWidth} ${outlineStyle}` } : null;
  };

  // Pictures of one control with and without the focus: how many pixels change clearly (3:1)?
  /** @type {HTMLElement | null} */
  let focused = null;
  const bare = new CSSStyleSheet();
  bare.replaceSync('[role="tooltip"] { visibility: hidden !important; } *, *::before, *::after { transition: none !important; }');
  const light = (data, at = 0) => [0, 1, 2].reduce((sum, i) => {
    const part = data[at + i] / 255;
    return sum + [.2126, .7152, .0722][i] * (part <= .04045 ? part / 12.92 : ((part + .055) / 1.055) ** 2.4);
  }, 0);
  const contrast = (x, y) => (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  // Any CSS color as [red, green, blue, alpha].
  const paint = color => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = color; pen.fillRect(0, 0, 1, 1); return pen.getImageData(0, 0, 1, 1).data; };
  // The colors an outline can lie on: plain, translucent or a gradient. Null where only a picture can tell.
  const surfaces = element => {
    const layers = [];
    for (let node = element; node; node = node.parentElement) {
      const { backgroundColor, backgroundImage } = getComputedStyle(node);
      const stops = backgroundImage === 'none' ? [] : [...backgroundImage.matchAll(/[a-z-]*(?:rgba?|hsla?|oklab|oklch|color)\([^()]*\)|#[0-9a-f]{3,8}/gi)].map(([color]) => paint(color));
      if (backgroundImage !== 'none' && (!stops.length || /url\(|image/.test(backgroundImage))) return null;
      if (stops.length) layers.push(stops);
      const own = paint(backgroundColor);
      if (own[3]) layers.push([own]);
      if (layers.at(-1)?.every(color => color[3] === 255)) break;
    }
    if (!layers.at(-1)?.every(color => color[3] === 255)) return null;
    const over = (top, below) => [0, 1, 2].map(i => (top[i] * top[3] + below[i] * (255 - top[3])) / 255);
    return layers.reverse().slice(1).reduce((all, layer) => all.flatMap(below => layer.map(top => over(top, below))), layers[0].map(color => [...color]));
  };
  const ring = {
    // An outline on a known surface needs no picture: 2 px or more with a contrast of 3:1.
    plain() {
      const element = face(document.activeElement);
      const { outlineStyle, outlineWidth, outlineOffset, outlineColor } = getComputedStyle(element);
      if (outlineStyle !== 'solid' || parseFloat(outlineWidth) < 2) return false;
      // A box that cuts the line off, or a picture on it, needs a look.
      const reach = parseFloat(outlineOffset) + parseFloat(outlineWidth), box = element.getBoundingClientRect();
      for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
        if (getComputedStyle(node).overflow === 'visible') continue;
        const frame = node.getBoundingClientRect();
        if (box.left - reach < frame.left || box.top - reach < frame.top || box.right + reach > frame.right || box.bottom + reach > frame.bottom) return false;
      }
      const line = paint(outlineColor), under = surfaces(parseFloat(outlineOffset) < 0 ? element : element.parentElement);
      return Boolean(under && line[3] === 255 && under.every(color => contrast(light(line), light(color)) >= 3));
    },
    // The themes in which only a picture can tell.
    async unclear() {
      const themes = document.documentElement.dataset.theme ? ['dark', 'light'] : [''], now = document.documentElement.dataset.theme, unclear = [];
      for (const theme of themes) {
        if (theme) document.documentElement.dataset.theme = theme;
        if (!ring.plain()) unclear.push(theme);
      }
      if (now) document.documentElement.dataset.theme = now;
      return unclear;
    },
    start() {
      focused = /** @type {HTMLElement} */ (document.activeElement);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, bare];
      const box = face(focused).getBoundingClientRect();
      const x = Math.max(0, Math.floor(box.left - 8)), y = Math.max(0, Math.floor(box.top - 8));
      return { theme: document.documentElement.dataset.theme ?? '', clip: { x, y, width: Math.min(innerWidth, Math.ceil(box.right + 8)) - x, height: Math.min(innerHeight, Math.ceil(box.bottom + 8)) - y } };
    },
    // The next picture shows this theme; null takes the focus away for the rest.
    async next(theme) {
      if (theme === null) focused.blur();
      else if (theme) document.documentElement.dataset.theme = theme;
      await frames(2);
    },
    end(theme) {
      if (theme) document.documentElement.dataset.theme = theme;
      focused.focus({ preventScroll: true });
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => sheet !== bare);
    },
    async compare(on, off) {
      const [a, b] = await Promise.all([on, off].map(async data => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const context = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d', { willReadFrequently: true });
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height).data;
      }));
      let clear = 0;
      for (let at = 0; at < a.length; at += 4) {
        if (a[at] === b[at] && a[at + 1] === b[at + 1] && a[at + 2] === b[at + 2]) continue;
        if (contrast(light(a, at), light(b, at)) >= 3) clear++;
      }
      return clear;
    }
  };

  // What a control has opened: the controls that were not there before.
  let known = new Set();
  let shown = new Set();
  /** @type {string[]} */
  let open = [];
  /** @type {Element | null} */
  let stage = null;
  const gone = id => !byNumber[id].isConnected || !seen(byNumber[id]);
  const visible = element => seen(element) || getComputedStyle(element).display === 'contents';
  const remember = () => { stage = front(); known = new Set(list().flatMap(({ key, element }) => [key, element])); open = layers(); shown = new Set([document.body, ...document.body.querySelectorAll('*')].filter(visible)); };
  // A dialog that closed gives back what was there: that is nothing new. Nor is a page that has just been loaded.
  const fresh = () => (stage !== front() && !stage?.isConnected ? [] : list().filter(({ key, element }) => !known.has(key) && !known.has(element)).map(({ key, element }) => describe(element, key)));
  // Whether something of what a press opened starts in view, without scrolling anything.
  const startOf = ids => {
    let first = '';
    for (const id of ids) {
      let element = byNumber[id];
      while (element.parentElement && !shown.has(element.parentElement)) element = element.parentElement;
      // A text may stand before the first control.
      for (let before = element.previousElementSibling; before && !shown.has(before) && seen(before); before = before.previousElementSibling) element = before;
      const box = element.getBoundingClientRect();
      const x = box.left + box.width / 2, y = box.top + Math.min(box.height, 32) / 2;
      let fault = x < 0 || y < 0 || x > innerWidth || y > innerHeight ? 'lies outside the window' : '';
      for (let parent = element.parentElement; parent && parent !== document.body && !fault; parent = parent.parentElement) {
        const { overflowX, overflowY } = getComputedStyle(parent), frame = parent.getBoundingClientRect();
        if ((overflowX !== 'visible' || overflowY !== 'visible') && (x < frame.left || x > frame.right || y < frame.top || y > frame.bottom)) fault = `is scrolled out of ${where(parent)}`;
      }
      if (!fault) return '';
      first ||= fault;
    }
    return first;
  };
  // Dialogs, menus and lists that lie over the page, and which of them are new.
  const layers = () => [...document.querySelectorAll('dialog[open], [role="dialog"], [role="menu"], [popover]:popover-open, [aria-expanded="true"]')]
    .filter(node => seen(node) && !node.matches('[role="tooltip"]')).map(where);
  // Whether what a press opened lies over the page, not in it.
  const over = () => fresh().some(({ id }) => {
    for (let node = byNumber[id]; node; node = node.parentElement) if (node.matches('dialog, [popover]') || (!shown.has(node) && ['absolute', 'fixed'].includes(getComputedStyle(node).position))) return true;
    return false;
  });
  const overlays = () => layers().filter(layer => !open.includes(layer));

  // The field being edited, as its user knows it.
  const write = async id => {
    const field = /** @type {HTMLInputElement} */ (byNumber[id]);
    field.scrollIntoView({ block: 'center', behavior: 'instant' });
    // Scrolling closes a bubble: let it end before the focus opens one.
    await frames(2);
    field.focus({ preventScroll: true });
    field.select();
    return document.activeElement === field;
  };
  const draft = (select = false) => {
    const field = /** @type {HTMLInputElement} */ (document.activeElement);
    if (!field?.matches(FIELD)) return { field: field ? where(field) : 'nothing', value: '', selection: '' };
    let selection = '';
    try { if (select) field.setSelectionRange(1, 2); } catch { /* A number has no selection. */ }
    try { selection = `${field.selectionStart}–${field.selectionEnd}`; } catch { /* A number has no selection. */ }
    return { field: `${field.tagName} ${field.type} ${field.labels?.[0]?.textContent.trim() ?? field.getAttribute('aria-label') ?? field.name}`, value: field.value, selection };
  };

  const under = (x, y) => { const hit = document.elementFromPoint(x, y); return { id: hit ? numberOf(hit) : -1, hint: Boolean(hit?.closest('[data-hint]')) }; };
  // The bubble that opens for whatever lies under a resting pointer, or nothing.
  const uninvited = async (x, y, wait = 700) => {
    const until = performance.now() + wait;
    while (performance.now() < until) {
      // A field that the click has given the focus explains itself.
      const target = bubbles().map(targetOf).find(target => target.contains(document.elementFromPoint(x, y)) && !target.contains(document.activeElement));
      if (target) return say(target);
      await frames(1);
    }
    return '';
  };

  // What somebody sees before the late parts arrive: controls and texts in the window. Where
  // something lies on the page tells a move from a scroll.
  /** @type {Map<Element, { left: number, top: number, x: number, y: number }>} */
  let painted = new Map();
  const spot = element => {
    const { left, top } = element.getBoundingClientRect();
    let x = left, y = top;
    for (let node = element.parentElement; node; node = node.parentElement) { x += node.scrollLeft; y += node.scrollTop; }
    return { left, top, x, y };
  };
  let wide = 0;
  // Another language, another page and a new block change everything at once: that is what was asked for.
  const chapter = () => `${document.documentElement.lang} ${location.href} ${next()} ${busy()}`;
  let read = '';
  // After a press only what was there before it counts: what the press opened may still grow.
  const snapshot = (pressed = false) => {
    painted = new Map();
    read = pressed ? chapter() : '';
    wide = document.documentElement.clientWidth;
    const elements = new Set(list().map(({ element }) => element));
    const walker = document.createTreeWalker(front(), NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) if (walker.currentNode.textContent.trim() && walker.currentNode.parentElement) elements.add(walker.currentNode.parentElement);
    for (const element of elements) {
      const box = element.getBoundingClientRect();
      if ((!pressed || shown.has(element)) && box.width > 2 && box.height > 2 && box.top < innerHeight && box.bottom > 0 && box.left < innerWidth && box.right > 0 && seen(element) && !hidden(element)) painted.set(element, spot(element));
    }
  };
  // The first thing that moved stands for the others: all of them were pushed by the same part.
  const displaced = () => {
    if (read && (chapter() !== read || busy())) return null;
    const moved = [];
    // A scroll bar that comes or goes shifts a centered page by its own width at most.
    const most = 3 + Math.abs(document.documentElement.clientWidth - wide);
    for (const [element, before] of painted) {
      if (!element.isConnected || !seen(element)) continue;
      const now = spot(element);
      const by = Math.max(Math.abs(now.left - before.left), Math.abs(now.top - before.top)), laid = Math.max(Math.abs(now.x - before.x), Math.abs(now.y - before.y));
      if (by > most && laid > most) moved.push({ element, by: Math.round(by) });
    }
    moved.sort((a, b) => (a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    if (!moved.length) return null;
    const [{ element, by }] = moved;
    return { where: where(element), detail: `"${say(element)}"${moved.length > 1 ? ` and ${moved.length - 1} more` : ''} moves by ${by} px` };
  };
  // The guide of the missions marks a control ([data-coach-target].is-active) and names the step beside it.
  const marks = () => [...document.querySelectorAll('[data-coach-target].is-active')].filter(visible);
  const guides = () => marks().filter(mark => mark.querySelector('[role="note"]')).map(where);
  // A step that is still switched off waits for something beside it: there the focus belongs then.
  const placeOf = mark => (list().some(({ element }) => mark.contains(element)) ? mark : mark.closest('section') ?? mark);
  // What is wrong with the place the guide points at, after somebody asked for it.
  const guided = async (wait = 2000) => {
    // The view may still be on its way, and the focus comes with it.
    for (const until = performance.now() + wait; !marks().some(mark => placeOf(mark).contains(document.activeElement)) && performance.now() < until;) await frames(1);
    const [mark] = marks();
    if (!mark) return [['guide-misses', 'body', 'marks nothing on the page']];
    const faults = [], active = document.activeElement;
    const fault = placeOf(mark).contains(active) ? await lasting(active) : `leaves the focus on ${where(active)}`;
    if (fault) faults.push(['guide-misses', where(mark), fault]);
    const label = mark.querySelector('[role="note"]')?.getBoundingClientRect();
    if (label) for (const { element } of list()) {
      const box = face(element).getBoundingClientRect();
      const across = Math.min(box.right, label.right) - Math.max(box.left, label.left), down = Math.min(box.bottom, label.bottom) - Math.max(box.top, label.top);
      if (across > 2 && down > 2) faults.push(['guide-covers', where(mark), `the step beside the mark lies on "${say(element)}"`]);
    }
    return faults;
  };
  // A card that shows one region after the other: where the ring and the region are now.
  const tour = () => {
    const card = document.querySelector('[data-tour-stop]'), ring = document.querySelector('[data-tour-ring]');
    const region = card && document.querySelector(`[data-tour="${card.getAttribute('data-tour-stop')}"]`);
    return region && ring ? { stop: card.getAttribute('data-tour-stop'), ring: boxOf(ring), region: boxOf(region) } : null;
  };
  // Dark or light, from the color that lies behind everything.
  const tone = () => { const [color] = surfaces(document.body) ?? surfaces(document.documentElement) ?? [[0, 0, 0]]; return light(color) > .5 ? 'light' : 'dark'; };
  // Controls that announce a key, and whether one of them still says what it said.
  const shortcuts = () => list().filter(({ element }) => element.hasAttribute('aria-keyshortcuts')).map(({ key, element }) => ({ ...describe(element, key), shortcut: element.getAttribute('aria-keyshortcuts') }));
  // The links a visitor can follow from here.
  const links = () => list().filter(({ element }) => element.hasAttribute('href')).map(({ element }) => { const { pathname, hash } = new URL(/** @type {HTMLAnchorElement} */ (element).href); return { pathname, hash }; });
  // The label counts with its numbers: "Re-mine block #8" is another step than "Re-mine block #7".
  const changes = async (key, label, wait = 1000) => {
    const until = performance.now() + wait, there = () => list().some(control => control.key === key && say(control.element) === label);
    do await frames(1); while (there() && performance.now() < until);
    return !there();
  };
  // Films controls, rows, headings and pictures frame by frame while the page works on its own. Places count
  // from the card that holds them: what a card above pushes down is that card's fault.
  /** @type {Map<string, { place: string, card: string, label: string, control: boolean, picture: boolean, shots: { box: ReturnType<typeof boxOf>, from: number, to: number, start: number, time: number }[] }>} */
  let tracks = new Map();
  let filming = 0;
  const cardOf = element => { let card = null; for (let node = element; node && !node.matches('main'); node = node.parentElement) if (node.matches('section')) card = node; return card; };
  const film = () => {
    const reel = ++filming;
    tracks = new Map();
    const shoot = frame => {
      if (reel !== filming) return;
      const count = new Map(), cards = new Map();
      for (const element of document.querySelectorAll('main :is(section, button, input, select, a[href], summary, li, tr, h2, h3, svg, img, canvas)')) {
        const target = face(element), card = cardOf(element), picture = element.matches('svg, img, canvas');
        // An icon belongs to its text or control, and a part of a drawing to the drawing.
        if (picture && (element.parentElement.closest('svg') || target.getBoundingClientRect().width < 20)) continue;
        if (!card || !seen(target) || hidden(target) || (element.matches('section') && element !== card)) continue;
        if (!cards.has(card)) cards.set(card, spot(card));
        const place = where(element), label = element === card ? '' : say(element).replace(/[\d.,]+/g, '#'), control = element.matches(CONTROL) || picture;
        const { x, y } = spot(target), { width, height } = target.getBoundingClientRect(), box = { left: x - cards.get(card).x, top: y - cards.get(card).y, width, height };
        // A control is the same one when its text changes; a row is what it says. A picture is the same one
        // on the same block: each block that is found shows the one of its miner for a while.
        const drawing = picture && `${place} ${element.getAttribute('viewBox')} ${element.closest('[data-index]')?.getAttribute('data-index')}`;
        for (const name of drawing ? [drawing] : control ? [place, `${place} | ${label}`] : [`${place} | ${label}`]) {
          const n = count.get(name) ?? 0;
          count.set(name, n + 1);
          const track = tracks.get(`${name} ${n}`) ?? { place, card: where(card), label, control: Boolean(drawing) || name === place, picture, shots: [] }, last = track.shots.at(-1);
          tracks.set(`${name} ${n}`, track);
          if (last?.to === frame - 1 && !shift(last.box, box)) { last.to = frame; last.time = performance.now(); }
          else track.shots.push({ box, from: frame, to: frame, start: performance.now(), time: performance.now() });
        }
      }
      requestAnimationFrame(() => shoot(frame + 1));
    };
    shoot(0);
  };
  // What left its place in a card and returned, the farthest for all that moved with it; and which
  // controls went away and came back, when nobody did anything in between.
  const cut = alone => {
    filming++;
    const jumps = new Map(), flashes = new Map();
    for (const { place, card, label, control, picture, shots } of tracks.values()) for (const [index, shot] of shots.entries()) {
      const before = shots[index - 1], first = shots[index - 2], gone = before ? shot.start - before.time : 0;
      // A picture may come with a search and go with it. One that was there before the first must not leave in between.
      if (alone && control && before && shot.from > before.to + 1 && gone < 5000 && (!picture || shots[0].from === 0)) flashes.set(place, ['flashes', place, `"${label}" is gone for a moment and comes back`]);
      // Automatic rounds put another block into the same card: what stays for a second is content, not a jump.
      const brief = !alone || (before && before.time - before.start < 1000);
      const by = !control && first && brief && !shift(first.box, shot.box) ? shift(first.box, before.box) : 0;
      if (by > (jumps.get(card)?.by ?? 0)) jumps.set(card, { by, fault: ['jumps', card, `${label ? `"${label}" moves or grows` : 'the card grows or shrinks'} by ${by} px for a moment and goes back`] });
    }
    return [...[...jumps.values()].map(({ fault }) => fault), ...flashes.values()];
  };
  // The highest block number in a heading: that of the next block.
  const next = () => Math.max(...[...document.querySelectorAll('main h2')].map(heading => Number(/#(\d+)/.exec(heading.textContent)?.[1] ?? 0)));
  const busy = () => Boolean(document.querySelector('[aria-busy="true"]'));
  const placeholder = () => Boolean(document.querySelector('[data-loading]'));
  const focusBehind = () => (front() !== document.body && !front().contains(document.activeElement) ? where(document.activeElement) : '');

  globalThis.moves = { controls, hints, explainer, explained, bubbles: () => bubbles().map(judge), way, aim, tapped, pointed, stop, strayLine, ring, remember, gone, fresh, startOf, over, modal: () => front() !== document.body, overlays, quiet, size, grows, snapshot, displaced, guides, guided, tour, tone, links, shortcuts, changes, film, cut, next, busy, placeholder, focusBehind, write, draft, inWay, frames, under, uninvited,
    contains: (outer, inner) => Boolean(byNumber[outer]?.contains(byNumber[inner])) };
})();
