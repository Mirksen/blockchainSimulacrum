/**
 * What has to hold for all style sheets together, or for the CSS as it is published. Rules that
 * need only one file are in `stylelint.config.js` and `lint/css/`. Every test here reads all
 * CSS files it finds, so a new file or component is covered from its first line.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import stylelint from 'stylelint';
import { build } from 'vite';
import { describe, expect, it } from 'vitest';
import { COLOR_KEYS } from '../../components/workbench/minerColors';

// The CSS parser of stylelint, so that both read the files in the same way.
const postcss = createRequire(createRequire(import.meta.url).resolve('stylelint'))('postcss');

const web = fileURLToPath(new URL('../../..', import.meta.url));
const src = join(web, 'src');
const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((file) => /\.(css|jsx?)$/.test(file) && !file.includes('__tests__')).sort();
const read = (file) => readFileSync(join(src, file), 'utf8');

const sheets = files.filter((file) => file.endsWith('.css')).map((file) => ({ file, root: postcss.parse(read(file)) }));
const scripts = files.filter((file) => /\.jsx?$/.test(file)).map((file) => ({ file, code: read(file) }));

const squash = (text) => text.replace(/\s+/g, ' ').replace(/ ?([:,>+~()]) ?/g, '$1').trim();
const parents = (node) => (node.parent && node.parent.type !== 'root' ? [...parents(node.parent), node.parent] : []);
const inKeyframes = (rule) => rule.parent.type === 'atrule' && /keyframes$/.test(rule.parent.name);
const inQuery = (node, params) => parents(node).some((parent) => parent.type === 'atrule' && params.test(parent.params));
const at = (file, node) => `${file}:${node.source.start.line}`;
/** Splits a value or selector list at top level, not inside brackets. */
const split = (text, separator) => postcss.list.split(text, [separator], separator === ',');

/** Every rule outside @keyframes, with its own declarations. */
const rules = sheets.flatMap(({ file, root }) => {
  const found = [];
  root.walkRules((rule) => {
    if (!inKeyframes(rule)) found.push({ file, rule, own: rule.nodes.filter((node) => node.type === 'decl') });
  });
  return found;
});
/** Every declaration, also those in @keyframes. */
const declarations = sheets.flatMap(({ file, root }) => {
  const found = [];
  root.walkDecls((node) => { found.push({ file, node }); });
  return found;
});

// --- Colours -----------------------------------------------------------------------------------

/** The tokens of both themes, as `styles/tokens.css` defines them. */
const themes = { dark: {}, light: {} };
for (const { file, rule, own } of rules) {
  if (file !== join('styles', 'tokens.css')) continue;
  for (const { prop, value } of own) {
    if (rule.selector === ':root') { themes.dark[prop] = value; themes.light[prop] ??= value; }
    if (rule.selector === 'html[data-theme="light"]') themes.light[prop] = value;
  }
}

/** A colour value as [red, green, blue, alpha], or null for what is no single known colour. */
function colour(value, theme) {
  const text = value.trim();
  const named = { white: '#fff', black: '#000', transparent: '#0000' }[text] ?? text;
  if (/^#[\da-f]{3,8}$/i.test(named)) {
    const digits = named.length < 6 ? [...named.slice(1)].map((digit) => digit + digit) : named.slice(1).match(/../g);
    const [red, green, blue, alpha = 255] = digits.map((pair) => Number.parseInt(pair, 16));
    return [red, green, blue, alpha / 255];
  }
  const [, name, inner] = named.match(/^(rgba?|var|color-mix)\((.*)\)$/s) ?? [];
  if (name === 'var') {
    const [token, fallback] = split(inner, ',');
    const used = themes[theme][token] ?? fallback;
    return used === undefined ? null : colour(used, theme);
  }
  if (name === 'color-mix') {
    const [, first, second] = split(inner, ',').map((part) => part.match(/^(.*?)(?:\s+([\d.]+)%)?$/s));
    const [a, b] = [colour(first[1], theme), colour(second[1], theme)];
    if (!a || !b) return null;
    const share = first[2] !== undefined ? first[2] / 100 : 1 - (second[2] ?? 50) / 100;
    const alpha = a[3] * share + b[3] * (1 - share);
    return [...[0, 1, 2].map((i) => (alpha ? (a[i] * a[3] * share + b[i] * b[3] * (1 - share)) / alpha : 0)), alpha];
  }
  if (name) {
    const [red, green, blue, alpha = 1] = inner.split(/[\s,/]+/).map(Number);
    return [red, green, blue, alpha];
  }
  return null;
}
const over = (top, below) => [0, 1, 2].map((i) => top[i] * top[3] + below[i] * (1 - top[3]));
const luminance = (rgb) => {
  const [red, green, blue] = rgb.map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};
/** WCAG contrast of a text colour on a fill that lies on an opaque surface. */
function contrast(text, fill, surface) {
  const ground = over(fill, surface);
  const [light, dark] = [luminance(over(text, [...ground, 1])), luminance(ground)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

describe('text can be read in both themes', () => {
  const inTheme = (token, theme) => colour(`var(${token})`, theme);
  const surfaces = Object.keys(themes.dark).filter((token) => /^--(bg|panel)(-\d+)?$/.test(token));
  const NO_TEXT = ['--link-dot']; // the lines and dots between blocks
  // The housing of a block and its light: its display is dark in both themes (web/DESIGN.md, Foundation).
  const ON_THE_BLOCK = /^--(polar|seal|lamp|forge|nova|blk|bitcoin)\b/;
  // Every other token used as a text colour. `--on-…` stands on a fill and is checked with it below.
  const textTokens = [...new Set(rules.flatMap(({ own }) => own
    .filter(({ prop }) => prop === 'color')
    .map(({ value }) => value.match(/^var\((--[\w-]+)\)$/)?.[1])))]
    .filter((token) => token in themes.dark && !token.startsWith('--on-') && !NO_TEXT.includes(token) && !ON_THE_BLOCK.test(token));

  /** The pairs below 4.5:1 must be exactly the known ones, so a repaired pair leaves the list too. */
  const expectOnly = (low, known) => {
    expect(low.filter(({ pair }) => !(pair in known)).map(({ pair, place, ratio }) => `${place ?? ''} ${pair}: ${ratio.toFixed(2)}:1`.trim())).toEqual([]);
    expect(Object.keys(known).filter((pair) => !low.some((entry) => entry.pair === pair)), 'no longer too pale: remove them from the list').toEqual([]);
  };

  // Small and secondary text was too pale: the colours were never compared with their backgrounds.
  it('every text colour has 4.5:1 on every surface', () => {
    expect(surfaces.length).toBeGreaterThanOrEqual(5);
    expect(textTokens).toEqual(expect.arrayContaining(['--text', '--text-2', '--text-3', '--red', '--green']));
    const low = [];
    for (const theme of ['dark', 'light']) {
      for (const token of textTokens) {
        expect(inTheme(token, theme), `this test cannot read the colour ${token}`).not.toBeNull();
        for (const surface of surfaces) {
          const ground = inTheme(surface, theme);
          const ratio = contrast(inTheme(token, theme), ground, ground);
          if (ratio < 4.5) low.push({ pair: `${token} on ${surface}, ${theme}`, ratio });
        }
      }
    }
    expectOnly(low, {
      '--proof-color on --panel-3, light': '4.19:1; only the number of the newest block in the network lesson, while the pointer is on it',
    });
  });

  it('a rule that sets text and fill keeps 4.5:1 between them', () => {
    const low = [];
    for (const theme of ['dark', 'light']) {
      for (const { file, rule, own } of rules) {
        const [text, fill] = [/^color$/, /^background(-color)?$/].map((property) => own.findLast(({ prop }) => property.test(prop))?.value);
        // An avatar takes its fill from the script; the fallback in `var(--av-color, …)` carries no letter.
        if (!text || !fill || /^var\(--[\w-]+,/.test(fill)) continue;
        const [front, back] = [colour(text, theme), colour(fill, theme)];
        if (!front || !back?.[3]) continue;
        const ratio = contrast(front, back, inTheme('--panel', theme));
        if (ratio < 4.5) low.push({ pair: `${squash(rule.selector)}, ${theme}`, place: at(file, rule), ratio });
      }
    }
    expectOnly(low, {
      '.chain-band-av, dark': 'the fallback behind the colour of a miner or wallet; .is-other sets its own text colour',
      '.chain-band-av, light': 'the same',
      '.chain-band-av.is-genesis, light': 'lies on the display of the block, which is dark in both themes',
      '.basics-trail li[data-face="0"], light': '4.42:1; the tint lies on a white card, to be decided with the design',
      '.next-block-hx-c.is-hit, light': '4.42:1; the tint lies on a white card, to be decided with the design',
    });
  });

  it('the letter on the colour of a miner or wallet has 4.5:1', () => {
    const low = ['dark', 'light'].flatMap((theme) => COLOR_KEYS
      .map((key) => ({ pair: `--on-light on --${key}, ${theme}`, ratio: contrast(inTheme('--on-light', theme), inTheme(`--${key}`, theme), [0, 0, 0]) }))
      .filter(({ ratio }) => ratio < 4.5));
    expectOnly(low, {});
  });
});

// --- Dialogs -----------------------------------------------------------------------------------

describe('what opens in the top layer places itself', () => {
  // Settings opened in the top left corner: the reset `* { margin: 0 }` in index.css also removes
  // the automatic margins with which a browser centres a <dialog> or a popover.
  const code = scripts.map((script) => ({ ...script, code: script.code.replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '$1') }));
  const opened = code.flatMap(({ file, code: text }) => [...text.matchAll(/<dialog\b|<\w+\b[^<]*?\spopover=/g)]
    .map(({ index }) => ({ file, tag: text.slice(index, index + 900) })));

  it('finds the dialogs and popovers of the app', () => {
    expect(opened.length).toBeGreaterThanOrEqual(6);
  });

  it.each(opened)('$file', ({ tag }) => {
    const names = tag.match(/className="([^"]+)"/)?.[1].split(' ');
    expect(names, 'Give it a fixed class, so that its place can be checked').toBeTruthy();
    const own = rules
      .filter(({ rule }) => parents(rule).length === 0 && rule.selectors.some((selector) => names.some((name) => new RegExp(`^(dialog)?\\.${name}$`).test(selector))))
      .flatMap((entry) => entry.own);
    const centred = own.some(({ prop, value }) => /^margin/.test(prop) && /\bauto\b/.test(value));
    const placed = own.some(({ prop }) => /^(inset|top|left)/.test(prop));
    expect(centred || placed, `.${names.join('.')} needs \`margin: auto\` or its own inset`).toBe(true);
  });
});

// --- Published CSS -----------------------------------------------------------------------------

describe('the published CSS', () => {
  /** Shorthands whose name is not the start of the longhand's name. */
  const SHORTHANDS = {
    inset: /^(top|right|bottom|left|inset-.+)$/, gap: /^(row|column)-gap$/, font: /^line-height$/, 'flex-flow': /^flex-(direction|wrap)$/,
    'place-items': /^(align|justify)-items$/, 'place-content': /^(align|justify)-content$/, 'place-self': /^(align|justify)-self$/,
    'grid-area': /^grid-(row|column)/, 'grid-row': /^grid-row-/, 'grid-column': /^grid-column-/, overflow: /^overflow-[xy]$/,
  };
  const covers = (written, wanted) => written === wanted || wanted.startsWith(`${written}-`) || written.startsWith(`${wanted}-`)
    || SHORTHANDS[written]?.test(wanted) || SHORTHANDS[wanted]?.test(written)
    || written.replace(/^-(webkit|moz)-/, '') === wanted.replace(/^-(webkit|moz)-/, '');

  // Every seal sat beside its ring in the published build only: the minifier had dropped two
  // declarations. So every rule gets a mark, goes through the real build, and is compared.
  it('still has every declaration of the source', async () => {
    const marked = [];
    const mark = {
      name: 'mark-rules', enforce: 'pre',
      transform(code, id) {
        const file = id.split('?')[0];
        if (!file.endsWith('.css')) return null;
        const root = postcss.parse(code);
        root.walkRules((rule) => {
          const own = rule.nodes.filter((node) => node.type === 'decl');
          if (!own.length) return;
          const place = `${at(relative(src, file), rule)} ${squash(rule.selector)}`;
          own.at(-1).after({ prop: `--mark-${marked.push({ place, wanted: own.map(({ prop }) => prop) }) - 1}`, value: '1' });
        });
        return root.toString();
      },
    };
    const input = Object.fromEntries(sheets.map(({ file }) => [file.replace(/\W/g, '-'), join(src, file)]));
    const output = await build({
      root: web, configFile: join(web, 'vite.config.js'), logLevel: 'silent', publicDir: false, plugins: [mark],
      build: { write: false, sourcemap: false, manifest: false, rollupOptions: { input } },
    });
    const written = new Map();
    for (const { fileName, source } of [output].flat().flatMap((result) => result.output)) {
      if (!fileName.endsWith('.css')) continue;
      postcss.parse(String(source)).walkRules((rule) => {
        const props = rule.nodes.filter((node) => node.type === 'decl').map((node) => node.prop);
        for (const prop of props) if (prop.startsWith('--mark-')) written.set(Number(prop.slice('--mark-'.length)), props);
      });
    }
    expect(marked.length).toBeGreaterThan(1000);
    const lost = marked.flatMap(({ place, wanted }, index) => wanted
      .filter((prop) => !written.get(index)?.some((name) => covers(name, prop)))
      .map((prop) => `${place} loses ${prop}`));
    expect(lost).toEqual([]);
  }, 60_000);
});

// --- Patterns of the built-in rules ------------------------------------------------------------

describe('the patterns in stylelint.config.js', () => {
  const lint = async (code) => (await stylelint.lint({ code, codeFilename: join(src, 'example.css'), cwd: web })).results[0].warnings.map(({ rule }) => rule);

  it.each([
    '.a { flex: none; width: 40px; }', '.a { flex: 0 0 auto; }', '.a { flex: 0 0 100%; }', '.a { flex: 1 1 240px; }',
    '.a { max-height: calc(100dvh - 72px); }', '.a { max-height: 85vh; }', '.a { height: clamp(150px, 32vh, 400px); }', '.a { width: 100vw; position: fixed; }',
    'meter::-webkit-meter-bar { color: red; } meter::-moz-meter-bar { color: red; }',
  ])('accept %s', async (code) => { expect(await lint(code)).toEqual([]); });

  it.each([
    ['.a { flex: 0 0 var(--r-md); min-width: 0; }', 'declaration-property-value-disallowed-list'],
    ['.a { flex: 0 0 40px; }', 'declaration-property-value-disallowed-list'],
    ['.a { max-height: calc(100vh - 72px); }', 'declaration-property-value-disallowed-list'],
    ['.a { min-height: 100vh; }', 'declaration-property-value-disallowed-list'],
    ['.a { --h: 92.5vh; }', 'declaration-property-value-disallowed-list'],
    ['meter::-webkit-meter-bar, meter::-moz-meter-bar { color: red; }', 'selector-disallowed-list'],
    ['@media (prefers-color-scheme: dark) { .a { color: red; } }', 'media-feature-name-disallowed-list'],
    ['.a { animation: no-such-frames 1s; }', 'no-unknown-animations'],
    ['.a { padding: var(--blue); }', 'declaration-property-value-no-unknown'],
  ])('report %s', async (code, rule) => { expect(await lint(code)).toContain(rule); });
});

// --- Several files -----------------------------------------------------------------------------

describe('style sheets do not depend on the order in which they load', () => {
  /** Files that the start page loads at once; the others arrive when a view opens. */
  const atStart = new Set();
  (function follow(file) {
    if (atStart.has(file)) return;
    atStart.add(file);
    if (file.endsWith('.css')) return;
    for (const [, path] of read(file).matchAll(/^\s*(?:import|export)\s(?:[^'"();]*?\sfrom\s+)?['"](\.[^'"]+)['"]/gm)) {
      const target = join(dirname(file), path);
      const found = [target, `${target}.js`, `${target}.jsx`, join(target, 'index.js')].find((name) => files.includes(name));
      if (found) follow(found);
    }
  }('main.jsx'));

  // The same selector with the same property in two files: whichever loads last wins. A media or
  // container query counts for as much as the plain rule, so a plain rule in a file that loads
  // later also cancels the narrow-screen version in the first one.
  it('no two files set the same property on the same selector', () => {
    expect(atStart).toContain(join('components', 'workbench', 'ChainBand.css'));
    expect(atStart).not.toContain(join('components', 'HashLab.css'));
    const seen = new Map();
    for (const { file, rule, own } of rules) {
      const chain = parents(rule);
      const when = chain.filter((node) => node.type === 'atrule').map((node) => squash(`@${node.name} ${node.params}`)).join(' ');
      const outer = chain.filter((node) => node.type === 'rule').map((node) => squash(node.selector)).join(' ');
      for (const selector of rule.selectors) {
        for (const node of own) {
          if (node.important) continue;
          const key = `${outer} ${squash(selector)} { ${node.prop} }`;
          if (!seen.has(key)) seen.set(key, []);
          seen.get(key).push({ file, when, place: at(file, node), value: squash(node.value) });
        }
      }
    }
    const conflicts = [];
    for (const [key, places] of seen) {
      for (const [index, a] of places.entries()) {
        for (const b of places.slice(index + 1)) {
          if (a.file === b.file || a.value === b.value) continue;
          const plain = [a, b].find(({ when }) => !when);
          const cancels = plain && !atStart.has(plain.file);
          if (a.when === b.when || cancels) conflicts.push(`${key}: ${a.place} and ${b.place}`);
        }
      }
    }
    expect(conflicts).toEqual([]);
  });

  it('every @keyframes name is used once', () => {
    const names = sheets.flatMap(({ root }) => {
      const found = [];
      root.walkAtRules(/keyframes$/, ({ params }) => { found.push(params); });
      return found;
    });
    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
  });
});

describe('the names in the styles exist', () => {
  const pages = ['index.html', join('lessons', 'index.html')].map((file) => readFileSync(join(web, file), 'utf8'));
  const code = [...scripts.map((script) => script.code), ...pages].join('\n');
  const words = new Set(code.match(/[\w-]+/g));
  // `is-${state}` or `${prefix}-row`: any name that fits the written part can appear. A value
  // without a hyphen beside it, as in `card${open ? ' is-open' : ''}`, starts a new name.
  let templates = code;
  for (let before = ''; before !== templates;) { before = templates; templates = templates.replace(/\$\{[^{}]*\}/g, '§'); }
  const patterns = [...new Set(templates.replace(/(?<!-)§(?!-)/g, ' ').match(/[\w§-]+/g))]
    .filter((word) => word.includes('§') && /[a-z]{2}/i.test(word))
    .map((word) => new RegExp(`^${word.split('§').join('[\\w-]*')}$`));
  const exists = (name) => words.has(name) || patterns.some((pattern) => pattern.test(name));

  // A misspelt or removed custom property makes the browser ignore the whole declaration.
  it('every var() is defined in a style sheet or set by a script', () => {
    const defined = new Set(declarations.map(({ node }) => node.prop));
    const unknown = declarations.flatMap(({ file, node }) => [...node.value.matchAll(/var\(\s*(--[\w-]+)/g)]
      .filter(([, name]) => !defined.has(name) && !exists(name))
      .map(([, name]) => `${at(file, node)} ${name}`));
    expect(unknown).toEqual([]);
  });

  // A class renamed in a component leaves its styles behind, and the element loses its look.
  it('every class, id and data attribute appears in the app', () => {
    const unknown = rules.flatMap(({ file, rule }) => [...rule.selector.replace(/"[^"]*"|'[^']*'/g, '').matchAll(/(?<![\w-])[.#]([a-z][\w-]*)|\[(data-[\w-]+)/gi)]
      .map(([, name, attribute]) => name ?? attribute)
      .filter((name) => !exists(name) && !exists(name.replace(/^data-/, '').replace(/-(\w)/g, (_, letter) => letter.toUpperCase())))
      .map((name) => `${at(file, rule)} ${name}`));
    expect(unknown).toEqual([]);
  });

  it('every named container is declared', () => {
    const declared = new Set(declarations.filter(({ node }) => /^container(-name)?$/.test(node.prop))
      .flatMap(({ node }) => node.value.split('/')[0].trim().split(/\s+/)));
    const unknown = sheets.flatMap(({ file, root }) => {
      const found = [];
      root.walkAtRules('container', (node) => {
        const name = node.params.match(/^(?!not\b)([a-z][\w-]*)\s+(?=\(|not|style)/i)?.[1];
        if (name && !declared.has(name)) found.push(`${at(file, node)} ${name}`);
      });
      return found;
    });
    expect(unknown).toEqual([]);
  });
});

// --- Motion ------------------------------------------------------------------------------------

describe('motion', () => {
  const keyframes = new Map(sheets.flatMap(({ root }) => {
    const found = [];
    root.walkAtRules(/keyframes$/, (node) => { found.push([node.params, node]); });
    return found;
  }));
  const isHidden = ({ prop, value }) => (prop === 'opacity' && Number.parseFloat(value) === 0) || (prop === 'visibility' && value === 'hidden')
    || (prop === 'display' && value === 'none');
  /** Every single animation: where it is, its keyframes and the custom property that holds its duration. */
  const animations = rules.flatMap(({ file, rule, own }) => own.filter(({ prop, value }) => prop === 'animation' && value !== 'none')
    .flatMap((node) => split(node.value, ',').map((item) => {
      const parts = split(item, ' ');
      const isTime = (part) => /^[\d.]+m?s$/.test(part) || declarations.some(({ node: { prop, value } }) => part === `var(${prop})` && /^[\d.]+m?s\b/.test(value));
      return { file, rule, node, frames: keyframes.get(parts.find((part) => keyframes.has(part))), duration: parts.find(isTime) };
    })));

  it('is switched off for visitors who ask for less of it', () => {
    const reset = rules.filter(({ file, rule }) => file === 'index.css' && rule.selectors.includes('*') && inQuery(rule, /prefers-reduced-motion:\s*reduce/))
      .flatMap(({ own }) => own.filter(({ important }) => important).map(({ prop, value }) => `${prop}: ${value}`));
    expect(reset).toEqual(expect.arrayContaining(['animation: none', 'transition: none', 'scroll-behavior: auto']));
  });

  // Without the animation the element keeps its plain style, so that must not be the hidden one.
  it('does not have to run for something to be seen', () => {
    const hidden = new Set(rules.filter(({ rule, own }) => own.some(isHidden) && !inQuery(rule, /prefers-reduced-motion:\s*no-preference/))
      .flatMap(({ rule }) => rule.selectors.map(squash)));
    const lost = animations.filter(({ rule, frames }) => {
      let end = [];
      frames?.walkRules((frame) => { if (/(^|,\s*)(to|100%)/.test(frame.selector)) end = [...end, ...frame.nodes]; });
      const appears = end.some((node) => node.type === 'decl' && /^(opacity|visibility)$/.test(node.prop) && !isHidden(node));
      return appears && rule.selectors.some((selector) => hidden.has(squash(selector)));
    }).map(({ file, node, rule }) => `${at(file, node)} ${squash(rule.selector)}`);
    expect(lost).toEqual([]);
  });

  // The fingerprint on a found block turned by half a turn, stayed there, and jumped back when the
  // block lost its state: the resting style knows nothing of the turn.
  it('that holds its end ends in the resting style', () => {
    const plain = (value) => squash(value).replace(/\b0\./g, '.');
    const isStill = (value) => /^(none|0|1|0(px|deg|turn|%)?( 0(px|%)?)?)$/.test(value) || /^translate[XY]?\(-?[012]px\)$/.test(value);
    /** What the elements with this class keep when no animation runs. */
    const rests = (name, prop, value) => rules.some(({ rule, own }) => new RegExp(`\\.${name}(?![-\\w])`).test(rule.selector) && own.some((node) => node.prop === prop && plain(node.value) === value));
    const holding = rules.flatMap(({ file, rule, own }) => own.filter(({ prop }) => prop === 'animation')
      .flatMap(({ value }) => split(value, ',')).filter((item) => /\b(both|forwards)\b/.test(item))
      .map((item) => ({ file, rule, frames: keyframes.get(split(item, ' ').find((part) => keyframes.has(part))) })));
    const jumps = holding.flatMap(({ file, rule, frames }) => {
      const end = [];
      frames?.walkRules((frame) => { if (/(^|,\s*)(to|100%)/.test(frame.selector)) end.push(...frame.nodes.filter((node) => node.type === 'decl')); });
      if (end.some(isHidden)) return [];
      const names = rule.selectors.flatMap((selector) => squash(selector).match(/\.(?!is-)[\w-]+/g)?.at(-1)?.slice(1) ?? []);
      return end.filter(({ prop, value }) => /^(transform|translate|rotate|scale)$/.test(prop) && !isStill(plain(value)) && !names.some((name) => rests(name, prop, plain(value))))
        .map(({ prop, value }) => `${at(file, rule)} ${squash(rule.selector)}: ${frames.params} ends with ${prop}: ${value}`);
    });
    expect(holding.length).toBeGreaterThan(20);
    expect(jumps).toEqual([]);
  });

  // An animation replaces the whole `transform`, so a box centred with `translate(-50%, …)` jumps
  // aside while it runs. Centre with one of `translate` and `transform` and animate the other.
  it('keeps what is centred in its place', () => {
    /** The classes and pseudo-element a selector ends with, without its states. */
    const subject = (selector) => squash(selector).replace(/:(not|is|where|has)\([^()]*(\([^()]*\)[^()]*)*\)/g, '').split(/[ >+~]/).at(-1)
      .match(/\.(?!is-)[\w-]+|::[\w-]+/g)?.sort().join('');
    const centred = rules.flatMap(({ rule, own }) => own.filter(({ prop, value }) => /^(transform|translate)$/.test(prop) && value.includes('-50%'))
      .flatMap(({ prop }) => rule.selectors.map((selector) => `${subject(selector)} ${prop}`)));
    const moved = animations.flatMap(({ file, rule, node, frames }) => {
      const lost = [];
      frames?.walkDecls(/^(transform|translate)$/, ({ prop, value }) => {
        const box = rule.selectors.map(subject).find((name) => name && centred.includes(`${name} ${prop}`));
        if (box && !value.includes('-50%')) lost.push(`${at(file, node)} ${box}: ${frames.params} sets ${prop}: ${value}`);
      });
      return lost;
    });
    expect(centred.length).toBeGreaterThan(5);
    expect(moved).toEqual([]);
  });

  // The light strip ran a frame behind the play dots: the browser moves `transform` and `opacity` on
  // its compositor and everything else on the main thread, and under load the two start apart.
  // Animations that take their duration from the same custom property are meant to keep step.
  it('that keeps step runs on one clock', () => {
    const COMPOSITOR = /^(transform|translate|scale|rotate|opacity|filter|backdrop-filter|offset(-.+)?)$/;
    // The pulse along the chain checks: glows of 4.7 s beside a drawn line, where a frame cannot be seen.
    const FREE = ['var(--duration)'];
    const groups = new Map();
    for (const { frames, duration } of animations) {
      if (!frames || !duration?.startsWith('var(') || FREE.includes(duration)) continue;
      const props = new Set();
      frames.walkDecls(({ prop }) => { props.add(prop); });
      const clock = [...props].every((prop) => COMPOSITOR.test(prop)) ? 'compositor' : 'main thread';
      if (!groups.has(duration)) groups.set(duration, {});
      groups.get(duration)[frames.params] = clock;
    }
    expect(groups.size).toBeGreaterThan(0);
    const mixed = [...groups].filter(([, clocks]) => new Set(Object.values(clocks)).size > 1);
    expect(mixed).toEqual([]);
  });

  // The circuit board vanished with a flash: the found tile replaces the candidate while its housing
  // is still open, but the picture inside belonged to the candidate alone.
  it('from candidate to found block starts with the same picture', () => {
    const alone = rules.filter(({ rule, own }) => own.some(({ prop }) => /^(background|mask|border-image)(-image)?$/.test(prop))
      && rule.selectors.some((selector) => /\.chain-band-cand(?![-\w.:[]).*\.block-[\w-]+$/.test(squash(selector)))
      && !rule.selector.includes('.is-found'));
    expect(alone.map(({ file, rule }) => `${at(file, rule)} ${squash(rule.selector)}`)).toEqual([]);
  });
});
