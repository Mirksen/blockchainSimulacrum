// Pure helpers for the chain band and the chain timeline: short hashes, one
// view model per block, link states and the chain health summary.
// No React, no simulation calls; everything comes from the snapshot
// (blocks, blockStatus, participants, tamperedEdits) of the workbench session.

import GENESIS from '../../../../shared/genesis.json';
import { colorKeyOf } from './minerColors';

const BROKEN_STATUSES = new Set(['hash-mismatch', 'signature-invalid', 'transaction-invalid', 'link-broken']);

// First 6 + last 2 characters with "…" (web/DESIGN.md, "Chain band").
export function shortHash(hash) {
  if (typeof hash !== 'string' || hash.length === 0) return '';
  if (hash.length <= 8) return hash;
  return `${hash.slice(0, 6)}…${hash.slice(-2)}`;
}

// Number of leading "0" characters of a hash.
export function zerosOf(hash) {
  if (typeof hash !== 'string') return 0;
  const match = hash.match(/^0*/);
  return match ? match[0].length : 0;
}

// The zeros a block's target needs ("00"), or null without a target.
export function targetZeros(view) {
  return view.difficulty > 0 ? '0'.repeat(view.difficulty) : null;
}

// A coin amount with at least two decimals and at most eight: "2.00", "0.125".
export function formatAmount(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return String(value ?? '');
  const fixed = value.toFixed(8).replace(/0+$/, '');
  const [whole, fraction = ''] = fixed.split('.');
  return `${whole}.${fraction.padEnd(2, '0')}`;
}

// "7.1 s"; null when there is no duration (Genesis, unknown timestamps).
export function formatSeconds(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return null;
  return `${Math.max(0, seconds).toFixed(1)} s`;
}

// "7 s": a header's time has whole seconds, so an interval between blocks has too.
// How long ago a block was mined, from its header time, in whole minutes at the finest:
// "just now", "1 min ago", "2 h ago". No seconds, so nothing ticks while you watch.
export function formatAge(time, now = Math.floor(Date.now() / 1000)) {
  if (!Number.isFinite(time) || !Number.isFinite(now)) return null;
  const seconds = Math.max(0, now - time);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  const days = Math.floor(seconds / 86400);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

export function formatInterval(seconds) {
  return Number.isFinite(seconds) ? `${Math.max(0, seconds)} s` : null;
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
export function ordinal(position) {
  return ORDINALS[position - 1] ?? `number ${position}`;
}

// "#3 and #4", "#3, #4 and #5"
export function listBlocks(indices) {
  const names = indices.map(index => `#${index}`);
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

function minerOf(block, miners) {
  const script = (block.transactions ?? []).find(tx => tx?.isCoinbase)?.outputs[0]?.scriptPubKey;
  if (!script) return null;
  return miners.get(script) ?? null;
}

// One view model per block, oldest first.
export function buildBlockViews({ blocks = [], blockStatus = [], participants = [], tamperedEdits = [] } = {}) {
  const miners = new Map();
  for (const person of participants ?? []) {
    if (!miners.has(person.scriptPubKey)) miners.set(person.scriptPubKey, person);
  }
  const editsByBlock = new Map();
  for (const { blockIndex, txIndex, from, to } of tamperedEdits) {
    const edits = editsByBlock.get(blockIndex);
    const edit = { txIndex, from, to };
    if (edits) edits.push(edit);
    else editsByBlock.set(blockIndex, [edit]);
  }
  return blocks.map((block, index) => {
    const check = blockStatus[index] ?? {};
    const isGenesis = index === 0;
    const miner = isGenesis ? null : minerOf(block, miners);
    const minerName = isGenesis ? 'Genesis' : (miner?.name ?? 'Unknown miner');
    // The color key stays with a miner through a rename; a miner without a color is 'other'.
    const minerKey = isGenesis ? 'genesis' : (colorKeyOf(miner?.colorKey ?? minerName) ?? 'other');
    const previous = blocks[index - 1];
    // The genesis block has a fixed launch time, so block #1 has no mining interval.
    const seconds = index > 1 && Number.isFinite(block.time) && Number.isFinite(previous?.time)
      ? block.time - previous.time : null;
    const storedHash = check.storedHash ?? block.hash ?? '';
    const computedHash = check.computedHash ?? storedHash;
    const difficulty = Number.isFinite(block.difficulty) ? block.difficulty : 0;
    const status = check.status ?? 'valid';
    const edits = editsByBlock.get(index) ?? [];
    return {
      index,
      isGenesis,
      minerName,
      minerKey,
      txCount: (block.transactions ?? []).length,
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

export function isBrokenStatus(status) {
  return BROKEN_STATUSES.has(status);
}

// Tile/row state class for a block view.
export function stateOf(view) {
  if (view.status === 'built-on-broken') return 'dependent';
  if (isBrokenStatus(view.status)) return 'broken';
  return 'ok';
}

// Every block status once: its name (text, never color alone) and the sentence that
// explains it. The band, the list, the block card and the status hint all read here.
const STATUSES = {
  valid: { title: 'Valid', text: 'This block passes every check: its contents still produce its hash, the hash starts with enough zeros, and it correctly stores the hash of the block before it.' },
  'hash-mismatch': { title: 'Hash mismatch', text: 'Something in this block changed after it was mined. Its contents now produce a different hash from the one stored. Re-mining finds a new nonce that fixes it.' },
  'link-broken': { title: 'Link broken', text: 'This block still stores the old hash of the block before it. That block was changed and got a new hash, so the link no longer matches the previous block. Re-mining this block fixes the link.' },
  'built-on-broken': { title: 'Built on a broken block', text: 'This block itself checks out, but it sits on top of a broken block. A chain is only valid if every earlier block is valid too.' },
  'signature-invalid': { title: 'Signature invalid', text: 'A payment in this block was changed, so its digital signature no longer fits. Re-mining cannot fix that: only the sender’s private key could sign the new version. Undo the edit instead.' },
  'transaction-invalid': { title: 'Transaction invalid', text: 'A payment in this block breaks a rule, for example it spends coins that do not exist. Re-mining cannot fix that. Undo the edit instead.' }
};

// A known status, or 'valid' for anything else.
export function statusKind(status) {
  return Object.hasOwn(STATUSES, status) ? status : 'valid';
}

// The status as { title, text }: its name and the sentence that explains it.
export function statusSentence(status) {
  return STATUSES[statusKind(status)];
}

// Text status of a block, never color alone.
export function statusLabel(status) {
  return statusSentence(status).title;
}

// Why re-mining cannot repair a block: the ledger rule it breaks, in one sentence.
export function issueText(reason, index) {
  switch (reason) {
    case 'signature': return `A transfer in block #${index} no longer matches its signature.`;
    case 'missing-input': return `Block #${index} spends an output of the edited transaction. Its transaction ID changed, so that output can no longer be found under the old ID.`;
    case 'double-spend': return `Block #${index} spends a coin that was already spent.`;
    case 'overspend': return `Block #${index} pays out more than the total value of its inputs.`;
    case 'coinbase-overclaim': return `The coinbase of block #${index} claims more than the reward plus fees.`;
    default: return `Block #${index} breaks a transaction rule.`;
  }
}

// Whether the hash as it is now starts with the zeros its target needs.
export function hashChecksOut(view) {
  return view.hashMatches && view.meetsTarget;
}

// The link from block view.index - 1 into `view`. `previous` is the view before it.
// ok: intact (neutral); broken: the stored previous hash differs (red);
// dependent: the stored previous hash is the predecessor's hash *as mined*,
// but the predecessor changed afterwards (amber, "Link unchanged"). `word` is the
// link's state in one word: intact, unchanged or broken.
export function linkInto(view, previous) {
  const k = view.index;
  const p = k - 1;
  if (!view.linkIntact || view.status === 'link-broken') {
    return {
      state: 'broken', title: 'Link broken', word: 'broken',
      text: `#${k} stores ${shortHash(view.prevHash)}, not the hash of #${p}`,
      label: `Link broken: block ${k} does not store the hash of block ${p}`
    };
  }
  if (previous && previous.status === 'hash-mismatch') {
    return {
      state: 'dependent', title: 'Link unchanged', word: 'unchanged',
      text: `#${k} still stores ${shortHash(view.prevHash)}, #${p} as mined`,
      label: `Link unchanged: block ${k} still stores ${shortHash(view.prevHash)}, the hash of block ${p} as mined`
    };
  }
  return {
    state: 'ok', title: 'Link intact', word: 'intact',
    text: `#${k} stores the hash of #${p}`,
    label: `Link intact: block ${k} stores the hash of block ${p}`
  };
}

// Link from the newest block to the candidate (not mined yet).
export function pendingLink(candidateIndex, state) {
  const p = candidateIndex - 1;
  if (state === 'mining') {
    return { state: 'pending', title: 'Being mined', text: `#${candidateIndex} will store the hash of #${p}`,
      label: `Not linked yet: block ${candidateIndex} is being mined and will store the hash of block ${p}` };
  }
  if (state === 'paused') {
    return { state: 'pending', title: 'Paused', text: `#${candidateIndex} waits until the chain is valid`,
      label: `Not linked yet: block ${candidateIndex} waits until the chain is valid` };
  }
  return { state: 'pending', title: 'Not mined yet', text: `#${candidateIndex} will store the hash of #${p}`,
    label: `Not linked yet: block ${candidateIndex} will store the hash of block ${p}` };
}

// The zeros mined blocks need, when they all share one target ("00"); else null.
export function sharedTarget(views) {
  const mined = views.filter(view => !view.isGenesis);
  if (mined.length === 0) return null;
  const difficulty = mined[0].difficulty;
  if (difficulty <= 0 || mined.some(view => view.difficulty !== difficulty)) return null;
  return '0'.repeat(difficulty);
}

// Chain health summary computed from the views (Genesis has no target and no link,
// so hashes and links count the mined blocks only).
export function healthSummary(views) {
  const mined = views.filter(view => !view.isGenesis);
  const valid = views.every(view => view.status === 'valid');
  const hashOk = mined.filter(hashChecksOut).length;
  const linkOk = mined.filter(view => view.linkIntact).length;
  const target = sharedTarget(views);
  const hashPhrase = target ? `hashes start with ${target}` : 'hashes meet their target';
  // The same for the compact line: "start 00", "meet target".
  const shortHashPhrase = target ? `start ${target}` : 'meet target';

  const issues = [];
  const byStatus = status => views.filter(view => view.status === status).map(view => view.index);
  const changed = byStatus('hash-mismatch');
  const unsigned = byStatus('signature-invalid');
  const rejected = byStatus('transaction-invalid');
  const unlinked = byStatus('link-broken');
  const dependents = byStatus('built-on-broken');
  if (changed.length) issues.push(`${listBlocks(changed)} changed after mining`);
  if (unsigned.length) issues.push(`${listBlocks(unsigned)} ${unsigned.length > 1 ? 'have' : 'has'} a signature that no longer matches`);
  if (rejected.length) issues.push(`${listBlocks(rejected)} ${rejected.length > 1 ? 'break' : 'breaks'} a transaction rule`);
  for (const index of unlinked) issues.push(`#${index} does not store the hash of #${index - 1}`);
  if (dependents.length) {
    const roots = changed.length + unsigned.length + rejected.length + unlinked.length;
    issues.push(`${listBlocks(dependents)} ${dependents.length > 1 ? 'are' : 'is'} unchanged but built on ${roots === 1 ? 'it' : 'a broken block'}`);
  }

  return {
    valid,
    minedCount: mined.length,
    hashOk,
    linkOk,
    target,
    hashPhrase,
    shortHashPhrase,
    issues,
    firstBroken: views.find(view => view.status !== 'valid')?.index ?? null
  };
}

// Text of the candidate in each state; `short` for the list, where "Mine below" fits.
export function candidateCopy(candidate, { short = false } = {}) {
  const { index, txCount = 0, state = 'idle', elapsedMs, attempts, slow = false } = candidate;
  const tx = `${txCount} tx`;
  switch (state) {
    case 'mining': {
      const elapsed = formatSeconds((elapsedMs ?? 0) / 1000);
      const tries = Number.isFinite(attempts) ? attempts.toLocaleString('en-US') : null;
      return { tag: slow ? 'slow motion' : 'mining', time: elapsed, what: tx, tries, down: 'Race below',
        label: `Candidate block ${index}, being mined${slow ? ' in slow motion' : ''} for ${elapsed.replace(' s', ' seconds')}, ${txCount} transactions${tries ? `, ${tries} tries so far` : ''}` };
    }
    case 'paused':
      return { tag: 'paused', time: 'not mined', what: `${tx} waiting`, down: 'Repair below',
        label: `Candidate block ${index}, paused while the chain is invalid, ${txCount} transactions waiting` };
    case 'fresh':
      // Block #1 of a fresh chain holds only its reward; Start demo mines it.
      return { tag: 'next', time: 'not mined', what: 'reward only', action: candidate.start ? 'Start demo' : null, down: 'Start demo below',
        label: `Candidate block ${index}, not mined yet, it holds only the mining reward` };
    default:
      return { tag: 'next', time: 'not mined', what: `${tx} waiting`,
        action: candidate.start ? (short ? 'Mine' : 'Press to mine') : null,
        down: candidate.repeating ? 'Auto-mine on' : short ? 'Mine below' : 'Mine it below',
        label: `Candidate block ${index}, not mined yet, ${txCount} transactions waiting` };
  }
}

// Root cause a dependent block sits on: the nearest broken block before it.
export function brokenBefore(views, index) {
  for (let i = index - 1; i >= 0; i--) {
    if (views[i] && stateOf(views[i]) === 'broken') return views[i].index;
  }
  return null;
}
