// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ParticipantDetailsModal } from '../components/ParticipantDetailsModal';
import { Participant } from '../lib/blockchain';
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
  expect(screen.getByText('42 %')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Miner details' }));
  expect(onOpenMiner).toHaveBeenCalledWith('Fixture Miner');
});
