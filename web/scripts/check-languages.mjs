// The source is the English catalog. Verify both sides without booting a
// browser, including branches that require a particular mining outcome.
import { parse } from '@babel/parser';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ambiguousKeys, linksWithoutLanguage, messageProblems } from '../lint/languages.js';
import { catalog, languages, pages } from '../src/lessons/catalog.js';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const read = file => readFileSync(root + file, 'utf8');
const translations = new Map();
/** @type {Map<string, Set<string>>} Every message with the files that use it. */
const used = new Map();
const errors = [];
const slots = key => [...key.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
const same = (left, right) => left.join('|') === right.join('|');
const english = /\b(the|you|your|choose|please|click|this|that|does|broken|waiting|failed|press|instead|reward|amount|invalid|attempts|leading zeros)\b/i;

for (const name of readdirSync(root + 'i18n/de').filter(file => file.endsWith('.json'))) {
  const source = read(`i18n/de/${name}`);
  // JSON.parse alone silently drops a duplicate key within one file.
  const entries = JSON.parse(source);
  const properties = /** @type {{ expression: import('@babel/types').ObjectExpression }} */ (parse(`(${source})`).program.body[0]).expression.properties;
  if (properties.length !== Object.keys(entries).length) errors.push(`${name}: duplicate key`);
  for (const [key, value] of Object.entries(entries)) {
    if (translations.has(key)) errors.push(`${name}: duplicate translation of ${key}`);
    if (typeof value !== 'string' || !value.trim() || !same(slots(key), slots(value))) errors.push(`${name}: bad translation or slots: ${key}`);
    if (english.test(value.replace(/\{\w+\}/g, ''))) errors.push(`${name}: possible English in ${value}`);
    translations.set(key, value);
  }
}

function literal(node) {
  if (node.type === 'StringLiteral') return node.value;
  if (node.type === 'BinaryExpression' && node.operator === '+') return literal(node.left) + literal(node.right);
  if (node.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked;
  throw new Error('Expected a static source message');
}
const neutral = /^(?:Block ?#?|Coinbase|Genesis|Hash|Nonce|Miner|XP|TXID|tx|sat\/B ·|proofofwork\.fyi|Proof of work \/)$/;
const attributes = /^(?:title|alt|placeholder|aria-(?:label|description|valuetext)|data-hint(?:-title)?)$/;
// Also check visible literals behind braces, including both sides of a ternary.
// Do not treat identifiers, comparison operands or data passed to t() as copy.
function visibleLiterals(node) {
  if (!node) return [];
  if (node.type === 'JSXExpressionContainer') return visibleLiterals(node.expression);
  if (node.type === 'ConditionalExpression') return [...visibleLiterals(node.consequent), ...visibleLiterals(node.alternate)];
  if (node.type === 'LogicalExpression') return visibleLiterals(node.right);
  if (node.type === 'TemplateLiteral') return node.quasis.map(part => part.value.cooked);
  return ['StringLiteral', 'JSXText'].includes(node.type) ? [node.value] : [];
}
function walk(file, node, deferred = false) {
  if (!node?.type) return;
  const location = `${file}:${node.loc.start.line}`;
  if (node.type === 'CallExpression' && node.callee.name === 't') {
    if (!deferred) errors.push(`${location}: translation evaluated at module load`);
    const [source, params] = node.arguments;
    const key = literal(source);
    if (!translations.has(key)) errors.push(`${location}: missing German: ${key}`);
    // The title of a hint repeats the label it explains; it is no second meaning.
    used.set(key, file.startsWith('lib/hints/') ? used.get(key) ?? new Set() : (used.get(key) ?? new Set()).add(file));
    const supplied = params?.properties?.map(p => p.key.name).sort() ?? [];
    if (!same([...new Set(slots(key))], supplied)) errors.push(`${location}: check parameters: ${key}`);
  }
  const visible = node.type === 'JSXAttribute' && attributes.test(node.name.name) ? [node.value]
    : node.type === 'JSXElement' || node.type === 'JSXFragment' ? node.children : [];
  for (const raw of visible.flatMap(visibleLiterals)) {
    if (file === 'components/LanguageSwitch.jsx' && ['Deutsch', 'English'].includes(raw)) continue;
    if (/[a-z]{2}/i.test(raw) && !neutral.test(raw.trim().replace(/\s+/g, ' '))) errors.push(`${location}: untranslated ${raw.trim()}`);
  }
  const lazy = deferred || /Function|Method/.test(node.type);
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) child.forEach(item => walk(file, item, lazy));
    else if (child?.type) walk(file, child, lazy);
  }
}
for (const file of /** @type {string[]} */ (readdirSync(root, { recursive: true }))) {
  if (!/\.jsx?$/.test(file) || /^(?:__tests__|lessons)\//.test(file)) continue;
  const source = read(file);
  if (!file.endsWith('.jsx') && !source.includes('i18n')) continue;
  walk(file, parse(source, { sourceType: 'module', plugins: ['jsx'] }));
}
for (const key of translations.keys()) if (!used.has(key)) errors.push(`Unused: ${key}`);
for (const [key, german] of translations) for (const problem of messageProblems(key, german, translations)) errors.push(`${problem}: ${key} → ${german}`);
for (const { key, files, german } of ambiguousKeys(used, translations)) {
  errors.push(`"${key}" reads "${german}" in ${files.join(' and ')}. Other sentences translate the word differently: give each meaning its own message`);
}
const pub = fileURLToPath(new URL('../public/', import.meta.url));
for (const file of /** @type {string[]} */ (readdirSync(pub, { recursive: true })).filter(name => name.endsWith('.html'))) {
  for (const href of linksWithoutLanguage(readFileSync(pub + file, 'utf8'))) errors.push(`public/${file}: ${href} opens the app in the language of the browser; add ?lang=`);
}
for (const page of pages) {
  for (const language of languages) {
    const entry = catalog[language][page];
    if (!entry?.title || !entry.intro || !same(Object.keys(entry).sort(), Object.keys(catalog.en[page]).sort())) errors.push(`${language}: incomplete lesson ${page}`);
    for (const field of ['steps', 'options']) if (entry?.[field]?.length !== catalog.en[page][field]?.length) errors.push(`${language}: check ${page}.${field}`);
  }
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else console.log(`Languages: ${used.size} simulator messages, ${pages.length} bilingual lesson pages.`);
