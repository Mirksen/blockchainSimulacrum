export function followBlocks(session, listener) {
  const ledger = (rows) => new Map(rows.map((row) => [row.publicKey, Math.round(row.balance * 1e8)]));
  let before = ledger(session.getSnapshot().balances);
  return session.subscribe((events, snapshot) => {
    if (!events.length) return;
    const after = ledger(snapshot.balances),
      shifts = new Map();
    if (events.some((e) => e.type === 'block-accepted')) {
      for (const [id, value] of after) {
        const diff = value - before.get(id);
        if (diff) shifts.set(id, diff);
      }
    }
    before = after;
    listener(events, shifts);
  });
}

export function incomingPayments(pending) {
  const summary = new Map();
  for (const { to, amount } of pending) {
    const item = summary.get(to) ?? { count: 0, sats: 0 };
    item.count++;
    item.sats += Math.round(amount * 1e8);
    summary.set(to, item);
  }
  for (const item of summary.values()) {
    const total = Number((item.sats / 1e8).toFixed(8));
    item.description =
      item.count +
      ' incoming payment' +
      (item.count === 1 ? '' : 's') +
      ' pending · ' +
      total +
      ' awaiting confirmation';
  }
  return summary;
}
