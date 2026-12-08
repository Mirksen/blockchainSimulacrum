/* @vitest-environment jsdom */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { SignatureExperiment } from '../components/SignatureExperiment';
import { activeMission, activeStep, initialProgress, MISSIONS, reduce } from '../lib/missions';
import { createKeyPair, verifyMessage } from '../lib/signatureLab';

afterEach(cleanup);

// Synthetic fixture keys: the private keys 1 and 2.
const KEYS = { alice: createKeyPair('0'.repeat(63) + '1'), bob: createKeyPair('0'.repeat(63) + '2') };
const TEXT = 'Alice pays Bob 5 coins';
const button = name => screen.getByRole('button', { name, exact: true });
const status = () => screen.getByRole('status').textContent;
const group = name => within(screen.getByRole('group', { name }));
const signatureField = () => screen.getByLabelText('Signature to check');

function renderExperiment() {
  const events = [];
  const index = MISSIONS.findIndex(mission => mission.id === 'sign-a-payment');
  let progress = { ...initialProgress(), completed: MISSIONS.slice(0, index).map(mission => mission.id) };
  const report = event => { events.push(event); progress = reduce(progress, event); };
  const element = () => <SignatureExperiment keys={KEYS} coach={activeMission(progress)?.id === 'sign-a-payment'
    ? { target: activeStep(progress).target } : null} onLessonEvent={report} />;
  const view = render(element());
  // Shows the coach mark of the current step, as the app does after each event.
  const follow = () => view.rerender(element());
  return { view, events, follow, progress: () => progress };
}

describe('SignatureExperiment', () => {
  it('shows each public key and keeps each private key behind a details toggle', () => {
    renderExperiment();
    for (const [name, person] of [['Alice', 'alice'], ['Bob', 'bob']]) {
      const card = within(screen.getByRole('article', { name }));
      expect(card.getByText(KEYS[person].publicKey)).toBeTruthy();
      const summary = card.getByText(`Show ${name}’s private key (secret)`);
      expect(summary.tagName).toBe('SUMMARY');
      expect(summary.closest('details').open).toBe(false);
      expect(summary.closest('details').textContent).toContain(KEYS[person].privateKey);
    }
    expect(status()).toBe('Sign a payment first.');
    expect(screen.getByText(/never leave it/).className).toBe('chain-lab-note');
  });

  it('has one filled primary action, labelled fields, pressed choices and hints', () => {
    const { view } = renderExperiment();
    expect(view.container.querySelectorAll('.btn-emphasized')).toHaveLength(1);
    expect(button('Sign as Alice').className).toContain('btn-emphasized');
    expect(screen.getByLabelText('Payment to sign').value).toBe(TEXT);
    expect(screen.getByLabelText('Payment to check').value).toBe('');
    expect(group('Signer').getByRole('button', { name: 'Alice' }).getAttribute('aria-pressed')).toBe('true');
    expect(group('Signer').getByRole('button', { name: 'Bob' }).getAttribute('aria-pressed')).toBe('false');
    expect(group('Check with').getByRole('button', { name: 'Alice’s public key' }).getAttribute('aria-pressed')).toBe('true');
    for (const control of view.container.querySelectorAll('button, textarea, summary')) {
      const text = control.getAttribute('data-hint');
      expect(text, control.outerHTML).toBeTruthy();
      expect(text.length).toBeLessThanOrEqual(320);
    }
    for (const heading of screen.getAllByRole('heading')) expect(heading.textContent).not.toMatch(/\.$/);
    expect(view.container.querySelector('[data-coach-target="chain-lab.keys-sign"].is-active')).toBeTruthy();
  });

  it('walks the three mission steps to completion', () => {
    const { view, events, follow, progress } = renderExperiment();
    fireEvent.change(signatureField(), { target: { value: 'ab' } });
    expect(events).toEqual([]);

    // 1. Sign as Alice and check with Alice's public key.
    fireEvent.click(button('Sign as Alice'));
    const aliceSignature = signatureField().value;
    expect(verifyMessage(KEYS.alice.publicKey, TEXT, aliceSignature)).toBe(true);
    expect(screen.getByLabelText('Payment to check').value).toBe(TEXT);
    expect(events.at(-1)).toEqual({ type: 'signature_checked', valid: true, signer: 'alice', checkedWith: 'alice',
      messageChanged: false, signatureChanged: false });
    expect(status()).toBe('Signature valid: this key signed exactly this text.');
    expect(progress().step).toBe(1);
    follow();
    expect(view.container.querySelector('[data-coach-target="chain-lab.keys-check"].is-active')).toBeTruthy();

    // 2. Change the amount in the checked payment.
    fireEvent.change(screen.getByLabelText('Payment to check'), { target: { value: 'Alice pays Bob 50 coins' } });
    expect(events.at(-1)).toMatchObject({ valid: false, signer: 'alice', checkedWith: 'alice', messageChanged: true, signatureChanged: false });
    expect(status()).toBe('Signature does not fit this key and text. Why: the text differs from the signed one.');
    expect(progress().step).toBe(2);
    follow();
    expect(view.container.querySelector('[data-coach-target="chain-lab.keys-sign"].is-active')).toBeTruthy();

    // 3. Sign the same payment as Bob and check it with Alice's public key.
    fireEvent.click(group('Signer').getByRole('button', { name: 'Bob' }));
    fireEvent.click(button('Sign as Bob'));
    expect(screen.getByLabelText('Payment to check').value).toBe(TEXT);
    expect(signatureField().value).not.toBe(aliceSignature);
    expect(events.at(-1)).toEqual({ type: 'signature_checked', valid: false, signer: 'bob', checkedWith: 'alice',
      messageChanged: false, signatureChanged: false });
    expect(status()).toBe('Signature does not fit this key and text. Why: Bob signed it with Bob’s private key, not Alice’s.');
    expect(progress().completed).toContain('sign-a-payment');
    expect(activeMission(progress())?.id).not.toBe('sign-a-payment');
    follow();
    expect(view.container.querySelector('.coach-mark.is-active')).toBeNull();

    // Bob's own public key accepts Bob's signature.
    fireEvent.click(group('Check with').getByRole('button', { name: 'Bob’s public key' }));
    expect(events.at(-1)).toMatchObject({ valid: true, signer: 'bob', checkedWith: 'bob' });
    expect(status()).toBe('Signature valid: this key signed exactly this text.');
  });

  it('names an edited signature as the cause', () => {
    const { events } = renderExperiment();
    fireEvent.click(button('Sign as Alice'));
    const signature = signatureField().value;
    fireEvent.change(signatureField(), { target: { value: signature.slice(0, -1) + (signature.at(-1) === '0' ? '1' : '0') } });
    expect(events.at(-1)).toMatchObject({ valid: false, signatureChanged: true, messageChanged: false });
    expect(status()).toBe('Signature does not fit this key and text. Why: the signature was edited.');
    fireEvent.change(signatureField(), { target: { value: 'not hex' } });
    expect(events.at(-1)).toMatchObject({ valid: false, signatureChanged: true });
  });

  it('creates its own key pairs when none are injected', () => {
    render(<SignatureExperiment />);
    fireEvent.click(button('Sign as Alice'));
    expect(status()).toBe('Signature valid: this key signed exactly this text.');
  });
});
