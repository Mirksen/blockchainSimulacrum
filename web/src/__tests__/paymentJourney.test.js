import { expect, it } from 'vitest';
import { selectPayments } from '../lib/blockTemplate';
import { follow, paymentView, recordPayment } from '../lib/paymentJourney';

const tx = id => ({ createHash: () => id });
const x = tx('X');
const y = tx('Y');
const other = tx('other');
const block = (...included) => ({ transactions: [tx('reward'), ...included] });
const entries = [
  { size: 200, fee: 200, parents: [], valid: true },
  { size: 200, fee: 1000, parents: [], valid: true },
  { size: 200, fee: 4000, parents: [0], valid: true }
];
const proposed = { blocks: [], memPool: [x, other, y], blockTemplate: selectPayments(entries, 420), chainValid: true, describeTx: t => t };
const choice = id => paymentView(follow(id), proposed).selection;

it('attributes a package only to the payments that actually won together', () => {
  expect(choice('X')).toMatchObject({ count: 2, rate: 1, groupRate: 10.5, free: 20 });
  expect(choice('X').related).toEqual(['Y']);
  expect(choice('Y').related).toEqual(['X']);
  expect(choice('Y')).toMatchObject({ count: 2, rate: 20, groupRate: 10.5 });
  expect(choice('other')).toMatchObject({ reason: 'full', free: 20, size: 200 });
  const result = recordPayment(follow('X'), proposed, block(x, y), 9);
  expect(result).toMatchObject({ blockIndex: 9, selection: choice('X') });
  expect(recordPayment(result, proposed, block(other), 10)).toBe(result);
});

it('never explains the actual result using a different proposal', () => {
  const unexpected = block(other);
  expect(recordPayment(follow('other'), proposed, unexpected, 9)).toMatchObject({ blockIndex: 9, selection: null });
  expect(recordPayment(follow('X'), proposed, unexpected, 9)).toMatchObject({
    blockIndex: null, lastWait: { height: 9, selection: null }
  });
  const tight = { ...proposed, blockTemplate: selectPayments(entries, 215) };
  expect(paymentView(follow('Y'), tight).selection.reason).toBe('parent');
  expect(paymentView(follow('Y'), { ...tight, chainValid: false }).selection).toBeNull();
});
