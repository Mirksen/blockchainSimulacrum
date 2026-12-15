import { useId, useState } from 'react';
import { telemetry } from '../lib/telemetry';
import { createKeyPair, signMessage, verifyMessage } from '../lib/signatureLab';
import { createHints } from '../lib/hints';
import { CoachMark } from './workbench/CoachMark';
import './SignatureExperiment.css';

const PEOPLE = Object.freeze([['alice', 'Alice'], ['bob', 'Bob']]);
const NAMES = Object.freeze(Object.fromEntries(PEOPLE));
const DEFAULT_TEXT = 'Alice pays Bob 5 coins';

const { hint, term } = createHints({
  'public-key': name => ({ title: 'Public key', text: `${name}’s public key is made from the private key and can be shared with everyone. Anyone can use it to check what ${name} signed, but not to sign.` }),
  'private-key': name => ({ title: 'Private key', text: `Show ${name}’s private key. Only ${name} should ever see it: whoever has it can sign as ${name}. It is shown here so you can see it is just a large secret number.` }),
  'sign-text': { title: 'Payment to sign', text: 'The payment text the signer agrees to. Signing covers exactly this text: every letter and space counts.' },
  signer: name => ({ title: `Signer: ${name}`, text: `Choose ${name} as the signer. The Sign button then uses ${name}’s private key.` }),
  sign: name => ({ title: `Sign as ${name}`, text: `Sign the payment text with ${name}’s private key. The signature and the text are copied into Check below.` }),
  signature: { title: 'Signature', text: 'A number made from the payment text’s SHA-256 and a private key (ECDSA). It fits only this text and only the matching public key.' },
  'check-text': { title: 'Payment to check', text: 'The payment text the check uses. Change it, for example the amount, and the check runs again.' },
  'check-signature': { title: 'Signature to check', text: 'The signature the check uses, in hexadecimal. Change one character to see an edited signature fail.' },
  'check-with': name => ({ title: `Check with ${name}’s public key`, text: `Check the signature with ${name}’s public key. It passes only if ${name}’s private key signed exactly this text.` }),
});

const listOf = parts => parts.length < 2 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;

// Sign a payment: an isolated Chain lab experiment. Alice and Bob each hold a key pair made
// in this browser when the experiment opens; a signature from one private key fits only the
// matching public key and exactly the signed text.
export function SignatureExperiment({ onLessonEvent, coach = null, keys }) {
  const id = useId();
  const [pairs] = useState(() => keys ?? { alice: createKeyPair(), bob: createKeyPair() });
  const [text, setText] = useState(DEFAULT_TEXT);
  const [signer, setSigner] = useState('alice');
  const [last, setLast] = useState(null); // { signer, text, signature } of the last signing.
  const [checkText, setCheckText] = useState('');
  const [checkSignature, setCheckSignature] = useState('');
  const [checkWith, setCheckWith] = useState('alice');

  // Reports the check as the verdict will show it. Before any signing there is nothing to report.
  function check(made, nextText, nextSignature, nextWith) {
    if (!made) return;
    const nextValid = verifyMessage(pairs[nextWith].publicKey, nextText, nextSignature);
    // A new signing or verdict is a check. Mission evidence still gets every edit.
    if (made !== last || nextValid !== valid) void telemetry.track('experiment_action', {
      view: 'chain-lab', experiment: 'keys', action: 'signature_checked', valid: nextValid
    });
    onLessonEvent?.({ type: 'signature_checked', valid: nextValid,
      signer: made.signer, checkedWith: nextWith, messageChanged: nextText !== made.text, signatureChanged: nextSignature !== made.signature });
  }
  function sign() {
    const made = { signer, text, signature: signMessage(pairs[signer].privateKey, text) };
    setLast(made);
    setCheckText(made.text);
    setCheckSignature(made.signature);
    check(made, made.text, made.signature, checkWith);
  }
  function editText(value) {
    setCheckText(value);
    check(last, value, checkSignature, checkWith);
  }
  function editSignature(value) {
    setCheckSignature(value);
    check(last, checkText, value, checkWith);
  }
  function chooseCheckWith(person) {
    if (person === checkWith) return;
    setCheckWith(person);
    check(last, checkText, checkSignature, person);
  }

  const valid = last ? verifyMessage(pairs[checkWith].publicKey, checkText, checkSignature) : null;
  const causes = !last || valid ? [] : [
    checkText !== last.text && 'the text differs from the signed one',
    last.signer !== checkWith && `${NAMES[last.signer]} signed it with ${NAMES[last.signer]}’s private key, not ${NAMES[checkWith]}’s`,
    checkSignature !== last.signature && 'the signature was edited'
  ].filter(Boolean);

  return <div className="signature-lab">
    <div className="signature-lab-people">
      {PEOPLE.map(([person, name]) => <article key={person} className="signature-lab-person" aria-labelledby={`${id}-${person}`}>
        <h3 id={`${id}-${person}`}>{name}</h3>
        <dl className="signature-lab-kv">
          <dt {...term('public-key', name)}>Public key</dt>
          <dd><code>{pairs[person].publicKey}</code></dd>
        </dl>
        <details className="signature-lab-secret">
          <summary {...hint('private-key', name)}>Show {name}’s private key (secret)</summary>
          <code>{pairs[person].privateKey}</code>
        </details>
      </article>)}
    </div>

    <div className="signature-lab-cards">
      <section className="signature-lab-card" aria-labelledby={`${id}-sign`}>
        <h3 id={`${id}-sign`}>Sign</h3>
        <label htmlFor={`${id}-text`}>Payment to sign</label>
        <textarea id={`${id}-text`} rows={2} maxLength={300} value={text} {...hint('sign-text')}
          onChange={event => setText(event.target.value)} />
        <fieldset className="signature-lab-choice">
          <legend>Signer</legend>
          {PEOPLE.map(([person, name]) => <button key={person} type="button" className="btn btn-default" aria-pressed={signer === person}
            {...hint('signer', name)} onClick={() => setSigner(person)}>{name}</button>)}
        </fieldset>
        <CoachMark target="chain-lab.keys-sign" coach={coach}>
          <button type="button" className="btn btn-emphasized" {...hint('sign', NAMES[signer])} onClick={sign}>Sign as {NAMES[signer]}</button>
        </CoachMark>
        <dl className="signature-lab-kv signature-lab-made">
          <dt {...term('signature')}>Signature</dt>
          <dd>{last ? <><code>{last.signature}</code><span className="signature-lab-quiet">Signed by {NAMES[last.signer]}: “{last.text}”</span></>
            : <span className="signature-lab-quiet">No signature yet.</span>}</dd>
        </dl>
      </section>

      <CoachMark target="chain-lab.keys-check" coach={coach} className="signature-lab-coach">
        <section className="signature-lab-card" aria-labelledby={`${id}-check`}>
          <h3 id={`${id}-check`}>Check</h3>
          <label htmlFor={`${id}-check-text`}>Payment to check</label>
          <textarea id={`${id}-check-text`} rows={2} maxLength={300} value={checkText} {...hint('check-text')}
            onChange={event => editText(event.target.value)} />
          <label htmlFor={`${id}-check-signature`}>Signature to check</label>
          <textarea id={`${id}-check-signature`} className="signature-lab-hex" rows={3} spellCheck={false} value={checkSignature}
            {...hint('check-signature')} onChange={event => editSignature(event.target.value)} />
          <fieldset className="signature-lab-choice">
            <legend>Check with</legend>
            {PEOPLE.map(([person, name]) => <button key={person} type="button" className="btn btn-default" aria-pressed={checkWith === person}
              {...hint('check-with', name)} onClick={() => chooseCheckWith(person)}>{name}’s public key</button>)}
          </fieldset>
          <p className={`signature-lab-verdict${valid === null ? '' : valid ? ' is-valid' : ' is-invalid'}`} role="status">
            {valid === null ? 'Sign a payment first.' : valid ? 'Signature valid: this key signed exactly this text.' : <>
              <strong>Signature does not fit this key and text.</strong>
              {causes.length > 0 && <span className="signature-lab-cause"> Why: {listOf(causes)}.</span>}</>}
          </p>
        </section>
      </CoachMark>
    </div>

    <p className="chain-lab-note">The keys are created in this browser for this experiment and never leave it. The payment is virtual text, not a Bitcoin transaction: nothing here changes your simulator or wallets.</p>
  </div>;
}
