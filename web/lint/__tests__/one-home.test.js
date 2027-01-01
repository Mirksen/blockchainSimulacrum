import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';
import { insideNamed } from '../ast.js';
import rows from '../oneHome.js';
import { testRule } from './testRule.js';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const card = 'web/src/components/Card.jsx';
const at = (filename, code) => ({ filename: root + filename, code });
const inTests = code => ({ ...at('web/src/__tests__/Card.test.jsx', code), options: [{ area: 'tests' }] });

testRule('one-home', {
  good: [
    at('web/src/lib/clipboard.js', 'export const copyText = text => navigator.clipboard.writeText(text);'),
    at('web/src/lib/sound.js', 'const unlockMiningAudio = async () => { shared = new AudioContext(); };'),
    at('web/src/App.jsx', 'const dialog = <RestartDialog onRestart={() => { actions.reset(); }} />;'),
    at('web/src/lib/textHash.js', "import CryptoJS from 'crypto-js/core.js';"),
    at('web/src/lib/chainStore.js', 'export function clearChain(storage) { storage.removeItem(KEY); }'),
    at(card, "const g = canvas.getContext('2d'); element.scrollIntoView({ behavior: 'instant' });"),
    at(card, "send({ method: 'POST', keepalive: true, headers: {} }); request('/api', { method: 'POST', body });"),
    at(card, 'const view = { txCount: template.included.length, total: memPool.length };'),
    at(card, 'const digits = <span>{hash.slice(difficulty)}</span>;'),
    at(card, 'const widest = rows.reduce((most, tx) => Math.max(most, tx.amount), 0);'),
    at('web/src/lib/blockTemplate.js', 'const fees = entries.reduce((sum, entry) => sum + entry.fee, 0);'),
    at(card, 'const pick = <button onClick={() => { actions.setDifficulty(value); }} />;'),
    at('web/src/components/workbench/blockView.js', "export const typedDecimal = text => text.replace(',', '.');"),
    at(card, 'const field = <input type="number" inputMode="numeric" min={2} max={100} />;'),
    at(card, "const grouped = value.replaceAll(',', '.');"),
    at(card, 'const field = <input inputMode="decimal" onChange={event => setAmount(typedDecimal(event.target.value))} />;'),
    at(card, "window.scrollTo({ top: top + change, behavior: 'instant' }); row.scrollBy({ top: way, behavior: 'instant' });"),
    inTests('Date.now.mockReturnValue((chain.blockArray.at(-1).time + 10) * 1000);'),
  ],
  bad: [
    at(card, 'const copy = () => { void navigator.clipboard?.writeText(value)?.catch?.(() => {}); setCopied(true); };'),
    at(card, 'const { clipboard } = navigator;'),
    at(card, "const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true });"),
    // The home alone is not enough: outside a click the browser keeps the context silent.
    at('web/src/lib/sound.js', 'const playMiningSuccessSound = () => { const ctx = new AudioContext(); };'),
    at('web/src/lib/chainStore.js', "function saveChain(storage, text) { if (text.length > MAX) { storage.removeItem(KEY); return 'too-large'; } }"),
    at('web/src/App.jsx', 'const bar = <TopBar onReset={() => atDesk ? setRestarting(true) : actions.reset()} />;'),
    at('web/src/App.jsx', 'const view = <Panorama onReset={session.actions.reset} />;'),
    at(card, "import SHA256 from 'crypto-js/sha256';"),
    at(card, 'const times = blocks.map((block, i) => block.time - blocks[i + 1].time);'),
    at(card, 'const seconds = tip?.time - previous?.time;'),
    at(card, 'const rate = Math.round(progress.iterations / (progress.elapsedMs / 1000));'),
    at(card, 'const total = miners.reduce((sum, m) => sum + (Number(m.hashrate) || 0), 0);'),
    at(card, 'const rest = <span>{hash.slice(difficulty, difficulty + 6)}…</span>;'),
    at(card, 'const hit = attempt.zeros >= difficulty ? found : null;'),
    at(card, 'const candidate = { index, txCount: memPool.length };'),
    at(card, 'const observer = new ResizeObserver(reveal);'),
    at(card, 'const mined = rewards.reduce((sum, tx) => sum + (tx.amount || 0), 0);'),
    at(card, 'useEffect(() => { if (last.current === height) return; last.current = height; if (ratio < 0.7) { const next = difficulty + 1; setDifficulty(next); } }, [height]);'),
    at(card, "row.scrollTo({ left, behavior: still ? 'auto' : 'smooth' });"),
    at(card, "const behavior = still ? 'auto' : 'smooth'; row.scrollTo({ left, behavior });"),
    at(card, "const timing = { duration: 390, direction: closing ? 'reverse' : 'normal' };"),
    at(card, "fetch(url, { method: 'POST', cache: 'no-store', keepalive: false, headers: {} });"),
    at(card, "const shown = node.matches(':focus-visible');"),
    at(card, "const change = edit(text => setAmount(locale() === 'de' ? text.replace(',', '.') : text));"),
    at(card, 'const field = <input inputMode="decimal" onChange={event => setAmount(event.target.value)} />;'),
    at(card, 'const field = <input type="number" step="any" onChange={event => setDraft(event.target.value)} />;'),
    at(card, "if (change) window.scrollBy({ top: change, behavior: 'instant' });"),
    inTests('Date.now.mockReturnValue(Date.now() + 10_000);'),
  ],
});

/** The files of a home: the file itself, or every file in the folder. */
function filesOf(home) {
  if (!statSync(root + home).isDirectory()) return [home];
  return readdirSync(root + home, { recursive: true }).filter(file => /\.jsx?$/.test(file)).map(file => home + file);
}

/** Where a row's selector finds something in a file. */
function finds(row, file) {
  const nodes = [];
  const probe = { create: () => ({ [row.match]: node => { nodes.push(node); } }) };
  const messages = new Linter().verify(readFileSync(root + file, 'utf8'), {
    files: ['**/*.js', '**/*.jsx'], linterOptions: { reportUnusedDisableDirectives: 'off' },
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } }, plugins: { x: { rules: { probe } } }, rules: { 'x/probe': 'error' },
  }, { filename: file, allowInlineConfig: false });
  expect(messages.map(({ message }) => message)).toEqual([]);
  return nodes;
}

describe('the table', () => {
  it.each(rows)('$what: names a home that is still there and still has it', row => {
    for (const part of ['what', 'match', 'use', 'why']) expect(row[part]).toBeTruthy();
    if (row.home === null) return expect(row.within).toBeUndefined();
    expect(existsSync(root + row.home), `${row.home} is gone; name the new home`).toBe(true);
    const nodes = filesOf(row.home).flatMap(file => finds(row, file));
    expect(nodes.length, `${row.home} no longer contains it; remove the row or name the new home`).toBeGreaterThan(0);
    for (const name of row.within ?? []) expect(nodes.some(node => insideNamed(node, [name])), `${name} no longer contains it`).toBe(true);
  });

  it('names each thing once', () => {
    expect(new Set(rows.map(({ what }) => what)).size).toBe(rows.length);
    expect(new Set(rows.map(({ match }) => match)).size).toBe(rows.length);
  });
});
