// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ParticipantDetailsModal } from '../components/ParticipantDetailsModal';
import { TransactionDetailsModal } from '../components/TransactionDetailsModal';
import { candidateHash, createBlockchain } from '../lib/blockchain';
import { meetsTarget } from '../../../shared/bitcoin-block.mjs';
import { DETAILS_HINTS } from '../lib/hints/details';

vi.mock('../components/Modal', () => ({ Modal: ({ children }) => <div role="dialog">{children}</div> }));
afterEach(cleanup);

function mine(chain, name = 'Miner') {
  const candidate = chain.prepareCandidate(chain.getParticipantByName(name));
  let nonce = 0;
  while (!meetsTarget(candidateHash(candidate, nonce), candidate.bits)) nonce++;
  return chain.acceptBlock(candidate, nonce, candidateHash(candidate, nonce)).block;
}

let chain;
let transfer;
beforeAll(() => {
  chain = createBlockchain({ participants: ['Miner', 'Bob'], miners: ['Miner'], miningDifficulty: 1 });
  mine(chain);
  mine(chain);
  transfer = chain.createTransaction('Miner', 'Bob', 5, 0.25, 'Coffee');
});

describe('TransactionDetailsModal', () => {
  it('moves focus from an unanswered prediction to the exact block when that control disappears', () => {
    const transaction = chain.describer()(transfer);
    const view = blockIndex => <TransactionDetailsModal transaction={transaction} height={3} blockIndex={blockIndex}
      followed={{ transaction, txid: transaction.txid, blockIndex, nextIndex: blockIndex ? 4 : 3, valid: true }}
      onPredict={vi.fn()} onShowBlock={vi.fn()} />;
    const { rerender } = render(view(null));
    screen.getByRole('button', { name: 'Still waiting' }).focus();
    rerender(view(3));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Show in block #3' }));
  });

  it('separates the tentative byte fee, an earlier prediction and the first confirmation', () => {
    const transaction = chain.describer()(transfer);
    const selection = { size: 250, rate: 1, count: 1, free: 1 };
    const payment = { transaction, txid: transaction.txid, blockIndex: null, nextIndex: 4, valid: true, selection };
    const view = record => <TransactionDetailsModal height={6} transaction={transaction} followed={record}
      blockIndex={record.blockIndex} chainValid onShowBlock={vi.fn()} onPredict={vi.fn()} />;
    const { rerender } = render(view(payment));
    expect(screen.getByRole('group', { name: 'What do you expect for block #4?' })).toBeTruthy();
    expect(screen.getByText(/This payment takes 250 bytes/).textContent).toContain('1 satoshi (sat/B). The block has 1 byte left.');
    rerender(view({ ...payment, blockIndex: 5, nextIndex: 7, prediction: { height: 4, included: true } }));
    expect(screen.getByText('First confirmation in block #5')).toBeTruthy();
    expect(screen.getByText(/This payment took 250 bytes/).textContent).toContain('adds a confirmation');
    expect(screen.getByText('You expected the payment in block #4. It was still waiting after that block.')).toBeTruthy();
    expect(screen.queryByText(/The block has .* left/)).toBeNull();
  });

  it('distinguishes a selected package from a full block, an edit and an unexplained outcome', () => {
    const transaction = chain.describer()(transfer);
    const selection = { size: 226, rate: 1, count: 2, groupRate: 10.52, related: ['ddaaf00d1234'], free: 174 };
    const payment = { transaction, txid: transaction.txid, blockIndex: null, nextIndex: 4, valid: true, selection,
      group: [transaction, { txid: 'ddaaf00d1234', from: 'Bob', to: 'Alice' }],
      lastWait: { height: 3, selection: { reason: 'full', size: 226, free: 174 } } };
    const show = vi.fn();
    const predict = vi.fn();
    const view = record => <TransactionDetailsModal height={4} transaction={transaction} followed={record}
      blockIndex={record.blockIndex} chainValid={record.valid} onShowBlock={show} onPredict={predict} />;
    const { rerender } = render(view(payment));
    const status = () => document.querySelector('.payment-status [role=status]').textContent;
    expect(status()).toContain('Proposed for block #4 · still unconfirmed');
    expect(status()).toContain('2 linked payments');
    screen.getByText('Which payments belong together?').click();
    expect(screen.getByText('ddaaf00d1234').parentElement.textContent).toContain('Bob → Alice');
    expect(status()).toContain('10.52 sat/B');
    expect(status()).toContain('Left out of #3. It needs 226 B. Only 174 B remain');
    screen.getByRole('button', { name: 'Still waiting' }).click();
    expect(predict).toHaveBeenCalledWith(transaction.txid, 4, false);
    const waiting = { reason: 'parent', free: 320 };
    rerender(view({ ...payment, group: [], selection: waiting }));
    expect(status()).toContain('The group does not fit in the remaining 320 B');
    rerender(view({ ...payment, lastWait: { height: 3, selection: waiting } }));
    expect(status()).toContain('174 bytes');
    expect(status()).toContain('Left out of #3. It needs coins from another waiting payment. The group does not fit in the remaining 320 B');
    rerender(view({ ...payment, valid: false }));
    expect(status()).toContain('Confirmations paused');
    expect(status()).not.toContain('Proposed');
    expect(screen.queryByRole('button', { name: 'Still waiting' })).toBeNull();
    rerender(view({ ...payment, blockIndex: 4, nextIndex: 5, selection: null, group: [], lastWait: null,
      prediction: { included: false, height: 4 } }));
    expect(status()).toBe('First confirmation in block #4');
    expect(screen.getByText('You expected the payment to wait. It made it into block #4.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'In the block' })).toBeNull();
    expect(predict).toHaveBeenCalledTimes(1);
    screen.getByRole('button', { name: 'Show in block #4' }).click();
    expect(show).toHaveBeenCalledWith(4, transaction.txid);
  });

  const list = name => within(screen.getByRole('list', { name }));

  it('shows the coins going in, the outputs coming out and the fee between them', () => {
    render(<TransactionDetailsModal transaction={chain.describer()(transfer)} blockIndex={null} onClose={() => {}} />);
    expect(screen.getByText('Unconfirmed')).toBeTruthy();
    expect(screen.getByRole('figure').textContent).toContain('2 inputs');
    expect(screen.getByText('Inputs (2)')).toBeTruthy();
    expect(list('Inputs').getAllByRole('listitem')).toHaveLength(2);
    expect(list('Inputs').getAllByText('3.12500000')).toHaveLength(2);
    expect(screen.getByText('Outputs (3)')).toBeTruthy();
    const outputs = list('Outputs').getAllByRole('listitem').map(item => item.textContent);
    expect(outputs[0]).toMatch(/^PaymentBob5\.00000000/);
    expect(outputs[1]).toMatch(/^ChangeMiner1\.00000000/);
    expect(outputs[2]).toMatch(/^Memo0\.00000000Coffee · cannot be spent/);
    expect(screen.getByRole('group', { name: 'Fee' }).textContent).toContain('6.25000000 − 6.00000000 = 0.25000000');
    expect(screen.getByText('The owner’s signature fits every input')).toBeTruthy();
    expect(screen.getByText('Mempool')).toBeTruthy();
  });

  it('explains the scripts and shows the bytes behind the txid', () => {
    const view = chain.describer()(transfer);
    render(<TransactionDetailsModal transaction={view} blockIndex={2} onClose={() => {}} />);
    expect(screen.getByText(view.txid)).toBeTruthy();
    expect(screen.getByText(view.hex)).toBeTruthy();
    expect(screen.getByText(`Raw bytes (${view.size} bytes)`)).toBeTruthy();
    expect(screen.getByText('Transaction ID (TXID)').getAttribute('data-hint')).toBe(DETAILS_HINTS['details.txid'].text);
    expect(screen.getAllByText(/^OP_DUP OP_HASH160 [0-9a-f]{40} OP_EQUALVERIFY OP_CHECKSIG$/).length).toBeGreaterThan(0);
  });

  it('shows a coinbase as new coins without inputs', () => {
    const coinbase = chain.describer()(chain.blockArray[1].transactions[0]);
    const { rerender } = render(<TransactionDetailsModal transaction={coinbase} blockIndex={1} height={3} chainValid={false} onClose={() => {}} />);
    // A block in a broken part of the chain confirms nothing.
    expect(screen.getByText('Not valid')).toBeTruthy();
    expect(screen.queryByText(/confirmation/)).toBeNull();
    rerender(<TransactionDetailsModal transaction={coinbase} blockIndex={1} onClose={() => {}} />);
    expect(screen.getByText('Coinbase: new coins and fees, no earlier output spent')).toBeTruthy();
    expect(screen.getByText('No signature required for a coinbase')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Fee' })).toBeNull();
  });

  it('names an input whose coin no longer exists', () => {
    const edited = createBlockchain({ participants: ['Miner', 'Bob'], miners: ['Miner'], miningDifficulty: 1 });
    mine(edited);
    const pending = edited.createTransaction('Miner', 'Bob', 1, 0);
    edited.tamperTransaction(1, 0, 2);
    render(<TransactionDetailsModal transaction={edited.describer()(pending)} blockIndex={null} onClose={() => {}} />);
    expect(screen.getByText('output no longer exists')).toBeTruthy();
    expect(screen.getByText('A signature does not fit, or a spent coin no longer exists')).toBeTruthy();
  });
});

describe('ParticipantDetailsModal', () => {
  it('lists the unspent outputs whose sum is the balance', () => {
    const balances = chain.getAllBalances();
    const miner = chain.getParticipantByName('Miner');
    render(<ParticipantDetailsModal participant={miner} balance={balances[0]} blocks={chain.blockArray} describeTx={chain.describer()} onClose={() => {}} />);
    const latest = screen.getAllByRole('button', { name: /block #?\d+/ })[0];
    expect(latest.compareDocumentPosition(screen.getByText(miner.address)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('Coins (2 unspent outputs)')).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Unspent outputs' })).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText(miner.address)).toBeTruthy();
    expect(miner.address).toMatch(/^1/);
  });
});
