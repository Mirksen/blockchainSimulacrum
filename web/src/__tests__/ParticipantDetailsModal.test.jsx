// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ParticipantDetailsModal } from '../components/ParticipantDetailsModal';
import { candidateHash, createBlockchain, Participant } from '../lib/blockchain';
import { meetsTarget } from '../../../shared/bitcoin-block.mjs';
import { setLanguage } from '../i18n.js';
import { DETAILS_HINTS } from '../lib/hints/details';

// Native dialog behavior is exercised by the browser acceptance checks.
vi.mock('../components/Modal', () => ({ Modal: ({ children }) => <div role="dialog">{children}</div> }));
const PHRASE = `${'abandon '.repeat(11)}about`; // Public BIP39 zero-entropy fixture.
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('verifies recovery locally without changing the participant or its miner settings', () => {
  const participant = Participant.fromSeedPhrase('Fixture Miner', PHRASE, true);
  participant.hashpower = 7;
  participant.blocksWon = 3;
  const before = { ...participant };
  const recover = vi.spyOn(Participant, 'fromSeedPhrase');
  render(<ParticipantDetailsModal participant={participant} blocks={[]} onClose={() => {}} isMining={false} />);
  expect(screen.getByText('Demo recovery phrase (BIP39)')).toBeTruthy();
  expect(screen.getByText('about').closest('details')).toBeNull();
  expect(screen.getByText(/derives the private key/).closest('details')).toBeNull();
  expect(screen.getByText('about').lang).toBe('en');
  expect(screen.getByText('about').getAttribute('translate')).toBe('no');
  fireEvent.click(screen.getByText('Key path and recovery check'));
  fireEvent.click(screen.getByRole('button', { name: 'Verify recovery' }));
  expect(recover).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('status').textContent).toBe('Verified: this phrase recovers the same demo public key.');
  expect(participant).toEqual(before);
  expect(screen.getByText(/no extra passphrase/)).toBeTruthy();
});

it('explains the recovery phrase and its check through hints, also while the button is locked', () => {
  const participant = Participant.fromSeedPhrase('Fixture Miner', PHRASE, true);
  render(<ParticipantDetailsModal participant={participant} blocks={[]} onClose={() => {}} isMining />);
  expect(screen.getByText('Demo recovery phrase (BIP39)').getAttribute('data-hint')).toBe(DETAILS_HINTS['details.recovery-phrase'].text);
  fireEvent.click(screen.getByText('Key path and recovery check'));
  const verify = screen.getByRole('button', { name: 'Verify recovery' });
  expect(verify.disabled).toBe(true);
  expect(verify.closest('[data-hint]').getAttribute('data-hint')).toBe(DETAILS_HINTS['details.verify-recovery'].text);
});

it('shows a fixed failure message if phrase and public key do not match', () => {
  const participant = Participant.fromSeedPhrase('Fixture Wallet', PHRASE);
  participant.publicKey = 'synthetic-mismatched-public-key';
  render(<ParticipantDetailsModal participant={participant} blocks={[]} onClose={() => {}} />);
  fireEvent.click(screen.getByText('Key path and recovery check'));
  fireEvent.click(screen.getByRole('button', { name: 'Verify recovery' }));
  expect(screen.getByRole('status').textContent).toBe('Recovery could not be verified.');
});

it('shows a miner\'s share and opens its miner details instead of a second hashpower slider', () => {
  const participant = Participant.fromSeedPhrase('Fixture Miner', PHRASE, true);
  const onOpenMiner = vi.fn();
  render(<ParticipantDetailsModal participant={participant} blocks={[]} onClose={() => {}} share={42} onOpenMiner={onOpenMiner} />);
  expect(screen.queryByRole('slider')).toBeNull();
  expect(screen.getByText('42%')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Miner details' }));
  expect(onOpenMiner).toHaveBeenCalledWith('Fixture Miner');
});

it('shows one satoshi exactly on both sides, says it in words and gives a zero no sign', async () => {
  const chain = createBlockchain({ participants: ['Miner', 'Bob', 'Chris'], miners: ['Miner'], miningDifficulty: 1 });
  const mine = () => {
    const candidate = chain.prepareCandidate(chain.getParticipantByName('Miner'));
    let nonce = 0;
    while (!meetsTarget(candidateHash(candidate, nonce), candidate.bits)) nonce++;
    chain.acceptBlock(candidate, nonce, candidateHash(candidate, nonce));
  };
  mine();
  chain.createTransaction('Miner', 'Bob', 0.00000001, 0, 'Rent split');
  mine();
  const show = name => {
    cleanup();
    render(<ParticipantDetailsModal participant={chain.getParticipantByName(name)} balance={chain.getAllBalances().find(b => b.name === name)}
      blocks={chain.blockArray} describeTx={chain.describer()} onClose={() => {}} />);
    return [...document.querySelectorAll('.participant-details-modal .details-modal-stat-value')].map(value => value.textContent);
  };
  const amount = name => screen.getByRole('button', { name }).querySelector('.details-modal-row-amount').textContent;
  expect(show('Bob').slice(0, 2)).toEqual(['+0.00000001', '0.00']);
  expect(amount('From: Miner, block 2: 0.00000001, reference: Rent split')).toBe('+0.00000001');
  expect(show('Miner')[1]).toBe('-0.00000001');
  expect(amount('To: Bob, block 2: 0.00000001, reference: Rent split')).toBe('-0.00000001');
  expect(show('Chris').slice(0, 2)).toEqual(['0.00', '0.00']);
  try {
    await act(async () => { await setLanguage('de'); });
    expect(show('Bob').slice(0, 2)).toEqual(['+0,00000001', '0,00']);
    expect(amount('Von: Miner, Block 2: 0,00000001, Verwendungszweck: Rent split')).toBe('+0,00000001');
  } finally { await act(async () => { await setLanguage('en'); }); }
});
