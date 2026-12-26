import { selectPayments } from '../lib/blockTemplate.js';

// A fixed round from the simulator. The bid prices a 226-byte estimate,
// while the actual transfers can be a byte shorter. The URL names this
// exercise alone. A visit never needs a saved chain, keys or mining.
export const bids = [5, 20];

export function feeRound(bid, linked = true) {
  function payment(id, size, rate, parents = []) {
    return { id, size, bid: rate, fee: 226 * rate, parents, valid: true };
  }
  const payments = [
    payment('X', 226, 1),
    ...[225, 225, 226, 225, 225, 226].map((size, i) => payment(`P${i + 1}`, size, 5))
  ];
  if (bid) payments.push(payment('Y', 225, bid, linked ? [0] : []));
  const { included, waiting, bytes, space } = selectPayments(payments);
  const x = payments[0];
  const y = bid ? payments.at(-1) : null;
  const pair = y && linked ? { size: x.size + y.size, fee: x.fee + y.fee } : null;
  return { included: included.map(i => payments[i]), waiting: waiting.map(i => payments[i]),
    bytes, space, x, y, pair, success: included.includes(0) };
}
