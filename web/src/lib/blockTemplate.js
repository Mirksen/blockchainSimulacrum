// Block space, scaled down from Bitcoin's so that a few transfers already compete for it:
// a block is at most MAX_BLOCK_BYTES, of which BLOCK_RESERVED_BYTES stay free for the
// 80-byte header, the transaction count and the coinbase (Bitcoin Core reserves room the
// same way). Payments share the rest.
export const MAX_BLOCK_BYTES = 1600;
export const BLOCK_RESERVED_BYTES = 300;
export const BLOCK_SPACE = MAX_BLOCK_BYTES - BLOCK_RESERVED_BYTES;
// Fee rates a sender can choose, in satoshis per byte.
export const FEE_RATES = Object.freeze([1, 5, 20]);
export const DEFAULT_FEE_RATE = 5;

// The workbench supplies validated mempool entries. The standalone exercise
// supplies only example sizes, fees and dependencies, never a wallet or ledger.
// Parent indices point backwards. Record the winning groups while choosing so
// the explanation can distinguish an ancestor taken along from an earlier pick.
/**
 * `fee` in satoshis. An entry that is not valid has neither fee nor rate and never enters a block.
 * @typedef {{ size: number, fee: number | null, valid: boolean, parents: number[] }} Payment
 * @typedef {{ index: number, size: number, valid: boolean, parents: number[], fee: number | null, rate: number | null }} TemplateEntry
 * Why a payment waits: no room, its parent waits, an edit orphaned it, or it came after the search had begun.
 * @typedef {'full' | 'parent' | 'invalid' | 'late'} WaitReason
 * @typedef {{ indices: number[], size: number, rate: number }} Package
 * @typedef {ReturnType<typeof selectPayments>} BlockTemplate
 * @param {Payment[]} payments
 * @param {number} [space]
 * @param {number} [closed]  A running search took its payments from the first `closed` entries. Later ones wait for its block.
 */
export function selectPayments(payments, space = BLOCK_SPACE, closed = payments.length) {
  /** @type {TemplateEntry[]} */
  const entries = payments.map(({ size, fee, valid, parents }, index) =>
    ({ index, size, fee: valid ? fee : null, rate: valid && fee !== null ? fee / size : null, valid, parents }));
  /** @type {Package[]} */
  const packages = [];
  /** @type {number[]} */
  const included = [];
  /** @type {Set<number>} */
  const taken = new Set();
  let bytes = 0;
  // The entry and every pending ancestor not yet in the block, in mempool order; the
  // mempool only accepts a transaction after the ones it spends from, so parents come first.
  const packageOf = (/** @type {TemplateEntry} */ entry) => {
    const members = new Set([entry.index]);
    let size = entry.size;
    // Set iteration visits newly added parents once. Every serialized transaction
    // adds bytes, so an oversized package cannot fit by visiting more ancestors.
    for (const index of members) {
      if (bytes + size > space) return null;
      for (const parent of entries[index].parents) {
        if (taken.has(parent) || members.has(parent)) continue;
        size += entries[parent].size;
        if (bytes + size > space) return null;
        members.add(parent);
      }
    }
    return { members: [...members].sort((a, b) => a - b).map(index => entries[index]), size };
  };
  for (;;) {
    /** @type {{ members: TemplateEntry[], size: number, rate: number } | null} */
    let best = null;
    for (const entry of entries) {
      if (!entry.valid || entry.index >= closed || taken.has(entry.index)) continue;
      const candidate = packageOf(entry);
      if (!candidate) continue;
      const { members, size } = candidate;
      const rate = members.reduce((sum, member) => sum + (member.fee ?? 0), 0) / size;
      if (!best || rate > best.rate) best = { members, size, rate };
    }
    if (!best) break;
    packages.push({ indices: best.members.map(member => member.index), size: best.size, rate: best.rate });
    best.members.forEach(member => { taken.add(member.index); included.push(member.index); });
    bytes += best.size;
  }
  const waiting = entries.filter(entry => entry.valid && !taken.has(entry.index))
    .sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0) || a.index - b.index).map(entry => entry.index)
    .concat(entries.filter(entry => !entry.valid).map(entry => entry.index));
  /** @type {Record<number, WaitReason | undefined>} */
  const reasons = Object.fromEntries(waiting.map(index => [index, !entries[index].valid ? 'invalid' : index >= closed ? 'late'
    : entries[index].parents.every(parent => taken.has(parent)) ? 'full' : 'parent']));
  const fees = included.reduce((sum, index) => sum + (entries[index].fee ?? 0), 0);
  return { included, waiting, reasons, entries, packages, bytes, space, fees };
}
