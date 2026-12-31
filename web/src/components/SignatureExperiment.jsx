import { t } from '../i18n.js';
import { useId, useRef, useState } from 'react';
import { StageJump } from './StageJump';
import { telemetry } from '../lib/telemetry';
import { createKeyPair, signMessage, verifyMessage } from '../lib/signatureLab';
import { createHints } from '../lib/hints';
import { textHash } from '../lib/textHash';
import { CoachMark } from './workbench/CoachMark';
import SealDisc from './SealDisc';
import { StageHead, StagePill } from './Stage';
import './SignatureExperiment.css';

const PEOPLE = Object.freeze([['alice', 'Alice'], ['bob', 'Bob']]);
const NAMES = Object.freeze(Object.fromEntries(PEOPLE));
const DEFAULT_TEXT = 'Alice pays Bob 5 coins';

// Recognize the example for the explanation only. The check always uses the entire text.
function demoAmount(text) {
  const match = /^Alice pays Bob ([1-9]\d{0,8}) coins?$/.exec(text);
  if (!match) return null;
  const count = Number(match[1]);
  return count === 1 ? t('1 coin') : t('{count} coins', { count });
}

const { hint, term } = createHints({
  'public-key': name => ({ title: t('Public key'), text: t('{p0}’s public key is made from the private key and can be shared with everyone. Anyone can use it to check what {p1} signed, but not to sign.', { p0: name, p1: name }) }),
  'private-key': name => ({ title: t('Private key'), text: t('Show {p0}’s private key. Only {p1} should ever see it: whoever has it can sign as {p2}. It is shown here so you can see it is just a large secret number.', { p0: name, p1: name, p2: name }) }),
  payment: signed => ({ title: t('Demo payment text'), text: signed
    ? t('The signature fits only the text that was signed. Change it, for example the amount, and the check fails.')
    : t('The payment text the signer agrees to. Signing covers exactly this text: every letter and space counts.') }),
  signer: name => ({ title: t('Signer: {p0}', { p0: name }), text: t('Choose {p0} as the signer. The button below then signs with {p1}’s private key.', { p0: name, p1: name }) }),
  sign: name => ({ title: t('Sign as {p0}', { p0: name }), text: t('Sign the payment above with {p0}’s private key. A new signature replaces the old one.', { p0: name }) }),
  signature: { get title() { return t('Signature'); }, get text() { return t('Two numbers written as one code, made from the payment text’s SHA-256 and a private key (ECDSA). They fit only this text and the matching public key. Change one character to see an edited signature fail.'); } },
  'check-with': name => ({ title: t('Check with {p0}’s public key', { p0: name }), text: t('Check the signature with {p0}’s public key. It passes only if {p1}’s private key signed exactly this text.', { p0: name, p1: name }) }),
});

const listOf = parts => parts.length < 2 ? parts[0] : t('{p0} and {p1}', { p0: parts.slice(0, -1).join(', '), p1: parts.at(-1) });

// Sign a payment: an isolated Chain lab experiment. Alice and Bob each hold a key pair made
// in this browser when the experiment opens; a signature from one private key fits only the
// matching public key and exactly the signed text. One payment is on the stage: signing covers
// it as it stands, and every later edit is checked against that signature.
export function SignatureExperiment({ link, onLessonEvent, coach = null, keys }) {
  const id = useId();
  const [pairs] = useState(() => keys ?? { alice: createKeyPair(), bob: createKeyPair() });
  const [text, setText] = useState(DEFAULT_TEXT);
  const signRef = useRef(null);
  const [signer, setSigner] = useState('alice');
  const [last, setLast] = useState(null); // { signer, text, signature } of the last signing.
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
    setCheckSignature(made.signature);
    check(made, made.text, made.signature, checkWith);
  }
  function editText(value) {
    setText(value);
    check(last, value, checkSignature, checkWith);
  }
  function editSignature(value) {
    setCheckSignature(value);
    check(last, text, value, checkWith);
  }
  function chooseCheckWith(person) {
    if (person === checkWith) return;
    setCheckWith(person);
    check(last, text, checkSignature, person);
  }

  const valid = last ? verifyMessage(pairs[checkWith].publicKey, text, checkSignature) : null;
  const causes = !last || valid ? [] : [
    text !== last.text && t('the text differs from the signed one'),
    last.signer !== checkWith && t('{p0} signed it with {p1}’s private key, not {p2}’s', { p0: NAMES[last.signer], p1: NAMES[last.signer], p2: NAMES[checkWith] }),
    checkSignature !== last.signature && t('the signature was edited')
  ].filter(Boolean);

  const checked = NAMES[checkWith];
  const textOnly = causes.length === 1 && text !== last.text;
  const keyOnly = causes.length === 1 && last.signer !== checkWith;
  const verdict = !last ? t('Not signed yet') : valid ? t('Matches {name}', { name: checked })
    : textOnly ? t('Text changed') : keyOnly ? t('Does not match {name}', { name: checked }) : t('Signature invalid');

  function feedback() {
    if (!last) return t('Sign a payment first.');
    if (valid) return checkWith === 'bob' && demoAmount(text)
      ? t('Bob signed this text. Naming Alice in it does not mean she authorized a payment.')
      : t('{name} signed this exact text. The signature matches the public key you chose.', { name: checked });
    const name = NAMES[last.signer];
    if (keyOnly) return t('You are checking with {checked}’s key. {name} signed the text. Select {name} to check it.', { checked, name });
    if (textOnly) {
      const before = demoAmount(last.text);
      const after = demoAmount(text);
      return before && after && before !== after
        ? t('{name} signed the sentence with {before}. The signature does not fit the new sentence with {after}.', { name, before, after })
        : t('{name} signed the original text. The signature no longer fits the edited text.', { name });
    }
    return <>{t('Signature does not fit this key and text.')}{causes.length > 0 && <> {t('Why:')} {listOf(causes)}.</>}</>;
  }

  return <section className="signature-lab stage-view" aria-labelledby={`${id}-title`}>
    <div className="stage">
      <StageHead id={`${id}-title`} title={t('Who signed this payment?')} link={link}
        lead={t('A private key signs. The matching public key checks the signature, which fits only this exact text.')}
        pill={<StagePill tone={valid === null ? 'quiet' : valid ? 'ok' : 'bad'}>{verdict}</StagePill>} />
      {!last && !coach && <StageJump target={signRef}>{t('Go to signing')}</StageJump>}
      <div className="stage-body">
        <CoachMark target="chain-lab.keys-check" coach={coach}>
          <div className="signature-lab-payment">
            <div className="stage-field">
              <label htmlFor={`${id}-text`}>{t('Demo payment text')}</label>
              <textarea id={`${id}-text`} className="stage-input" rows={2} maxLength={300} value={text} {...hint('payment', !!last)}
                onChange={event => editText(event.target.value)} />
              <label htmlFor={`${id}-signature`}>{t('Signature')}</label>
              <textarea id={`${id}-signature`} className="signature-lab-hex" rows={3} spellCheck={false} value={checkSignature} readOnly={!last}
                placeholder={t('No signature yet.')} {...hint('signature')} onChange={event => editSignature(event.target.value)} />
            </div>
            <div className="signature-lab-seal" data-lifted={valid === false}>
              <span className="signature-lab-disc" aria-hidden="true">{last && <SealDisc hash={textHash(checkSignature)} />}</span>
              <fieldset className="stage-field">
                <legend>{t('Check with the public key of')}</legend>
                <div className="stage-seg">
                  {PEOPLE.map(([person, name]) => <button key={person} type="button" aria-pressed={checkWith === person}
                    {...hint('check-with', name)} aria-label={t('{name}’s public key', { name })} onClick={() => chooseCheckWith(person)}>{name}</button>)}
                </div>
              </fieldset>
            </div>
          </div>
        </CoachMark>
      </div>
      <p className={`stage-say${valid === false ? ' is-error' : ''}`} role="status">
        {feedback()}
      </p>
    </div>

    <div className="stage-cards">
      <section className="stage-card" ref={signRef} aria-labelledby={`${id}-sign`}>
        <h3 id={`${id}-sign`}>{t('Sign')}</h3>
        <fieldset className="stage-field">
          <legend>{t('Signer')}</legend>
          <div className="stage-seg">
            {PEOPLE.map(([person, name]) => <button key={person} type="button" aria-pressed={signer === person}
              {...hint('signer', name)} onClick={() => setSigner(person)}>{name}</button>)}
          </div>
        </fieldset>
        {last && <p>{t('Signed by {name}: “{text}”', { name: NAMES[last.signer], text: last.text })}</p>}
        <div className="stage-actions">
          <CoachMark target="chain-lab.keys-sign" coach={coach}>
            <button type="button" className="btn btn-emphasized" {...hint('sign', NAMES[signer])} onClick={sign}>{t('Sign as {name}', { name: NAMES[signer] })}</button>
          </CoachMark>
        </div>
      </section>
      {PEOPLE.map(([person, name]) => <article key={person} className="stage-card" aria-labelledby={`${id}-${person}`}>
        <h3 id={`${id}-${person}`}>{t('{name}’s keys', { name })}</h3>
        <dl className="signature-lab-key">
          <dt {...term('public-key', name)}>{t('Public key')}</dt>
          <dd><code>{pairs[person].publicKey}</code></dd>
        </dl>
        <details>
          <summary {...hint('private-key', name)}>{t('Show {name}’s private key (secret)', { name })}</summary>
          <code>{pairs[person].privateKey}</code>
        </details>
      </article>)}
    </div>

    <details className="stage-notes"><summary>{t('How this model works')}</summary>
      <p>{t('The keys are created in this browser for this experiment and never leave it. The payment is virtual text, not a Bitcoin transaction: nothing here changes your simulator or wallets.')}</p>
      <p>{t('Bitcoin nodes run this kind of check on every payment and reject it if the signature does not fit. There, the signature covers the transaction data instead of a text.')}</p>
      <p>{t('The seal is drawn from the signature, so every edit to the signature changes it.')}</p>
    </details>
  </section>;
}
