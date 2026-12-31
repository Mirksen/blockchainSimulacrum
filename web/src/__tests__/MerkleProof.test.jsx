// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChainLab } from '../components/ChainLab';
import { MerkleProof } from '../components/MerkleProof';
import { sampleBlock } from '../lib/merkleLab';

afterEach(cleanup);
const verdict = () => screen.getByRole('status');
// The pill states the verdict; the status line explains it.
const proven = () => { expect(screen.queryByText('Inclusion not proven')).toBeNull(); expect(screen.getByText('Inclusion proven')).toBeTruthy(); };
const notProven = () => { expect(screen.queryByText('Inclusion proven')).toBeNull(); expect(screen.getByText('Inclusion not proven')).toBeTruthy(); };
const saving = () => document.querySelector('.stage-lead').textContent;
const level = name => screen.getByRole('listitem', { name });
const flip = hash => (hash[0] === '0' ? '1' : '0') + hash.slice(1);

describe('MerkleProof', () => {
  it('reports actual proof results and discards evidence when the experiment unmounts', () => {
    const report = vi.fn();
    const { unmount } = render(<MerkleProof onLessonEvent={report} />);
    expect(report).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Tx 5 / }));
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'merkle_checked', valid: true, editedSibling: false }));
    const sibling = screen.getByLabelText(/^Sibling at level 0 /);
    const original = sibling.value;
    fireEvent.change(sibling, { target: { value: 'f'.repeat(64) } });
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ valid: false, editedSibling: false }));
    fireEvent.change(sibling, { target: { value: flip(original) } });
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ valid: false, malformed: false, failedAt: 1, editedSibling: true }));
    unmount();
    expect(report).toHaveBeenLastCalledWith({ type: 'lesson_reset' });
  });

  it('proves the chosen payment of the 16-transaction example with 4 hashes', () => {
    render(<MerkleProof />);
    const block = sampleBlock(16);
    expect(verdict().textContent).toContain('the entry is in the example block. This check does not verify a signature.');
    expect(saving()).toContain('4 neighbor hashes. The result is the Merkle root, the shared fingerprint of all 16 transactions');
    expect(screen.getAllByRole('button', { name: /^Tx \d+/ })).toHaveLength(16);
    expect(screen.getByRole('button', { name: /^Tx 5 / }).getAttribute('aria-pressed')).toBe('true');
    proven();
    expect(screen.getAllByText(block.root).length).toBeGreaterThanOrEqual(2);
    const path = within(screen.getByRole('list', { name: 'Proof path' }));
    expect(path.getAllByRole('listitem')).toHaveLength(5);
    expect(within(level('Level 4 · root')).getByText(block.root)).toBeTruthy();
    expect(screen.queryByText('Differs from the block’s tree here')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Tx 12 / }));
    expect(screen.getByLabelText('Payment text of transaction 12').value).toBe(block.texts[12]);
    expect(within(level('Level 0 · transaction')).getByText(block.txids[12])).toBeTruthy();
    proven();
  });

  it('fails at level 0 when the payment text changes, and only there', () => {
    render(<MerkleProof />);
    fireEvent.change(screen.getByLabelText('Payment text of transaction 5'), { target: { value: 'Payment 5: demo wallet F pays shop 36 600 virtual coins.' } });
    notProven();
    expect(verdict().textContent).toContain('The change starts at entry 5 on level 0.');
    expect(within(level('Level 0 · transaction')).getByText('Differs from the block’s tree here')).toBeTruthy();
    expect(screen.getAllByText('Differs from the block’s tree here')).toHaveLength(1);
    expect(level('Level 0 · transaction').className).toContain('is-failed');
    expect(level('Level 1').className).not.toContain('is-failed');
    fireEvent.click(screen.getByRole('button', { name: /^Tx 12 / }));
    fireEvent.change(screen.getByLabelText('Payment text of transaction 12'), { target: { value: 'New text' } });
    expect(verdict().textContent).toContain('The change starts at entry 12 on level 0.');
  });

  it('fails at the level above an edited sibling hash', () => {
    render(<MerkleProof />);
    const sibling = screen.getByLabelText(/^Sibling at level 1 /);
    fireEvent.change(sibling, { target: { value: flip(sibling.value) } });
    expect(document.querySelectorAll('.merkle-tree-node[data-role="sibling"][data-broken="true"]')).toHaveLength(1);
    expect(verdict().textContent).toMatch(/fails at level 2/);
    expect(within(level('Level 2')).getByText('Differs from the block’s tree here')).toBeTruthy();
    expect(screen.getAllByText('Differs from the block’s tree here')).toHaveLength(1);

    fireEvent.change(sibling, { target: { value: 'abc' } });
    expect(screen.getByText('Enter 64 hexadecimal characters.')).toBeTruthy();
    expect(verdict().textContent).toMatch(/sibling at level 1 is not a 64-character hash/);
  });

  it('changes block size: larger blocks show only the chosen payment and its path', () => {
    render(<MerkleProof />);
    fireEvent.click(screen.getByLabelText('4 transactions'));
    expect(saving()).toContain('2 neighbor hashes. The result is the Merkle root, the shared fingerprint of all 4 transactions');
    expect(screen.getAllByRole('button', { name: /^Tx \d+/ })).toHaveLength(4);
    proven();

    fireEvent.click(screen.getByLabelText('4,096 transactions'));
    expect(saving()).toContain('12 neighbor hashes. The result is the Merkle root, the shared fingerprint of all 4,096 transactions');
    expect(screen.queryAllByRole('button', { name: /^Tx \d+/ })).toHaveLength(0);
    const pick = screen.getByLabelText('Transaction number (0–4,095)');
    fireEvent.change(pick, { target: { value: '4000' } });
    expect(screen.getByLabelText('Payment text of transaction 4000').value).toBe(sampleBlock(4096).texts[4000]);
    expect(within(screen.getByRole('list', { name: 'Proof path' })).getAllByRole('listitem')).toHaveLength(13);
    proven();
    fireEvent.change(pick, { target: { value: '5000' } });
    expect(screen.getByText(/Enter a whole number from 0 to 4,095/)).toBeTruthy();
    expect(screen.getByLabelText('Payment text of transaction 4000')).toBeTruthy();
  });

  it('restores the example with one reset', () => {
    render(<MerkleProof />);
    fireEvent.click(screen.getByLabelText('256 transactions'));
    fireEvent.change(screen.getByLabelText('Payment text of transaction 5'), { target: { value: 'An altered toy payment.' } });
    notProven();
    fireEvent.click(screen.getByRole('button', { name: 'Reset example' }));
    expect(screen.getByLabelText('16 transactions').checked).toBe(true);
    expect(screen.getByLabelText('Payment text of transaction 5').value).toBe(sampleBlock(16).texts[5]);
    proven();
  });
  it('explains a sibling hash and its side in a hint bubble', () => {
    render(<MerkleProof />);
    expect(screen.getByLabelText(/^Sibling at level 1 /).getAttribute('data-hint'))
      .toContain('It sits on the right, so it goes after the current hash');
  });
});

describe('Chain lab experiment switch', () => {
  it('offers Prove a payment as the third experiment', () => {
    render(<ChainLab onClose={() => {}} />);
    const nav = within(screen.getByRole('navigation', { name: 'Chain lab experiment' }));
    expect(nav.getAllByRole('button').map(button => button.textContent)).toEqual(['Change the past', 'Competing branches',
      'Prove a payment', 'Two nodes', 'Double spend', 'Sign a payment']);
    fireEvent.click(nav.getByRole('button', { name: 'Prove a payment' }));
    expect(nav.getByRole('button', { name: 'Prove a payment' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('heading', { level: 2, name: 'Is this payment in the block?' })).toBeTruthy();
    expect(screen.queryByLabelText('Block 1 data')).toBeNull();
    fireEvent.click(nav.getByRole('button', { name: 'Change the past' }));
    expect(screen.getByLabelText('Block 1 data')).toBeTruthy();
  });
});
