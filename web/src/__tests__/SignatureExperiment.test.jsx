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
const signatureField = () => screen.getByLabelText('Signature');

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
      const card = within(screen.getByRole('article', { name: `${name}’s keys` }));
      expect(card.getByText(KEYS[person].publicKey)).toBeTruthy();
      const summary = card.getByText(`Show ${name}’s private key (secret)`);
      expect(summary.tagName).toBe('SUMMARY');
      expect(summary.closest('details').open).toBe(false);
      expect(summary.closest('details').textContent).toContain(KEYS[person].privateKey);
    }
    expect(status()).toBe('Sign a payment first.');
    expect(screen.getByText(/never leave it/).closest('details').className).toBe('stage-notes');
  });

  it('has one filled primary action, labelled fields, pressed choices and hints', () => {
    const { view } = renderExperiment();
    expect(view.container.querySelectorAll('.btn-emphasized')).toHaveLength(1);
    expect(button('Sign as Alice').className).toContain('btn-emphasized');
    expect(screen.getByLabelText('Demo payment text').value).toBe(TEXT);
    expect(signatureField().value).toBe('');
    expect(signatureField().readOnly).toBe(true);
    expect(group('Signer').getByRole('button', { name: 'Alice' }).getAttribute('aria-pressed')).toBe('true');
    expect(group('Signer').getByRole('button', { name: 'Bob' }).getAttribute('aria-pressed')).toBe('false');
    expect(group('Check with the public key of').getByRole('button', { name: 'Alice’s public key' }).getAttribute('aria-pressed')).toBe('true');
    for (const control of view.container.querySelectorAll('button, textarea, summary:not(.stage-notes > summary)')) {
      const text = control.getAttribute('data-hint');
      expect(text, control.outerHTML).toBeTruthy();
      expect(text.length).toBeLessThanOrEqual(320);
    }
    for (const heading of screen.getAllByRole('heading')) expect(heading.textContent).not.toMatch(/\.$/);
    expect(view.container.querySelector('[data-coach-target="chain-lab.keys-sign"].is-active')).toBeTruthy();
  });

  it('walks the three mission steps to completion', () => {
    const { view, events, follow, progress } = renderExperiment();
    // Editing the payment before anyone signed it is no check.
    fireEvent.change(screen.getByLabelText('Demo payment text'), { target: { value: 'Draft' } });
    fireEvent.change(screen.getByLabelText('Demo payment text'), { target: { value: TEXT } });
    expect(events).toEqual([]);

    // 1. Sign as Alice and check with Alice's public key.
    fireEvent.click(button('Sign as Alice'));
    const aliceSignature = signatureField().value;
    expect(verifyMessage(KEYS.alice.publicKey, TEXT, aliceSignature)).toBe(true);
    expect(screen.getByLabelText('Demo payment text').value).toBe(TEXT);
    expect(events.at(-1)).toEqual({ type: 'signature_checked', valid: true, signer: 'alice', checkedWith: 'alice',
      messageChanged: false, signatureChanged: false });
    expect(status()).toBe('Alice signed this exact text. The signature matches the public key you chose.');
    expect(progress().step).toBe(1);
    follow();
    expect(view.container.querySelector('[data-coach-target="chain-lab.keys-check"].is-active')).toBeTruthy();

    // 2. Change the amount in the checked payment.
    fireEvent.change(screen.getByLabelText('Demo payment text'), { target: { value: 'Alice pays Bob 50 coins' } });
    expect(events.at(-1)).toMatchObject({ valid: false, signer: 'alice', checkedWith: 'alice', messageChanged: true, signatureChanged: false });
    expect(status()).toBe('Alice signed the sentence with 5 coins. The signature does not fit the new sentence with 50 coins.');
    expect(progress().step).toBe(2);
    follow();
    expect(view.container.querySelector('[data-coach-target="chain-lab.keys-sign"].is-active')).toBeTruthy();

    // 3. Sign the same payment as Bob and check it with Alice's public key.
    fireEvent.click(group('Signer').getByRole('button', { name: 'Bob' }));
    fireEvent.click(button('Sign as Bob'));
    // Bob signs the payment as it stands on the stage: the edited one.
    expect(screen.getByLabelText('Demo payment text').value).toBe('Alice pays Bob 50 coins');
    expect(signatureField().value).not.toBe(aliceSignature);
    expect(events.at(-1)).toEqual({ type: 'signature_checked', valid: false, signer: 'bob', checkedWith: 'alice',
      messageChanged: false, signatureChanged: false });
    expect(status()).toBe('You are checking with Alice’s key. Bob signed the text. Select Bob to check it.');
    expect(progress().completed).toContain('sign-a-payment');
    expect(activeMission(progress())?.id).not.toBe('sign-a-payment');
    follow();
    expect(view.container.querySelector('.coach-mark.is-active')).toBeNull();

    // Bob's own public key accepts Bob's signature.
    fireEvent.click(group('Check with the public key of').getByRole('button', { name: 'Bob’s public key' }));
    expect(events.at(-1)).toMatchObject({ valid: true, signer: 'bob', checkedWith: 'bob' });
    expect(status()).toBe('Bob signed this text. Naming Alice in it does not mean she authorized a payment.');
  });

  it('uses the key being checked, even if the signer selection or more than one field changes', () => {
    renderExperiment();
    fireEvent.click(button('Bob'));
    fireEvent.click(button('Sign as Bob'));
    expect(screen.getByText('Does not match Alice')).toBeTruthy();
    fireEvent.click(button('Bob’s public key'));
    fireEvent.click(button('Alice'));
    expect(screen.getByText('Matches Bob')).toBeTruthy();
    expect(status()).toContain('Bob signed this text.');
    const input = screen.getByLabelText('Demo payment text');
    fireEvent.change(input, { target: { value: 'A different message' } });
    expect(screen.getByText('Text changed')).toBeTruthy();
    expect(status()).toContain('Bob signed the original text.');
    fireEvent.click(button('Alice’s public key'));
    expect(status()).toContain('the text differs');
    expect(status()).toContain('Bob signed it');
    fireEvent.click(button('Sign as Alice'));
    expect(status()).toContain('Alice signed this exact text.');
    fireEvent.click(button('Bob'));
    fireEvent.click(button('Sign as Bob'));
    fireEvent.click(button('Bob’s public key'));
    expect(status()).toContain('Bob signed this exact text.');
    expect(status()).not.toContain('Alice');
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
    expect(status()).toBe('Alice signed this exact text. The signature matches the public key you chose.');
  });
});
