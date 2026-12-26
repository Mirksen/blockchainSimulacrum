// Keep one selection for this visit. A receipt can outlive the next race,
// but never crosses a reset. Look only in the pool or the known block.
export function follow(txid, pinned = false) {
  return { txid, pinned, blockIndex: null, lastWait: null, selection: null };
}

function choice(template, index, memPool) {
  const entry = template.entries[index];
  if (!entry) return null;
  const group = template.packages.find(candidate => candidate.indices.includes(index));
  return {
    reason: template.reasons[index] ?? null, free: template.space - template.bytes,
    size: entry.size, rate: entry.rate, count: group?.indices.length, groupRate: group?.rate,
    related: group?.indices.filter(i => i !== index).map(i => memPool[i].createHash())
  };
}

// Read the proposal before the pool changes. Only the accepted block decides
// inclusion. Never attribute a reason from a different proposal to a result.
export function recordPayment(payment, { memPool, blockTemplate }, block, height) {
  if (!payment || payment.blockIndex != null) return payment;
  const ids = block.transactions.slice(1).map(tx => tx.createHash());
  const included = ids.includes(payment.txid);
  const matches = blockTemplate.included.length === ids.length &&
    blockTemplate.included.every((index, i) => memPool[index].createHash() === ids[i]);
  const index = memPool.findIndex(tx => tx.createHash() === payment.txid);
  const selection = matches ? choice(blockTemplate, index, memPool) : null;
  if (included) return { ...payment, blockIndex: height, selection };
  return { ...payment, lastWait: { height, selection } };
}

export function paymentView(payment, { blocks, blockStatus, memPool, blockTemplate, describeTx, chainValid }) {
  if (!payment) return null;
  const { txid, blockIndex } = payment;
  const pending = blockIndex === null;
  const candidates = pending ? memPool : blocks[blockIndex]?.transactions;
  const index = candidates?.findIndex(tx => tx.createHash() === txid) ?? -1;
  if (index < 0) return { txid, missing: true };
  const valid = pending ? chainValid : blockStatus[blockIndex].status === 'valid';
  const selection = pending ? (valid ? choice(blockTemplate, index, memPool) : null) : payment.selection;
  // Keep the original grouping, but display current wallet names. The
  // mempool and the accepted block both list ancestors before descendants.
  const group = valid && selection?.count > 1
    ? candidates.filter(tx => tx.createHash() === txid || selection.related.includes(tx.createHash())).map(describeTx)
    : [];
  return {
    ...payment, transaction: describeTx(candidates[index]), valid, nextIndex: blocks.length,
    selection, group
  };
}
