// Pure helpers for the chain band and the chain timeline: short hashes, one
// view model per block, link states and the chain health summary.
// No React, no simulation calls; everything comes from the snapshot
// (blocks, blockStatus, participants, tamperedEdits) of the workbench session.

import GENESIS from '../../../../shared/genesis.json';
import { locale, t } from '../../i18n.js';
import { colorKeyOf } from './minerColors';
import { shortHash } from '../../lib/shortHash';
import { secondsBetween } from '../../lib/difficulty';
import { coinsOf } from '../../lib/money';

export { shortHash };

/**
 * @import { BlockCheck, BlockStatus, Member } from '../../lib/blockchain'
 * @import { Coins } from '../../lib/money'
 * @import { IssueReason } from '../../lib/tx/utxo'
 * @import { BlockView, ChainView } from '../../lib/workbenchSession'
 * What a block is checked for; every check has its own answer (ChainEvidence.jsx).
 * @typedef {'link' | 'content' | 'target' | 'tx'} CheckKind
 * An edited amount of the block.
 * @typedef {{ txIndex: number, from: Coins, to: Coins }} Edit
 * One block as the band, the list and its card show it.
 * @typedef {ReturnType<typeof buildBlockViews>[number]} BlockModel
 * The next block as the chain draws it. `start` mines it, or is null while that is not possible.
 * @typedef {{ index: number, txCount: number, state: 'fresh' | 'idle' | 'mining' | 'paused' | 'repair', difficulty?: number, repeating?: boolean,
 *   start?: ((button: HTMLElement) => unknown) | null, elapsedMs?: number, attempts?: number, slow?: boolean, prevHash?: string }} Candidate
 * The chain checks: the compared block, what is compared and the steps between them. Empty without checks.
 * @typedef {{ index?: number, kind?: CheckKind, inspection?: { index: number, kind?: CheckKind, focus?: boolean } | null,
 *   open?: (index: number, kind?: CheckKind) => void, payment?: (tx: number) => void, choose?: (kind: CheckKind) => void, close?: () => void }} Checks
 */

/** @type {Set<BlockStatus>} */
const BROKEN_STATUSES = new Set(['hash-mismatch', 'signature-invalid', 'transaction-invalid', 'link-broken']);

// Number of leading "0" characters of a hash.
export function zerosOf(/** @type {string | null | undefined} */ hash) {
  if (typeof hash !== 'string') return 0;
  const match = hash.match(/^0*/);
  return match ? match[0].length : 0;
}

// Keep the exact precision of the display string, without grouping its digits.
export function localDecimal(/** @type {string} */ text) {
  return locale() === 'de' ? text.replace('.', ',') : text;
}

/** What somebody types into a field for coins, with a decimal point. The keypad of a phone follows its region and not
 * the language of this page: it may have a comma alone. */
export const typedDecimal = (/** @type {string} */ text) => text.replace(',', '.');

// describeTransaction reports a lost sender or receiver as the English word.
export const personName = (/** @type {string} */ name) => (name === 'Unknown' ? t('Unknown') : name);

// A coin amount with at least two decimals and at most eight: "2.00", "0.125".
export function formatAmount(/** @type {Coins | number | null | undefined} */ value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return String(value ?? '');
  const fixed = value.toFixed(8).replace(/0+$/, '');
  const [whole, fraction = ''] = fixed.split('.');
  return localDecimal(`${whole}.${fraction.padEnd(2, '0')}`);
}

// "7.1 s"; null when there is no duration (Genesis, unknown timestamps).
export function formatSeconds(/** @type {number | null | undefined} */ seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return null;
  return `${localDecimal(Math.max(0, seconds).toFixed(1))}\u00a0s`;
}

// Block age, distinct from the interval between consecutive blocks.
export function formatAge(/** @type {number | null} */ time, now = Math.floor(Date.now() / 1000)) {
  if (time === null || !Number.isFinite(time) || !Number.isFinite(now)) return null;
  const seconds = Math.max(0, Math.floor(now - time));
  if (seconds < 60) return `${seconds}\u00a0s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}\u00a0min`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}\u00a0h`;
  return t('{n} d', { n: Math.floor(seconds / 86400) });
}

export function formatInterval(/** @type {number | null | undefined} */ seconds) {
  return typeof seconds === 'number' && Number.isFinite(seconds) ? `${localDecimal(String(Math.max(0, seconds)))}\u00a0s` : null;
}

const ORDINALS = [
  () => t('first'), () => t('second'), () => t('third'),
  () => t('fourth'), () => t('fifth'), () => t('sixth'),
  () => t('seventh'), () => t('eighth'), () => t('ninth'),
  () => t('tenth')
];
export function ordinal(/** @type {number} */ position) {
  return ORDINALS[position - 1]?.() ?? t('number {position}', { position });
}

// "#3 and #4", "#3, #4 and #5"
export function listBlocks(/** @type {number[]} */ indices) {
  const names = indices.map(index => `#${index}`);
  if (names.length <= 1) return names.join('');
  return t('{others} and {last}', { others: names.slice(0, -1).join(', '), last: names.at(-1) });
}

export function minerScript(/** @type {Pick<BlockView, 'transactions'>} */ block) {
  return (block.transactions ?? []).find(tx => tx?.isCoinbase)?.outputs[0]?.scriptPubKey;
}

// One view model per block, oldest first.
export function buildBlockViews(/** @type {Partial<Pick<ChainView, 'blocks' | 'blockStatus' | 'participants' | 'tamperedEdits'>>} */
  { blocks = [], blockStatus = [], participants = [], tamperedEdits = [] } = {}) {
  /** @type {Map<string, Member>} */
  const miners = new Map();
  for (const person of participants ?? []) {
    if (!miners.has(person.scriptPubKey)) miners.set(person.scriptPubKey, person);
  }
  /** @type {Map<number, Edit[]>} */
  const editsByBlock = new Map();
  for (const { blockIndex, txIndex, from, to } of tamperedEdits) {
    const edits = editsByBlock.get(blockIndex);
    const edit = { txIndex, from, to };
    if (edits) edits.push(edit);
    else editsByBlock.set(blockIndex, [edit]);
  }
  return blocks.map((block, index) => {
    /** @type {Partial<BlockCheck>} */
    const check = blockStatus[index] ?? {};
    const isGenesis = index === 0;
    const script = !isGenesis && minerScript(block);
    const miner = script ? miners.get(script) : null;
    const minerName = isGenesis ? 'Genesis' : miner?.name;
    // The color key stays with a miner through a rename; a miner without a color is 'other'.
    const minerKey = isGenesis ? 'genesis' : (colorKeyOf(miner?.colorKey ?? minerName) ?? 'other');
    const previous = blocks[index - 1];
    // The race measured how long this block took. A block without that measure (`seconds`
    // undefined) has only header times, and Genesis a fixed launch time.
    const seconds = block.seconds !== undefined ? block.seconds : index > 1 ? secondsBetween(previous, block) : null;
    const storedHash = check.storedHash ?? block.hash ?? '';
    const computedHash = check.computedHash ?? storedHash;
    const difficulty = Number.isFinite(block.difficulty) ? block.difficulty : 0;
    const status = check.status ?? 'valid';
    const edits = editsByBlock.get(index) ?? [];
    return {
      index,
      isGenesis,
      // Workbench memoizes these views across language switches.
      get minerName() { return minerName ?? t('Unknown miner'); },
      minerKey,
      txCount: (block.transactions ?? []).length,
      nonce: block.nonce,
      bits: block.bits,
      issue: check.issue,
      payout: block.transactions?.[0]?.outputs?.[0]?.value,
      allowance: check.fees == null || check.fees < 0 ? null : (block.subsidy ?? NaN) + check.fees,
      // Output zero is the payment or coinbase; change is not volume. Sum in satoshis.
      volume: coinsOf((block.transactions ?? []).reduce((sum, tx) => sum + (tx.outputs[0]?.value ?? 0), 0)),
      fees: check.fees == null || check.fees < 0 ? null : coinsOf(check.fees),
      seconds,
      time: Number.isFinite(block.time) ? block.time : null,
      storedHash,
      computedHash,
      prevHash: isGenesis ? null : (block.previousHash ?? ''),
      // The genesis block is built on a Bitcoin block of its launch day.
      anchor: isGenesis && block.previousHash === GENESIS.anchor.hash ? { height: GENESIS.anchor.height, hash: block.previousHash } : null,
      difficulty,
      // zeros the hash as it is now shows, against the zeros its target needs
      zerosNow: zerosOf(computedHash),
      hashMatches: check.hashMatches ?? true,
      meetsTarget: check.meetsTarget ?? true,
      linkIntact: check.linkIntact ?? true,
      signaturesValid: check.signaturesValid ?? true,
      status,
      edits,
      edited: edits.length > 0
    };
  });
}

export function isBrokenStatus(/** @type {BlockStatus} */ status) {
  return BROKEN_STATUSES.has(status);
}

// Tile/row state class for a block view.
export function stateOf(/** @type {Pick<BlockModel, 'status'>} */ view) {
  if (view.status === 'built-on-broken') return 'dependent';
  if (isBrokenStatus(view.status)) return 'broken';
  return 'ok';
}

// Every block status once: its name (text, never color alone) and the sentence that
// explains it. The band, the list, the block card and the status hint all read here.
/** @type {Record<BlockStatus, { readonly title: string, readonly text: string }>} */
const STATUSES = {
  valid: {
    get title() { return t('Valid'); },
    get text() { return t('This block passes every check: its contents still produce its hash, the hash is small enough for the target, its transactions follow the rules, and it stores the hash of the block before it.'); }
  },
  'hash-mismatch': {
    get title() { return t('Hash mismatch'); },
    get text() { return t('Something in this block changed after it was mined. Its contents now produce a different hash from the one stored. Re-mining can fix the hash, but not a payment’s broken signature.'); }
  },
  'link-broken': {
    get title() { return t('Link broken'); },
    get text() { return t('This block still stores the old hash of the block before it. That block was changed and got a new hash, so the link no longer matches the previous block. Re-mining this block fixes the link.'); }
  },
  'built-on-broken': {
    get title() { return t('Built on a broken block'); },
    get text() { return t('This block itself checks out, but it sits on top of a broken block. A chain is only valid if every earlier block is valid too.'); }
  },
  'signature-invalid': {
    get title() { return t('Signature invalid'); },
    get text() { return t('A payment in this block was changed, so its digital signature no longer fits. Re-mining cannot fix that: only the sender’s private key could sign the new version. Undo the edit instead.'); }
  },
  'transaction-invalid': {
    get title() { return t('Transaction invalid'); },
    get text() { return t('A payment in this block breaks a rule, for example it spends coins that do not exist. Re-mining cannot fix that. Undo the edit instead.'); }
  }
};

// A known status, or 'valid' for anything else.
/** @type {(status: string) => BlockStatus} */
export function statusKind(status) {
  return Object.hasOwn(STATUSES, status) ? /** @type {BlockStatus} found in STATUSES */ (status) : 'valid';
}

// The status as { title, text }: its name and the sentence that explains it.
export function statusSentence(/** @type {string} */ status) {
  return STATUSES[statusKind(status)];
}

// Text status of a block, never color alone.
export function statusLabel(/** @type {string} */ status) {
  return statusSentence(status).title;
}

// Why re-mining cannot repair a block: the ledger rule it breaks, in one sentence.
export function issueText(/** @type {IssueReason | undefined} */ reason, /** @type {number} */ index) {
  switch (reason) {
    case 'signature': return t('A transfer in block #{index} no longer matches its signature.', { index });
    case 'missing-input': return t('Block #{index} spends an output of the edited transaction. Its transaction ID changed, so that output can no longer be found under the old ID.', { index });
    case 'double-spend': return t('Block #{index} spends a coin that was already spent.', { index });
    case 'overspend': return t('Block #{index} pays out more than the total value of its inputs.', { index });
    case 'coinbase-overclaim': return t('The coinbase of block #{index} claims more than the new coins plus fees.', { index });
    default: return t('Block #{index} breaks a transaction rule.', { index });
  }
}

// An edit can break a signature and the hash at once. Show the rule that
// re-mining cannot fix first, without hiding the other failed checks.
/** @type {(view: Pick<BlockModel, 'issue' | 'signaturesValid' | 'hashMatches' | 'meetsTarget'>) => CheckKind} */
export function checkFor(view) {
  if (view.issue || view.signaturesValid === false) return 'tx';
  if (!view.hashMatches) return 'content';
  return view.meetsTarget ? 'link' : 'target';
}

// The link from block view.index - 1 into `view`. `previous` is the view before it.
// ok: intact (neutral); broken: the stored previous hash differs (red);
// dependent: the stored previous hash is the predecessor's hash *as mined*,
// but the predecessor changed afterwards (amber, "Link unchanged"). `word` is the
// link's state in one word: intact, unchanged or broken.
export function linkInto(/** @type {BlockModel} */ view, /** @type {BlockModel | null | undefined} */ previous) {
  const k = view.index;
  const p = k - 1;
  if (!view.linkIntact || view.status === 'link-broken') {
    return {
      state: 'broken', title: statusLabel('link-broken'), word: t('broken'),
      text: t('#{k} stores {hash}, not the hash of #{p}', { k, hash: shortHash(view.prevHash), p }),
      label: t('Link broken: block {k} does not store the hash of block {p}', { k, p })
    };
  }
  if (previous && previous.status === 'hash-mismatch') {
    return {
      state: 'dependent', title: t('Link unchanged'), word: t('unchanged'),
      text: t('#{k} still stores {hash}, #{p} as mined', { k, hash: shortHash(view.prevHash), p }),
      label: t('Link unchanged: block {k} still stores {hash}, the hash of block {p} as mined', { k, hash: shortHash(view.prevHash), p })
    };
  }
  return {
    state: 'ok', title: t('Link intact'), word: t('intact'),
    text: t('#{k} stores the hash of #{p}', { k, p }),
    label: t('Link intact: block {k} stores the hash of block {p}', { k, p })
  };
}

// Link from the newest block to the candidate (not mined yet).
export function pendingLink(/** @type {number} */ candidateIndex, /** @type {Candidate['state'] | undefined} */ state) {
  const p = candidateIndex - 1;
  if (state === 'paused') {
    return { state: 'pending', title: t('Paused'),
      text: t('#{candidateIndex} waits until the chain is valid', { candidateIndex }),
      label: t('Not linked yet: block {candidateIndex} waits until the chain is valid', { candidateIndex }) };
  }
  const text = t('#{candidateIndex} will store the hash of #{p}', { candidateIndex, p });
  if (state === 'mining') {
    return { state: 'pending', title: t('Being mined'), text,
      label: t('Not linked yet: block {candidateIndex} is being mined and will store the hash of block {p}', { candidateIndex, p }) };
  }
  return { state: 'pending', title: t('Not mined yet'), text,
    label: t('Not linked yet: block {candidateIndex} will store the hash of block {p}', { candidateIndex, p }) };
}

// The four checks are independent. In particular, changing a transaction
// changes the recomputed hash, not the proof stored in the header.
export function healthSummary(/** @type {BlockModel[]} */ views) {
  const firstBroken = views.find(view => view.status !== 'valid')?.index ?? null;
  const summary = { valid: firstBroken == null, firstBroken, minedCount: 0, hashOk: 0, targetOk: 0, linkOk: 0, txOk: 0 };
  for (const view of views) {
    if (view.isGenesis) continue;
    summary.minedCount++;
    if (view.hashMatches) summary.hashOk++;
    if (view.meetsTarget) summary.targetOk++;
    if (view.linkIntact) summary.linkOk++;
    if (!view.issue && view.signaturesValid) summary.txOk++;
  }
  return summary;
}

// Text of the candidate in each state; `short` for the list, where "Mine below" fits.
export function candidateCopy(/** @type {Candidate} */ candidate, { short = false } = {}) {
  const { index, txCount = 0, state = 'idle', elapsedMs, attempts, slow = false } = candidate;
  const transactions = txCount === 1 ? t('1 transaction') : t('{n} transactions', { n: txCount });
  if (state === 'mining') {
    const elapsed = formatSeconds((elapsedMs ?? 0) / 1000);
    const seconds = elapsed?.slice(0, -2);
    const tries = typeof attempts === 'number' && Number.isFinite(attempts) ? attempts.toLocaleString(locale() === 'de' ? 'de-DE' : 'en-US') : null;
    const progress = slow
      // eslint-disable-next-line pow/plural-by-count -- a decimal takes the plural
      ? t('being mined in slow motion for {seconds} seconds', { seconds })
      // eslint-disable-next-line pow/plural-by-count -- a decimal takes the plural
      : t('being mined for {seconds} seconds', { seconds });
    const count = !tries ? '' : attempts === 1 ? t(', 1 try so far') : t(', {tries} tries so far', { tries });
    return { tag: slow ? t('slow motion') : null, time: elapsed, what: t('{n} tx', { n: txCount }), tries, down: t('Race below'),
      label: t('Candidate block {index}, {progress}, {transactions}{count}', { index, progress, transactions, count }) };
  }
  const time = t('not mined');
  if (state === 'fresh') {
    // Block #1 of a fresh chain holds only its reward; Start demo mines it.
    // `brief` for the compact tile, whose line is too short for the German term.
    const what = t('reward only');
    return { tag: null, time, what, brief: locale() === 'de' ? t('reward') : what, action: candidate.start ? t('Start demo') : null, down: t('Start demo below'),
      label: t('Candidate block {index}, not mined yet, it holds only the mining reward', { index }) };
  }
  const what = t('{n} tx waiting', { n: txCount });
  if (state === 'paused') {
    return { tag: t('paused'), time, what, down: t('Continue below'),
      label: t('Candidate block {index}, paused while the chain is invalid, {transactions} waiting', { index, transactions }) };
  }
  return { tag: null, time, what, action: candidate.start ? (short ? t('Mine') : t('Press to mine')) : null,
    down: candidate.repeating ? t('Auto-mine on') : short ? t('Mine below') : t('Mine it below'),
    label: t('Candidate block {index}, not mined yet, {transactions} waiting', { index, transactions }) };
}

// Root cause a dependent block sits on: the nearest broken block before it.
export function brokenBefore(/** @type {BlockModel[]} */ views, /** @type {number} */ index) {
  for (let i = index - 1; i >= 0; i--) {
    if (views[i] && stateOf(views[i]) === 'broken') return views[i].index;
  }
  return null;
}
