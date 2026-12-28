// Where a rule of the browser checks does not apply. Every part of the check runs on a machine of
// its own, so none of them knows whether an exception is still needed: each writes down which ones
// it met (REPORT=file), and this script puts the reports together.
//
//   node scripts/invariants.exceptions.mjs <folder with the reports>
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

/**
 * Places where a rule does not apply, each with the reason. One that matches nothing any more is a finding.
 * @type {{ rule: string, where?: string, detail?: string, at?: RegExp, why: string }[]}
 */
export const EXCEPTIONS = [
  { rule: 'covered', detail: 'hint-help-', why: 'Explain mode catches every tap on purpose: it explains the control instead of pressing it.' },
  { rule: 'covered', where: 'top-bar-menu-nav', detail: 'hint-layer', why: 'The entry with the focus explains itself; the bubble moves on with the next key.' },
  { rule: 'cut-label', where: 'pan-identity', why: 'The name the visitor chose, up to twenty letters; a press opens it in full.' },
  { rule: 'cut-label', where: 'pan-name', why: 'The same name above the visitor\'s chain; a press opens it in full.' },
  { rule: 'cut-label', where: 'tx-name', why: 'A wallet name of up to twenty letters; the row opens the payment with both names.' },
  { rule: 'cut-label', where: 'block-tx-row > small', why: 'A preview of the data; the row opens all of it.' },
  { rule: 'cut-label', where: 'leaderboard-ticker-name', why: 'The name of another miner; the leaderboard behind the strip shows it in full.' },
  { rule: 'cut-label', where: 'pan-success > strong', why: 'The visitor\'s own miner name, up to twenty letters, on the line of the strip after a found block.' },
  { rule: 'first-screen', where: 'next-block-repair-row', why: 'The visitor broke the chain a moment ago: first the broken block, then the way back.' },
  { rule: 'first-screen', at: / guided$/, why: 'With the missions open the task comes first, and its button leads to Mine block.' },
  { rule: 'first-screen', at: /^[345]\d\d × .* listed$/, why: 'In a narrow window the list was chosen to read the chain: the next block stands below its thirteen rows.' },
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
  { rule: 'reading-order', where: 'close-button', why: 'The way out stands in the corner and is the last stop of its head at every width, also where the tabs wrap below it.' },
  { rule: 'name-mismatch', where: 'chain-band-tile-face', why: 'The tile is a small picture of the block. Its name starts with the number written above it.' }
];

/** @typedef {{ parts: string[], shard: number, shards: number, met: string[] }} Report What one machine did, and the reasons it needed. */

/** Exceptions that nobody met, and parts that did not report. @returns {string[]} */
export function unneeded(/** @type {Report[]} */ reports, /** @type {string[]} */ wanted) {
  const done = new Set(reports.flatMap(({ parts, shard, shards }) => parts.flatMap(part => [`${part} ${shard}/${shards}`, part])));
  const missing = [
    ...wanted.filter(part => !done.has(part)).map(part => `the part "${part}" did not run`),
    ...reports.flatMap(({ parts, shards }) => parts.flatMap(part => Array.from({ length: shards }, (_, index) => `${part} ${index + 1}/${shards}`))).filter((name, index, all) => all.indexOf(name) === index && !done.has(name)).map(name => `${name} did not run`)
  ];
  // Without all of them nobody can say that an exception is not needed.
  if (missing.length) return missing;
  const met = new Set(reports.flatMap(report => report.met));
  return EXCEPTIONS.filter(({ why }) => !met.has(why)).map(({ rule, where = '', detail = '', why }) => `the exception for ${rule} ${where}${detail} matches nothing any more: "${why}"`);
}

export const PART_NAMES = ['views', 'breakpoints', 'mining', 'presses', 'contrast', 'moves', 'flows'];

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = process.argv[2];
  const reports = readdirSync(folder, { recursive: true }).map(String).filter(file => file.endsWith('.json')).map(file => JSON.parse(readFileSync(path.join(folder, file), 'utf8')));
  const findings = unneeded(reports, PART_NAMES);
  for (const finding of findings) console.log(`::error::${finding}`);
  console.log(`${reports.length} reports, ${EXCEPTIONS.length} exceptions, ${findings.length} findings`);
  process.exitCode = findings.length ? 1 : 0;
}
