// Runs inside the page. Every rule here holds for ANY view, state, size and language, so a new
// component is covered the day it ships: subjects come from the document, never from a list of
// selectors. The runner is invariants.acceptance.mjs.
//
// Each finding is { rule, where, detail }. `where` is a short path that survives new content
// (tag and classes, no texts or indexes), so an exception can name a place with a reason.
(() => {
  const CONTROL = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="menuitem"], [tabindex="0"]';
  // Whatever deletes something says so in its look (DESIGN.md).
  const DESTRUCTIVE = '.btn-danger, .is-danger, .is-destructive, [data-destructive]';
  // Or in its words, in both languages.
  const DELETES = /^(?:reset|restart|start over|delete|remove|clear|discard|erase)\b|\b(?:zurücksetzen|neu starten|löschen|entfernen|verwerfen|leeren)$/i;
  const deletes = element => element.matches(DESTRUCTIVE) || (element.matches('button, [role="button"], [role="menuitem"]') && DELETES.test(say(element)));
  const seen = element => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const name = element => {
    const classes = [...element.classList].filter(name => !/^(is|has)-/.test(name)).slice(0, 2);
    return element.tagName.toLowerCase() + classes.map(name => `.${name}`).join('');
  };
  const where = element => {
    const path = [];
    for (let node = element; node && node !== document.body && path.length < 3; node = node.parentElement) {
      path.unshift(name(node));
    }
    return path.join(' > ');
  };
  const say = element => (element.getAttribute('aria-label') || element.textContent || element.value || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const sizeOf = element => parseFloat(getComputedStyle(element).fontSize);
  // How much transforms shrink or grow an element on the way to the screen.
  const scaleOf = element => { for (let node = element; node; node = node.parentElement) if (node.offsetWidth) return node.getBoundingClientRect().width / node.offsetWidth; return 1; };
  // Whether an element shows as a surface of its own.
  const paints = style => !/^rgba\(\d+, \d+, \d+, 0\)$|transparent/.test(style.backgroundColor) || (parseFloat(style.borderLeftWidth) > 0 && style.borderLeftStyle !== 'none');
  // Whether something stands where a box runs over the edge of another one.
  const meets = (element, box, frame) => [...document.body.querySelectorAll('*')].some(other => {
    if (other.contains(element) || element.contains(other)) return false;
    let { left: x0, top: y0, right: x1, bottom: y1 } = box;
    // Only the part that its own box lets see: the next line of a strip waits below the edge.
    for (let node = other; node && node !== document.body; node = node.parentElement) {
      if (node !== other && getComputedStyle(node).overflow === 'visible') continue;
      const { left, top, right, bottom } = node.getBoundingClientRect();
      [x0, y0, x1, y1] = [Math.max(x0, left), Math.max(y0, top), Math.min(x1, right), Math.min(y1, bottom)];
      if (x1 - x0 < 2 || y1 - y0 < 2) return false;
    }
    if (x0 >= frame.left - 1 && x1 <= frame.right + 1 && y0 >= frame.top - 1 && y1 <= frame.bottom + 1) return false;
    const drawn = other.matches('svg, img, canvas') || paints(getComputedStyle(other)) || [...other.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.nodeValue.trim());
    return drawn && seen(other) && !hiddenFromAll(other);
  });
  const clips = value => value === 'hidden' || value === 'clip';
  const scrolls = value => value === 'auto' || value === 'scroll';
  // Text for screen readers only: a 1 px box or an empty clip.
  const srOnly = (element, style = getComputedStyle(element)) => {
    // A wrapper without a box of its own hides nothing.
    if (style.display === 'contents') return false;
    const { width, height } = element.getBoundingClientRect();
    return (width <= 2 && height <= 2) || style.clipPath === 'inset(50%)' || style.clip === 'rect(0px, 0px, 0px, 0px)';
  };
  const hiddenFromAll = element => {
    for (let node = element; node; node = node.parentElement) {
      if (srOnly(node)) return true;
      if (Number(getComputedStyle(node).opacity) < .1) return true;
    }
    return false;
  };
  // The modal in front, if any: what lies behind it is out of reach on purpose.
  const front = () => [...document.querySelectorAll('dialog[open], [role="dialog"][aria-modal="true"]')].filter(seen).at(-1) ?? document.body;

  // Menus and popovers that are open now, with the control that opened them.
  const openLayers = () => [...document.querySelectorAll('[aria-expanded="true"][aria-controls]')]
    .map(trigger => ({ trigger, layer: document.getElementById(trigger.getAttribute('aria-controls')) }))
    .filter(({ layer }) => layer && ['absolute', 'fixed'].includes(getComputedStyle(layer).position));
  // Artwork may be tilted; the boxes of tilted text say little about where its letters are.
  const tilted = element => {
    for (let node = element; node && node !== document.body; node = node.parentElement) {
      const { transform, rotate } = getComputedStyle(node);
      if (rotate !== 'none' || transform.startsWith('matrix3d') || (transform !== 'none' && transform.slice(7).split(',').slice(1, 3).some(value => Math.abs(Number(value)) > .01))) return true;
    }
    return false;
  };

  // Colors and what they lie on, as numbers.
  const parts = color => {
    const [, space, values] = /^(rgba?|color)\((?:srgb )?([\d.e\s,/-]+)\)$/.exec(color) ?? [];
    if (!values) return null;
    const [r, g, b, a = 1] = values.match(/[\d.e-]+/g).map(Number);
    return space === 'color' ? [r * 255, g * 255, b * 255, a] : [r, g, b, a];
  };
  /** @type {(color: number[], ground: number[]) => number[]} */
  const over = ([r, g, b, a = 1], [x, y, z]) => [r * a + x * (1 - a), g * a + y * (1 - a), b * a + z * (1 - a)];
  const light = color => { const [r, g, b] = color.map(value => { const part = value / 255; return part <= .04045 ? part / 12.92 : ((part + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  // What an element lies on: every color a gradient below it may have there, or null where that cannot be told.
  const groundsOf = element => {
    const layers = [];
    for (let node = element; node; node = node.parentElement) {
      const { backgroundImage, backgroundColor, opacity, filter, mixBlendMode } = getComputedStyle(node), color = parts(backgroundColor);
      const stops = [...backgroundImage.matchAll(/rgba?\([^)]*\)/g)].map(([stop]) => parts(stop));
      if (/url\(|color\(|oklch|oklab|color-mix/.test(backgroundImage) || !color || opacity !== '1' || filter !== 'none' || mixBlendMode !== 'normal') return null;
      let base = null;
      if (stops.length) { if (stops.every(([, , , a = 1]) => a === 1)) base = stops; else layers.unshift(stops); }
      if (!base) { if ((color[3] ?? 1) === 1) base = [color]; else if (color[3]) layers.unshift([color]); }
      if (base) return layers.reduce((below, colors) => colors.flatMap(color => below.map(ground => over(color, ground))).slice(0, 32), base);
    }
    return null;
  };
  /** @type {(ink: number[], grounds: number[][]) => number} */
  const contrast = (ink, grounds) => Math.max(...grounds.map(ground => { const [a, b] = [light(over(ink, ground)), light(ground)]; return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); }));

  // Every text a sighted visitor can read, with a range around it.
  function* texts(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (walker.nextNode()) {
      const node = /** @type {Text} */ (walker.currentNode), element = node.parentElement;
      if (!node.data.trim() || element.closest('svg, script, style, noscript') || !seen(element) || hiddenFromAll(element)) continue;
      range.selectNodeContents(node);
      const { width, height } = range.getBoundingClientRect();
      if (width && height) yield { node, element, range };
    }
  }

  const rules = {
    // The page never scrolls sideways.
    'page-width': (_, report) => {
      const { scrollWidth } = document.documentElement;
      if (scrollWidth > innerWidth + 1) {
        const wide = [...document.body.querySelectorAll('*')].filter(node => node.getBoundingClientRect().right > innerWidth + 1 && seen(node)).at(-1);
        report(wide ?? document.body, `${scrollWidth} px in a window of ${innerWidth} px`);
      }
    },
    // Text is readable in full: nothing cuts it off except a declared ellipsis.
    'cut-text': (root, report) => {
      const cut = (element, box, content, slack) => {
        for (let parent = element; parent && parent !== document.body; parent = parent.parentElement) {
          const style = getComputedStyle(parent);
          if (scrolls(style.overflowX) || scrolls(style.overflowY) || style.position === 'fixed') return;
          if (!clips(style.overflowX) && !clips(style.overflowY)) continue;
          if (style.textOverflow === 'ellipsis' || style.webkitLineClamp !== 'none') return;
          const frame = parent.getBoundingClientRect();
          const x = Math.max(frame.left - box.left, box.right - frame.right);
          const y = Math.max(frame.top - box.top, box.bottom - frame.bottom);
          // What lies outside as a whole is hidden, not cut: a closed drawer, the next entry of a strip.
          const inside = Math.min(box.right, frame.right) - Math.max(box.left, frame.left) > 1 && Math.min(box.bottom, frame.bottom) - Math.max(box.top, frame.top) > slack;
          if (inside && ((clips(style.overflowX) && x > 2) || (clips(style.overflowY) && y > slack))) {
            report(element, `${content} is cut by ${name(parent)}: ${Math.round(Math.max(x, y))} px`);
            return;
          }
        }
      };
      // A glyph box is taller than the glyph: a line may stick out by a part of its size.
      for (const { node, element, range } of texts(root)) cut(element, range.getBoundingClientRect(), `"${node.data.trim().slice(0, 50)}"`, sizeOf(element) * .3);
      for (const icon of root.querySelectorAll(':is(button, a, summary) svg')) {
        const box = icon.getBoundingClientRect();
        if (box.width && box.height && seen(icon) && !hiddenFromAll(icon)) cut(icon, box, `The icon in "${say(icon.closest('button, a, summary'))}"`, 2);
      }
    },
    // Letters stay legible. Size 0 is an icon button that keeps its name for assistive technology.
    'small-text': (root, report) => {
      for (const { element } of texts(root)) {
        const size = sizeOf(element) * scaleOf(element);
        // One letter in a colored tile is a picture of its owner.
        if (size > 0 && size < 9.5 && element.textContent.trim().length > 1) report(element, `${Math.round(size * 10) / 10} px: "${say(element)}"`);
      }
    },
    // Whoever sees a control can press it: nothing lies on top of it.
    covered: (root, report) => {
      const places = [document.scrollingElement, ...root.querySelectorAll('*')].filter(box => box.scrollHeight > box.clientHeight || box.scrollWidth > box.clientWidth).map(box => [box, box.scrollLeft, box.scrollTop]);
      for (const control of root.querySelectorAll(CONTROL)) {
        if (control.matches(':disabled') || control.closest('[inert], [aria-hidden="true"]') || !seen(control) || hiddenFromAll(control)) continue;
        control.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const target = control.matches('input') && srOnly(control) ? control.closest('label') ?? control : control;
        // A link that wraps has several boxes; its first one is enough.
        const box = target.getClientRects()[0];
        if (!box || !box.width || !box.height) continue;
        const x = box.left + box.width / 2, y = box.top + box.height / 2;
        // A skip link waits above the page until it has the focus.
        if (y < 0 && control.matches('a[href^="#"]') && getComputedStyle(control).position !== 'static') continue;
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) {
          report(control, `"${say(control)}" cannot be scrolled into view: ${Math.round(x)}, ${Math.round(y)}`);
          continue;
        }
        const hit = document.elementFromPoint(x, y);
        const label = control.labels?.[0];
        if (hit && (target.contains(hit) || hit.contains(target) || label?.contains(hit) || hit.closest('label')?.contains(control))) continue;
        // A bubble that explains the focused control may lie over its surroundings, not over the
        // other entries of the same menu or dialog.
        const bubble = hit?.closest('[role="tooltip"], .hint-layer');
        const group = 'dialog, [role="dialog"], [role="menu"], [role="group"], nav';
        // An open menu lies over the page on purpose, but never over the button that closes it.
        if (openLayers().some(({ layer, trigger }) => layer.contains(hit) && !layer.contains(control) && trigger !== control)) continue;
        if (bubble && !(document.activeElement?.closest(group) && document.activeElement.closest(group) === control.closest(group))) continue;
        report(control, `"${say(control)}" is covered by ${hit ? where(hit) : 'nothing'}`);
      }
      for (const [box, left, top] of places) box.scrollTo({ left, top, behavior: 'instant' });
    },
    // Safari on iPhone zooms the page into a field with smaller type (DESIGN.md, "Touch").
    'field-zoom': (root, report) => {
      if (!matchMedia('(pointer: coarse)').matches) return;
      for (const field of root.querySelectorAll('input:not([type="checkbox"], [type="radio"], [type="range"], [type="hidden"]), select, textarea')) {
        const size = parseFloat(getComputedStyle(field).fontSize);
        if (seen(field) && size < 16) report(field, `${size} px`);
      }
    },
    // A word stays on one line. Hashes, keys and code wrap anywhere on purpose.
    'broken-word': (root, report) => {
      const letter = document.createRange();
      const inAddress = (text, index) => /\/\S*$/.test(text.slice(0, index)) || /^[^\s/]*\//.test(text.slice(index));
      for (const { node, element } of texts(root)) {
        if (element.closest('code, pre') || getComputedStyle(element).hyphens === 'auto') continue;
        for (const { 0: word, index } of node.data.matchAll(/[A-Za-zÄÖÜäöüß]{4,}/g)) {
          if (/^[a-f]+$/.test(word) || /^(.)\1+$/.test(word) || inAddress(node.data, index)) continue;
          // The first and the last letter: a soft hyphen before the word belongs to the line above.
          const [first, last] = [0, word.length - 1].map(offset => {
            letter.setStart(node, index + offset);
            letter.setEnd(node, index + offset + 1);
            return [...letter.getClientRects()].findLast(rect => rect.width > 0);
          });
          if (first && last && last.top > first.top + first.height / 2) { report(element, `"${word}" is broken across lines`); break; }
        }
      }
    },
    // A control says what it does in full; only names and hashes of the user may end in "…".
    'cut-label': (root, report) => {
      for (const control of root.querySelectorAll('button, summary, [role="button"], [role="tab"], a[href]')) {
        if (!seen(control) || hiddenFromAll(control)) continue;
        for (const part of [control, ...control.querySelectorAll('*')]) {
          const style = getComputedStyle(part);
          if (style.textOverflow === 'ellipsis' && clips(style.overflowX) && part.scrollWidth > part.clientWidth + 1 && seen(part)) report(part, `"${say(part)}" ends in an ellipsis`);
        }
      }
      // The same for what the app says elsewhere: two words or more are no name and no hash.
      for (const { element } of texts(root)) {
        const style = getComputedStyle(element);
        if (element.closest('button, summary, [role="button"], [role="tab"], a[href]') || !/\p{L}+\s+\S|\d\s+\p{L}/u.test(element.textContent.trim())) continue;
        if (style.textOverflow === 'ellipsis' && clips(style.overflowX) && element.scrollWidth > element.clientWidth + 1) report(element, `"${say(element)}" ends in an ellipsis`);
      }
    },
    // An icon keeps its size when the text beside it grows.
    'shrunk-icon': (root, report) => {
      for (const icon of root.querySelectorAll(':is(button, a, summary) svg:not(svg svg)')) {
        if (!seen(icon) || hiddenFromAll(icon)) continue;
        // The laid out size: artwork may be tilted by a transform.
        const { width, height } = Object.fromEntries(['width', 'height'].map(side => [side, parseFloat(getComputedStyle(icon)[side])]));
        const box = icon.viewBox?.baseVal;
        if (!width || !height || (box?.width && Math.abs(width / height - box.width / box.height) > .35 * box.width / box.height)) {
          report(icon, `${Math.round(width)} × ${Math.round(height)} px in "${say(icon.closest('button, a, summary'))}"`);
        }
      }
    },
    // A round button stays round, however long the words beside it get, and fits a finger.
    'squeezed-button': (root, report) => {
      for (const button of root.querySelectorAll('button, a[href]')) {
        if (!seen(button) || hiddenFromAll(button) || !button.querySelector('svg') || [...texts(button)].length) continue;
        const { width, height } = button.getBoundingClientRect();
        if (parseFloat(getComputedStyle(button).borderTopLeftRadius) < Math.min(width, height) / 2 - 1 || tilted(button)) continue;
        if (height > width * 1.08) report(button, `${Math.round(width)} × ${Math.round(height)} px: "${say(button)}"`);
      }
    },
    // Cards that stand side by side start their titles on one line.
    'uneven-row': (root, report) => {
      const cards = new Map();
      for (const heading of root.querySelectorAll('h2, h3')) {
        if (!seen(heading) || hiddenFromAll(heading) || heading.closest('dialog') !== root.closest('dialog')) continue;
        const card = heading.closest('section, article, li');
        if (card && !cards.has(card) && paints(getComputedStyle(card))) cards.set(card, heading);
      }
      for (const [card, heading] of cards) for (const [other, title] of cards) {
        if (!(card.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) || card.contains(other)) continue;
        const [a, b] = [card, other].map(box => box.getBoundingClientRect());
        if (Math.abs(a.top - b.top) > 1 || a.right > b.left + 1) continue;
        // One of them may take two lines: then their first lines or their middles are level.
        const [x, y] = [heading, title].map(text => text.getBoundingClientRect());
        const apart = Math.min(Math.abs(x.top - y.top), Math.abs(x.top + x.height / 2 - y.top - y.height / 2));
        if (apart > 3) report(heading, `"${say(heading)}" and "${say(title)}" stand ${Math.round(apart)} px apart in one row`);
      }
    },
    // Two texts never print over each other, nor does a pill or button over the text beside it.
    overlap: (root, report) => {
      const boxes = [];
      for (const { element, range } of texts(root)) {
        if (tilted(element)) continue;
        // Only what its scroll or clip containers let through counts.
        let frame = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity }, layer = null, pill = null;
        for (let parent = element; parent && parent !== document.body; parent = parent.parentElement) {
          const style = getComputedStyle(parent);
          if (!pill && paints(style)) pill = parent;
          if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
            const { left, top, right, bottom } = parent.getBoundingClientRect();
            frame = { left: Math.max(frame.left, left), top: Math.max(frame.top, top), right: Math.min(frame.right, right), bottom: Math.min(frame.bottom, bottom) };
          }
          // A bar, sheet or bubble with its own surface may lie over the page.
          if (!layer && style.position !== 'static' && style.position !== 'relative' && paints(style)) layer = parent;
        }
        // A large number with a tight line: the box of its font reaches past the line, its digits do not.
        const line = parseFloat(getComputedStyle(element).lineHeight);
        for (const rect of range.getClientRects()) {
          const trim = Math.max(0, (rect.height - line) / 2 || 0);
          const box = { left: Math.max(rect.left, frame.left), top: Math.max(rect.top + trim, frame.top), right: Math.min(rect.right, frame.right), bottom: Math.min(rect.bottom - trim, frame.bottom) };
          if (box.right - box.left > 2 && box.bottom - box.top > 2) boxes.push({ ...box, element, layer });
        }
        // Its own surface, when it is no higher than two lines: a card may lie under many texts.
        const surface = pill?.getBoundingClientRect();
        if (surface && surface.height < sizeOf(element) * 3 && surface.right > frame.left && surface.left < frame.right) {
          boxes.push({ left: Math.max(surface.left, frame.left), top: Math.max(surface.top, frame.top), right: Math.min(surface.right, frame.right), bottom: Math.min(surface.bottom, frame.bottom), element, layer, pill });
        }
      }
      boxes.sort((a, b) => a.top - b.top);
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length && boxes[j].top < boxes[i].bottom; j++) {
        const a = boxes[i], b = boxes[j];
        if (a.layer !== b.layer || a.element === b.element || (a.pill && b.pill) || a.pill?.contains(b.element) || b.pill?.contains(a.element)) continue;
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x > 3 && y > Math.min(a.bottom - a.top, b.bottom - b.top) * .45) report(a.element, `"${say(a.element)}" and "${say(b.element)}" (${where(b.element)}) overlap by ${Math.round(x)} × ${Math.round(y)} px`);
      }
    },
    // Every choice of a group is in view: a row that scrolls sideways hides the rest.
    'hidden-choices': (root, report) => {
      for (const group of root.querySelectorAll('nav, [role="radiogroup"], [role="tablist"], [role="group"], fieldset')) {
        if (!seen(group) || group.querySelectorAll('button, a, input, [role="tab"]').length < 2) continue;
        for (const box of [group, ...group.querySelectorAll('ul, ol, div')]) {
          if (box !== group && box.querySelectorAll('button, a, input, [role="tab"]').length < 2) continue;
          // A numbered list with a name of its own is a sequence, like the blocks of a chain: nothing to choose from.
          if (box.matches('ol[aria-labelledby], ol[aria-label]') && !box.closest('nav')) continue;
          if (scrolls(getComputedStyle(box).overflowX) && box.scrollWidth > box.clientWidth + 2 && seen(box)) report(box, `${box.scrollWidth} px of choices in ${box.clientWidth} px`);
        }
      }
      // Nobody looks for a button behind the edge of a table.
      for (const control of root.querySelectorAll(':is(table, [role="table"]) :is(a, button, input, select)')) {
        if (!seen(control) || hiddenFromAll(control)) continue;
        for (let parent = control.parentElement; parent && parent !== root; parent = parent.parentElement) {
          if (!scrolls(getComputedStyle(parent).overflowX) || parent.scrollLeft) continue;
          const out = control.getBoundingClientRect().right - parent.getBoundingClientRect().right;
          if (out > 2) report(control, `"${say(control)}" starts ${Math.round(out)} px behind the edge of ${name(parent)}`);
        }
      }
    },
    // The words of a choice stand beside its button or box: below it they belong to nothing.
    'choice-apart': (root, report) => {
      for (const input of root.querySelectorAll('label input:is([type="radio"], [type="checkbox"])')) {
        const label = input.closest('label'), box = input.getBoundingClientRect();
        if (!seen(input) || box.width < 8) continue;
        const [first] = texts(label);
        if (!first) continue;
        const [line] = first.range.getClientRects();
        if (line && (line.top >= box.bottom || line.bottom <= box.top)) report(label, `"${say(label).slice(0, 60)}" starts ${Math.round(line.top >= box.bottom ? line.top - box.top : box.top - line.top)} px away from its button`);
      }
    },
    // WCAG 2.2, 2.5.8: a target is at least 24 px, or has that much room around it.
    'target-size': (root, report) => {
      for (const control of root.querySelectorAll('button, select, summary, [role="button"], [role="tab"]')) {
        if (!seen(control) || hiddenFromAll(control) || control.closest('[aria-hidden="true"]')) continue;
        // A link or button inside a sentence follows the line height.
        if ([...control.parentElement.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.data.trim().length > 2) && getComputedStyle(control).display.startsWith('inline')) continue;
        let { width, height } = control.getBoundingClientRect();
        // An invisible ::after may widen the area that takes the press (DESIGN.md, "Touch").
        const after = getComputedStyle(control, '::after');
        if (after.content !== 'none' && after.position === 'absolute') { width = Math.max(width, parseFloat(after.width) || 0); height = Math.max(height, parseFloat(after.height) || 0); }
        if (width < 24 || height < 24) report(control, `${Math.round(width)} × ${Math.round(height)} px: "${say(control)}"`);
      }
    },
    // Safari draws a menu in the look of the system at its own height, 23 px, whatever `min-height` says.
    // Only a Mac shows that, but every browser knows that the two do not go together.
    'height-ignored': (root, report) => {
      for (const menu of root.querySelectorAll('select:not([multiple])')) {
        const { appearance, minHeight } = getComputedStyle(menu);
        if (seen(menu) && appearance !== 'none' && parseFloat(minHeight) > 0) report(menu, `min-height ${minHeight} needs appearance: none, or Safari ignores it`);
      }
    },
    // A card, button or bubble holds its text: nothing runs over its edge. A box without a frame
    // may let it run into free room, but not onto what stands there.
    spill: (root, report) => {
      for (const { element, range } of texts(root)) {
        const box = range.getBoundingClientRect();
        for (let parent = element; parent && parent !== document.body; parent = parent.parentElement) {
          const style = getComputedStyle(parent);
          if (style.overflowX !== 'visible' || style.overflowY !== 'visible') break;
          if (style.display === 'contents' || (style.display.startsWith('inline') && !/inline-(flex|block|grid)/.test(style.display))) continue;
          const framed = paints(style);
          const frame = parent.getBoundingClientRect();
          const x = Math.max(frame.left - box.left, box.right - frame.right);
          const y = Math.max(frame.top - box.top, box.bottom - frame.bottom);
          const out = framed ? x > 2 || y > sizeOf(element) * .3 : (x > sizeOf(element) * .5 || y > sizeOf(element) * .6) && meets(element, box, frame);
          if (out) { report(element, `"${say(element)}" runs ${Math.round(Math.max(x, y))} px out of ${name(parent)}`); break; }
          if (framed || ['fixed', 'absolute'].includes(style.position)) break;
        }
      }
    },
    // What opens on top of the page lies inside the window.
    'outside-window': (_, report) => {
      for (const layer of document.querySelectorAll('dialog[open], [role="dialog"], [role="menu"], [role="tooltip"], [popover]:popover-open, [aria-expanded="true"] + [class*="menu"]')) {
        if (!seen(layer) || hiddenFromAll(layer)) continue;
        const { left, top, right, bottom, width, height } = layer.getBoundingClientRect();
        if (!width || !height) continue;
        // A bubble of something that is scrolled out of sight is out of sight with it.
        const anchor = layer.parentElement.getBoundingClientRect();
        if (getComputedStyle(layer).position === 'absolute' && (anchor.right < 0 || anchor.left > innerWidth || anchor.bottom < 0 || anchor.top > innerHeight)) continue;
        const out = Math.max(-left, right - innerWidth, -top, bottom - innerHeight);
        // An explanation leaves the window together with what it explains.
        if (layer.matches('[role="tooltip"]') && (right < 0 || left > innerWidth || bottom < 0 || top > innerHeight)) continue;
        if (out > 1) report(layer, `${Math.round(out)} px outside the window (${Math.round(left)}, ${Math.round(top)}, ${Math.round(right)}, ${Math.round(bottom)})`);
        else if (layer.matches('dialog:modal') && height < innerHeight * .8 && width < innerWidth * .8) {
          const off = Math.max(Math.abs(left + right - innerWidth), Math.abs(top + bottom - innerHeight)) / 2;
          if (off > 24) report(layer, `${Math.round(off)} px off the middle of the window`);
        }
      }
    },
    // Bars and notices leave the window to the content.
    'pushed-down': (_, report) => {
      const main = document.querySelector('main');
      if (!main || front() !== document.body) return;
      const start = main.getBoundingClientRect().top + scrollY;
      if (start > innerHeight * .5) report(main, `the content starts at ${Math.round(start)} px of ${innerHeight} px`);
      for (const bar of document.body.querySelectorAll('*')) {
        const { position } = getComputedStyle(bar);
        if ((position !== 'fixed' && position !== 'sticky') || !seen(bar) || bar.matches('dialog, [role="dialog"], [role="tooltip"], [aria-hidden="true"]') || hiddenFromAll(bar)) continue;
        const { width, height } = bar.getBoundingClientRect();
        if (width > innerWidth * .5 && height > innerHeight * .34 && bar.contains(document.elementFromPoint(innerWidth / 2, bar.getBoundingClientRect().top + height / 2))) report(bar, `stays in front with ${Math.round(height)} px of ${innerHeight} px`);
      }
    },
    // The one main action of a view is on the first screen.
    'first-screen': (root, report) => {
      const probe = Object.assign(document.createElement('i'), { style: 'background-color: var(--blue)' });
      document.body.append(probe);
      const filled = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const page = front() === document.body;
      const buttons = [...(page ? document.querySelectorAll('main button') : root.querySelectorAll('button'))].filter(button => seen(button) && !hiddenFromAll(button));
      const action = buttons.find(button => button.matches('.btn-primary') || getComputedStyle(button).backgroundColor === filled);
      if (!action) return;
      const end = button => button.getBoundingClientRect().bottom + (page ? scrollY : 0);
      const limit = page ? innerHeight : Math.min(innerHeight, root.getBoundingClientRect().bottom);
      if (end(action) <= limit + 1) return;
      if (page && !action.matches('.btn-primary')) {
        // In a lesson the picture comes first. There the card with the action begins in view, or a
        // shortcut leads to it (StageJump.jsx). A lower window shows the picture only.
        const card = (action.closest('section, article, form') ?? action).getBoundingClientRect();
        if (innerHeight < 600 || card.top + scrollY < innerHeight - 24 || buttons.some(button => button.matches('.stage-jump') && end(button) <= limit)) return;
      }
      report(action, `"${say(action)}" ends at ${Math.round(end(action))} px of ${Math.round(limit)} px`);
    },
    // A radio button or checkbox keeps its shape and stands beside its text.
    'stretched-choice': (root, report) => {
      for (const choice of root.querySelectorAll('input[type="radio"], input[type="checkbox"]')) {
        if (!seen(choice) || hiddenFromAll(choice)) continue;
        const { width, height } = choice.getBoundingClientRect();
        if (getComputedStyle(choice).appearance !== 'none' && (width > height * 1.6 || height > width * 1.6)) report(choice, `${Math.round(width)} × ${Math.round(height)} px`);
      }
    },
    // The current entry of a list or course is in view when the list opens. Whoever scrolled that list
    // to another entry (`reach`) left the current one on purpose.
    'current-hidden': (root, report) => {
      for (const current of root.querySelectorAll('[aria-current]:not([aria-current="false"])')) {
        if (!seen(current) || hiddenFromAll(current)) continue;
        const box = current.getBoundingClientRect();
        for (let parent = current.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
          const style = getComputedStyle(parent);
          if ((!scrolls(style.overflowX) && !scrolls(style.overflowY)) || leftByHand.has(parent)) continue;
          const frame = parent.getBoundingClientRect();
          if (box.top > frame.bottom - 8 || box.bottom < frame.top + 8 || box.left > frame.right - 8 || box.right < frame.left + 8) report(current, `"${say(current)}" is scrolled out of ${name(parent)}`);
        }
      }
    },
    // What overflows can be scrolled with a finger.
    'dead-scroller': (root, report) => {
      if (!matchMedia('(pointer: coarse)').matches) return;
      for (const box of root.querySelectorAll('*')) {
        const style = getComputedStyle(box);
        if (scrolls(style.overflowX) && box.scrollWidth > box.clientWidth + 2 && style.pointerEvents === 'none' && seen(box)) report(box, `${box.scrollWidth} px in ${box.clientWidth} px, but it takes no touch`);
      }
    },
    // The buttons of one group stand in one row, or in even rows.
    'broken-group': (root, report) => {
      const NAMED = ':is([role="group"], [role="radiogroup"], [role="tablist"], [role="toolbar"], fieldset)';
      for (const group of root.querySelectorAll('div, span, nav, fieldset, ul')) {
        if (!(group.matches(NAMED) || group.parentElement.matches(NAMED)) || !seen(group) || hiddenFromAll(group)) continue;
        const items = [...group.children].filter(child => child.matches('button, label') && seen(child) && getComputedStyle(child).position !== 'absolute');
        if (items.length < 2 || getComputedStyle(group).display.includes('grid')) continue;
        const rows = new Map();
        for (const item of items) { const middle = Math.round((item.getBoundingClientRect().top + item.getBoundingClientRect().bottom) / 16); rows.set(middle, (rows.get(middle) ?? 0) + 1); }
        const counts = [...rows.values()];
        if (counts.length > 1 && Math.max(...counts) > 1 && counts.at(-1) === 1) report(group, `${items.length} choices in rows of ${counts.join(' and ')}`);
      }
    },
    // Numbers are written the way the language around them writes them. A version has two dots, a
    // date too, and a thousand has three digits behind the mark.
    'number-format': (root, report) => {
      const FOREIGN = { de: /(?<![\d.,\p{L}-])(?:0\.\d+|\d+\.(?!\d{3}(?!\d))\d+)(?![\d.\p{L}])/u, en: /(?<![\d.,\p{L}-])(?:0,\d+|\d+,(?!\d{3}(?!\d))\d+)(?![\d,\p{L}])/u };
      const judge = (element, text) => {
        if (element.closest('code, pre, [translate="no"]')) return;
        const foreign = FOREIGN[element.closest('[lang]')?.lang.slice(0, 2)]?.exec(text);
        if (foreign) report(element, `"${foreign[0]}" is written like in another language: "${text.trim().slice(0, 60)}"`);
      };
      for (const { node, element } of texts(root)) judge(element, node.data);
      // Text that the style sheet writes from an attribute, such as the change beside a balance.
      for (const element of root.querySelectorAll('*')) for (const part of ['::before', '::after']) {
        const [, attribute, text] = /^(?:attr\(([\w-]+)\)|"(.*)")$/.exec(getComputedStyle(element, part).content) ?? [];
        if (attribute || text) judge(element, text ?? element.getAttribute(attribute) ?? '');
      }
    },
    // Text stands out from what it lies on, in every state: WCAG 1.4.3. On a gradient the best of its
    // colors counts, so what is reported fails wherever it stands. Pictures are left out.
    'faint-text': (root, report) => {
      const pictures = [...root.querySelectorAll('*')].filter(node => node.matches('img, canvas, video, svg') || [null, '::before', '::after'].some(part => /url\(/.test(getComputedStyle(node, part).backgroundImage)))
        .map(picture => picture.getBoundingClientRect()).filter(box => box.width > 30 && box.height > 30);
      for (const { element, range } of texts(root)) {
        if (element.closest(':disabled, [aria-disabled="true"], [inert], label:has(:disabled)')) continue;
        const style = getComputedStyle(element), ink = parts(style.color), { left, top, width, height } = range.getBoundingClientRect();
        const x = left + width / 2, y = top + height / 2;
        if (!ink || pictures.some(box => x > box.left && x < box.right && y > box.top && y < box.bottom)) continue;
        const grounds = groundsOf(element), size = sizeOf(element);
        if (!grounds) continue;
        const ratio = contrast(ink, grounds);
        const least = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
        if (ratio < least - .05) report(element, `"${say(element)}" has a contrast of ${ratio.toFixed(2)}, not ${least}`);
      }
    },
    // Where a field to write in begins is seen before it has the focus (WCAG 1.4.11), and its example can be
    // read in every browser: their own gray for it is too faint.
    'faint-field': (root, report) => {
      for (const field of root.querySelectorAll('input:not([type]), input[type="text"], input[type="number"], textarea, select')) {
        const style = getComputedStyle(field);
        if (!seen(field) || hiddenFromAll(field) || field.disabled || field.readOnly || field.matches(':focus, [inert] *')) continue;
        const edge = parts(style.borderLeftColor), ground = field.parentElement && groundsOf(field.parentElement), fill = groundsOf(field);
        if (!edge || !ground || !fill) continue;
        // A field without a line of its own says in another way that it can be changed, as the name with the pencil does.
        if (parseFloat(style.borderLeftWidth)) {
          const least = Math.min(contrast(edge, ground), contrast(edge, fill));
          if (least < 2.95) report(field, `the edge of this field has a contrast of ${least.toFixed(2)}, not 3`);
        }
        const sample = 'placeholder' in field && field.placeholder && !field.value ? getComputedStyle(field, '::placeholder') : null, ink = sample && parts(sample.color);
        if (!sample || !ink) continue;
        ink[3] = (ink[3] ?? 1) * Number(sample.opacity);
        const readable = contrast(ink, fill);
        if (readable < 4.45) report(field, `the example "${field.placeholder}" has a contrast of ${readable.toFixed(2)}, not 4.5`);
      }
    },
    // Tab and a screen reader follow the page source, the eye follows the screen: what comes later in the
    // source never stands above what comes before it.
    'reading-order': (root, report) => {
      for (const parent of root.querySelectorAll('*')) {
        if (parent.childElementCount < 2 || !/flex|grid/.test(getComputedStyle(parent).display)) continue;
        const parts = [...parent.children].filter(part => seen(part) && !/absolute|fixed|sticky/.test(getComputedStyle(part).position) && [part, ...part.querySelectorAll(CONTROL)].some(control => control.matches(CONTROL) && control.tabIndex >= 0 && seen(control)));
        parts.forEach((part, index) => {
          const box = part.getBoundingClientRect(), before = parts.slice(0, index).find(other => { const { top } = other.getBoundingClientRect(); return box.height > 0 && box.bottom <= top + 1; });
          if (before) report(part, `stands above ${name(before)} on the screen but comes after it with Tab`);
        });
      }
    },
    // Assistive technology follows ids: each one exists.
    'missing-id': (_, report) => {
      for (const attribute of ['aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-activedescendant', 'for']) {
        for (const element of document.querySelectorAll(`[${attribute}]`)) {
          const missing = element.getAttribute(attribute).split(/\s+/).filter(id => id && !document.getElementById(id));
          if (missing.length) report(element, `${attribute} names ${missing.join(', ').replace(/[«»:].*?[«»:]/g, '#')}, which is not on the page`);
        }
      }
    },
    // One main heading names the page.
    'one-h1': (_, report) => {
      const headings = [...document.querySelectorAll('h1')].filter(heading => heading.checkVisibility() && heading.textContent.trim());
      if (headings.length !== 1) report(document.querySelector('main') ?? document.body, `${headings.length} main headings`);
    },
    // Voice control finds a control by the words it shows.
    'name-mismatch': (root, report) => {
      const plain = text => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      for (const control of root.querySelectorAll(CONTROL)) {
        const label = control.getAttribute('aria-label') ?? control.getAttribute('aria-labelledby')?.split(/\s+/).map(id => document.getElementById(id)?.textContent ?? '').join(' ');
        if (!label || control.matches('input, select, textarea') || !seen(control) || hiddenFromAll(control)) continue;
        const shown = plain([...texts(control)].filter(({ element }) => !element.closest('[aria-hidden="true"]')).map(({ node }) => node.data).join(' '));
        // Names and short labels only; pieces of a hash are not spoken. The first word is what people
        // say; numbers and states behind it may change all the time.
        const words = shown.split(' ').filter(word => !(/\d/.test(word) && /^[\da-f]{3,}$/.test(word)));
        if (shown && words.length && words.length <= 3 && !plain(label).split(' ').includes(words[0])) report(control, `shows "${shown}", is called "${label.slice(0, 60)}"`);
      }
    }
  };

  // Every control a visitor can use now, with a key that finds it again after a render.
  const controls = () => {
    const count = new Map();
    return [...front().querySelectorAll(CONTROL)].filter(control => !control.matches(':disabled') && !control.closest('[inert], [aria-hidden="true"]') && seen(control) && !hiddenFromAll(control)).map(element => {
      const base = `${where(element)} | ${(element.getAttribute('aria-label') || element.textContent || element.getAttribute('name') || '').trim().replace(/\d+/g, '#').replace(/\s+/g, ' ').slice(0, 40)}`;
      const n = count.get(base) ?? 0;
      count.set(base, n + 1);
      return { key: n ? `${base} (${n})` : base, element };
    });
  };
  // Fields are typed into, not pressed; a link that leaves the app is somebody else's page.
  const pressable = element => !element.matches('input, select, textarea') && element.matches('a, button, summary, [role]') && (element.getAttribute('href') ?? '#').startsWith('#');
  const presses = () => controls().filter(({ element }) => pressable(element)).map(({ key }) => key);
  // Where the keyboard is, and whether the visitor can see it.
  const focus = () => {
    const element = document.activeElement;
    if (!element || element === document.body || element === document.documentElement) return { lost: true, where: 'body' };
    // A radio button drawn by its label shows the focus there.
    const shown = element.matches('input') && !seen(element) ? element.closest('label') ?? element : element;
    const box = shown.getClientRects()[0];
    return { lost: false, where: where(element), visible: Boolean(box && seen(shown)), modal: Boolean(element.closest('dialog[open], [role="dialog"]')), destructive: deletes(element) };
  };
  // A rough picture of the page: what is there and open, without texts that change by themselves.
  const look = () => `${location.href} ${document.documentElement.lang} ${document.documentElement.dataset.theme} ${document.querySelectorAll('dialog[open], [role="dialog"]').length} ${[...document.querySelectorAll('[aria-expanded], [aria-pressed], [aria-checked], [aria-current]')].filter(seen).map(node => ['expanded', 'pressed', 'checked', 'current'].map(name => node.getAttribute(`aria-${name}`) ?? '').join('')).join('|')} ${document.querySelectorAll('main *').length}`;
  // The same with what lies in front: two dialogs are two scenes, although the page behind them is one.
  const scene = () => {
    const box = front();
    const title = box === document.body ? '' : say(box.querySelector('h1, h2, h3') ?? box).replace(/[\d.,]+/g, '#');
    return `${look()} ${title} ${box.querySelectorAll('*').length}`;
  };
  // What the page is like for whoever pressed the control with this key.
  const state = key => {
    const control = controls().find(entry => entry.key === key)?.element;
    const heading = [...document.querySelectorAll('main h1, main h2')].find(node => seen(node) && !hiddenFromAll(node))?.getBoundingClientRect();
    return { url: location.href, heading: !heading || (heading.top >= -1 && heading.bottom <= innerHeight), size: `${innerWidth} ${document.documentElement.lang}`, scroll: scrollY, look: look(), scene: scene(), modal: front() !== document.body, focus: focus(), expanded: control?.getAttribute('aria-expanded') ?? null };
  };
  /** The lists that `reach` scrolled. */
  const leftByHand = new WeakSet();
  // Puts the focus on a control the way a keyboard user finds it.
  const reach = key => {
    const control = controls().find(entry => entry.key === key)?.element;
    if (!control) return null;
    const lists = [];
    for (let parent = control.parentElement; parent && parent !== document.body; parent = parent.parentElement) lists.push({ parent, top: parent.scrollTop, left: parent.scrollLeft });
    control.scrollIntoView({ block: 'center', behavior: 'instant' });
    for (const { parent, top, left } of lists) if (parent.scrollTop !== top || parent.scrollLeft !== left) leftByHand.add(parent);
    /** @type {HTMLElement} */ (control).focus();
    return { ...state(key), destructive: deletes(control) };
  };

  // Every option of a group that is not the chosen one now; choose() picks it.
  const choices = () => [...document.querySelectorAll('[role="radiogroup"], [role="tablist"], [role="group"], fieldset')].filter(group => seen(group) && !hiddenFromAll(group)).flatMap((group, index) => {
    const options = [...group.querySelectorAll('input[type="radio"]:not(:checked, :disabled), [role="radio"][aria-checked="false"], [role="tab"][aria-selected="false"], button[aria-pressed="false"]:not(:disabled)')];
    if (options.length) group.setAttribute('data-invariants', String(index));
    return options.map((option, n) => { option.setAttribute('data-invariants-option', `${index} ${n}`); return { group: String(index), option: `${index} ${n}`, name: say(option.closest('label') ?? option) }; });
  });
  const choose = ({ group, option }) => {
    const element = document.querySelector(`[data-invariants-option="${option}"]`);
    if (!element || !document.querySelector(`[data-invariants="${group}"]`)) return false;
    /** @type {HTMLElement} */ (element).click();
    return true;
  };
  // Picks the first option of every question that has no answer yet.
  const answer = () => {
    const GROUP = '[role="radiogroup"], [role="group"], fieldset', OPTION = 'input[type="radio"], [role="radio"], button[aria-pressed]';
    for (const group of document.querySelectorAll(GROUP)) {
      const options = [...group.querySelectorAll(OPTION)].filter(option => option.closest(GROUP) === group && !option.matches(':disabled'));
      if (seen(group) && options.length > 1 && !options.some(option => option.matches(':checked, [aria-checked="true"], [aria-pressed="true"]'))) /** @type {HTMLElement} */ (options[0]).click();
    }
  };
  // The cards in which texts change by themselves within a second, and those that show none of it.
  const moving = async () => {
    const changed = new Set();
    const observer = new MutationObserver(records => { for (const { target } of records) if (target.nodeType === Node.TEXT_NODE) changed.add(target.parentElement); });
    observer.observe(document.querySelector('main') ?? document.body, { characterData: true, subtree: true });
    await new Promise(resolve => setTimeout(resolve, 1000));
    observer.disconnect();
    const cards = new Map(), partly = new Set();
    for (const element of changed) {
      if (!element?.isConnected || !seen(element) || hiddenFromAll(element)) continue;
      const { top, bottom } = element.getBoundingClientRect();
      const card = element.closest('section, article, [role="region"]') ?? document.body;
      const visible = top + scrollY >= 0 && bottom + scrollY <= innerHeight;
      cards.set(card, cards.get(card) || visible);
      if (!visible) partly.add(card);
    }
    return { cards: cards.size, hidden: [...cards].filter(([, visible]) => !visible).map(([card]) => where(card)), partly: [...partly].map(where) };
  };

  // The menus of the bars, each opened once: whether they lie inside the window.
  const menus = async () => {
    const found = [], drawn = () => new Promise(resolve => { requestAnimationFrame(() => requestAnimationFrame(resolve)); });
    for (const opener of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('header [aria-expanded="false"]'))) {
      if (!seen(opener) || opener.matches(':disabled')) continue;
      opener.click();
      await drawn();
      found.push(...invariants(['outside-window']));
      if (opener.getAttribute('aria-expanded') === 'true') opener.click();
      await drawn();
    }
    return found;
  };
  // The parts of a drawing and how much of its width each one takes: a drawing scales with its box,
  // so the same part has the same share wherever it stands. The box is the nearest container.
  const drawn = () => {
    const parts = {};
    for (const part of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[class]'))) {
      if (getComputedStyle(part).position !== 'absolute' || !part.offsetWidth || !part.classList.length || say(part) || !seen(part)) continue;
      let box = part.parentElement;
      while (box && getComputedStyle(box).containerType === 'normal') box = box.parentElement;
      if (!box || box.offsetWidth < 40 || Math.abs(box.offsetWidth - box.offsetHeight) > box.offsetWidth * .05) continue;
      parts[`${box.classList[0]} > ${part.classList[0]}`] = Math.round(part.offsetWidth / box.offsetWidth * 100);
    }
    return parts;
  };

  // Text twice as large, the way a phone enlarges it: every text, whatever unit its size has.
  const enlarge = () => {
    const sizes = [...document.querySelectorAll('body *')].map(element => ({ element, ...pick(getComputedStyle(element)) }));
    for (const { element, size, line } of sizes) {
      /** @type {HTMLElement} */ (element).style.fontSize = `${size * 2}px`;
      if (line) /** @type {HTMLElement} */ (element).style.lineHeight = `${line * 2}px`;
    }
  };
  const pick = ({ fontSize, lineHeight }) => ({ size: parseFloat(fontSize), line: parseFloat(lineHeight) || 0 });

  // The largest number among the texts that changed since the last call.
  const before = new WeakMap();
  const count = () => {
    let most = 0;
    for (const { element } of texts(document.body)) {
      const text = element.textContent;
      if (before.has(element) && before.get(element) !== text) for (const [number] of text.matchAll(/\d{1,3}(?:[.,]\d{3})+/g)) most = Math.max(most, Number(number.replace(/\D/g, '')));
      before.set(element, text);
    }
    return most;
  };

  // How many rows each line of controls takes now.
  const rows = () => {
    const found = {};
    for (const box of front().querySelectorAll('*')) {
      const style = getComputedStyle(box);
      if (!style.display.endsWith('flex') || style.flexWrap !== 'wrap' || style.flexDirection !== 'row' || !seen(box) || hiddenFromAll(box) || !box.querySelector('a, button, select')) continue;
      let count = 0, bottom = -Infinity;
      const items = [...box.children].filter(seen).map(item => item.getBoundingClientRect()).sort((a, b) => a.top - b.top);
      for (const item of items) { if (item.top >= bottom - 1) count++; bottom = Math.max(bottom, item.bottom); }
      const key = `${where(box)} | ${say(box).replace(/[\d.,]+/g, '#')}`;
      if (items.length > 1) found[key] = { rows: count, width: box.clientWidth };
    }
    return found;
  };

  // The controls that a press leaves as they are keep their height: a button that only becomes the
  // main one is no reason for the rows around it to move. A tile may stretch and a text may wrap or get longer:
  // only a new frame or least height counts, and only when the control really is taller or lower.
  /** @type {Map<Element, { text: string, frame: number[], height: number }>} */
  let frames = new Map();
  const frameOf = element => { const style = getComputedStyle(element); return [[style.paddingTop, style.paddingBottom, style.borderTopWidth, style.borderBottomWidth], [style.minHeight]].map(values => values.reduce((sum, value) => sum + (parseFloat(value) || 0), 0)); };
  const measure = () => { frames = new Map([...document.querySelectorAll('button, a[href], select')].filter(seen).map(element => [element, { text: element.textContent, frame: frameOf(element), height: element.getBoundingClientRect().height }])); };
  const resized = () => [...frames].filter(([element, { text, frame, height }]) => element.isConnected && seen(element) && element.textContent === text
    && frameOf(element).some((value, index) => Math.abs(value - frame[index]) > 1) && Math.abs(element.getBoundingClientRect().height - height) > 1)
    .map(([element, { height }]) => ({ where: where(element), text: say(element).slice(0, 60), from: Math.round(height), to: Math.round(element.getBoundingClientRect().height) }));

  // The last size inside a media query and the first one outside, for each limit it sets.
  const sidesOf = (query, side) => [...query.matchAll(new RegExp(`(max-${side}:|min-${side}:|${side}\\s*[<>]=?)\\s*([\\d.]+)px`, 'g'))].map(([, edge, value]) =>
    edge.startsWith('min') || edge.includes('>') ? { inside: Math.ceil(Number(value)), outside: Math.ceil(Number(value)) - 1 } : { inside: Math.floor(Number(value)), outside: Math.floor(Number(value)) + 1 });
  // Windows just inside and just outside each layout that asks for a width and a height.
  const corners = () => {
    const found = new Map();
    const walk = rules => {
      for (const rule of rules) {
        if (rule instanceof CSSMediaRule) for (const query of rule.conditionText.split(',')) {
          for (const width of sidesOf(query, 'width')) for (const height of sidesOf(query, 'height')) {
            for (const size of [[width.inside, height.inside], [width.outside, height.inside], [width.inside, height.outside]]) found.set(String(size), size);
          }
        }
        if ('cssRules' in rule) walk(/** @type {CSSGroupingRule} */ (rule).cssRules);
      }
    };
    for (const sheet of document.styleSheets) walk(sheet.cssRules);
    return [...found.values()].filter(([width, height]) => width >= 320 && height >= 320).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  };
  // The window widths (or heights) on both sides of every breakpoint that styles something on this page.
  const sizes = side => {
    const found = new Set();
    const used = selector => { try { return Boolean(document.querySelector(selector.replace(/::?[\w-]+(\([^)]*\))?/g, '') || '*')); } catch { return true; } };
    const walk = (rules, edges) => {
      for (const rule of rules) {
        if (rule instanceof CSSStyleRule) { if (edges.length && used(rule.selectorText)) for (const edge of edges) found.add(edge); }
        else if ('cssRules' in rule) walk(/** @type {CSSGroupingRule} */ (rule).cssRules, rule instanceof CSSMediaRule ? [...edges, ...edgesOf(rule.conditionText)] : edges);
      }
    };
    const edgesOf = query => sidesOf(query, side).flatMap(({ inside, outside }) => [inside, outside]);
    for (const sheet of document.styleSheets) walk(sheet.cssRules, []);
    return [...found].filter(size => size >= 320 && size <= 2560).sort((a, b) => a - b);
  };

  const invariants = (only = Object.keys(rules)) => {
    const findings = [];
    const root = front();
    for (const rule of only) {
      rules[rule](root, (element, detail) => findings.push({ rule, where: where(element), detail }));
    }
    return findings;
  };
  globalThis.invariants = Object.assign(invariants, { rules: Object.keys(rules), presses, look, state, reach, measure, resized, sizes, corners, choices, choose, answer, moving, count, rows, menus, drawn, enlarge });
})();
