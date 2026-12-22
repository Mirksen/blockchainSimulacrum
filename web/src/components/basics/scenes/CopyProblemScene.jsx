import { useId, useState } from 'react';
import { t } from '../../../i18n.js';
import { CoachMark } from '../../workbench/CoachMark';
import { StagePill } from '../../Stage';
import { pointAt } from '../pointAt';
import { hint } from '../../../lib/hints/basics';

// Scene 1, mission "copy-problem": sending copies data. Photo, double spend, shared list.
// Events: copy_tried { kind: 'photo' | 'double-spend' | 'rejected' }.

const payment = () => t('Alice → Bob · 1 coin');
const itemName = item => item === 'Photo' ? t('Photo') : t('Coin');

const NOTES = {
  again: () => t('Bob got a copy. Alice kept hers. The coin example is ready again: try paying both people without the list.'),
  start: () => t('Start with the photo: send it to Bob.'),
  photo: () => t('Bob got a copy. Alice still has hers.'),
  paid: () => t('The shared list now says: {payment}. The coin is Bob’s.', { payment: payment() }),
  copied: () => t('Bob got the coin. Alice still has it, just like the photo.'),
  rejected: () => t('Rejected: the list says Alice already paid this coin to Bob.'),
  warning: () => t('Bob and Carol both got a copy, and Alice still has hers. The same coin was spent twice.'),
  listOn: () => t('The example has reset. Alice has one coin, and the shared list will track who spends it.'),
  listOff: () => t('The shared list is off. Coins are copied like photos again.')
};

// Small inline pictures of what a person holds.
const ICONS = {
  Photo: (
    <>
      <rect x="1.5" y="2.5" width="17" height="15" rx="2" className="basics-icon-frame" />
      <circle cx="13.5" cy="7" r="2" className="basics-icon-sun" />
      <path d="M3 15 8 8l3.5 4 2-2 3.5 5z" className="basics-icon-hill" />
    </>
  ),
  Coin: (
    <>
      <circle cx="10" cy="10" r="8.5" className="basics-icon-coin" />
      <circle cx="10" cy="10" r="6.4" className="basics-icon-coin-ring" />
      <path d="M8 8.5 10 7v6m-2 0h4" className="basics-icon-coin-value" />
    </>
  )
};

// Both branches start at Alice. A blocked payment ends at the shield, not at Carol.
function Transfer({ received, blocked }) {
  return (
    <span className="basics-transfer" aria-hidden="true" data-transfer={blocked ? 'blocked' : received ? 'received' : 'empty'}>
      <svg className="basics-transfer-line" viewBox="0 0 100 50" preserveAspectRatio="none" focusable="false">
        <path d="M0 50 C48 50 52 0 100 0" vectorEffect="non-scaling-stroke" />
      </svg>
      <svg className="basics-transfer-end" viewBox="0 0 20 20" focusable="false">
        {blocked ? <path d="M10 2 17 5v4q0 6-7 9-7-3-7-9V5z M7 10l2 2 4-4" /> : <path d="m7 5 5 5-5 5" />}
      </svg>
    </span>
  );
}

// What a person holds, as chips. A chip that was not there when the scene opened enters
// with a short motion (Basics.css; none with reduced motion), so the eye sees a copy
// appear. The chips are pictures; the hidden sentence says the same in words.
function Person({ name, color, items, recipient = false, blocked = false }) {
  const [opening] = useState(items);
  return (
    <li className="basics-person" style={{ '--person': `var(--${color})` }}>
      {recipient && <Transfer received={items.length > 0} blocked={blocked} />}
      <span className="basics-person-avatar" aria-hidden="true">{name[0]}</span>
      <span className="basics-person-name">{name}</span>
      {items.length ? <span className="basics-person-items">
        <span className="card-kit-sr">{t('Holds: {items}', { items: items.map(itemName).join(', ') })}</span>
        <span className="basics-chips" aria-hidden="true">
          {items.map(item => (
            <span key={item} className={`basics-chip is-${item.toLowerCase()}${opening.includes(item) ? '' : ' is-new'}`}>
              <svg viewBox="0 0 20 20" width="44" height="44" focusable="false">{ICONS[item]}</svg>
              {itemName(item)}
            </span>
          ))}
        </span>
      </span> : <span className="basics-person-items is-empty">{t('Holds nothing')}</span>}
    </li>
  );
}

export function CopyProblemScene({ head, coach, onEvent, done = false }) {
  const id = useId();
  const [photo, setPhoto] = useState(false);
  const [list, setList] = useState(false);
  const [copies, setCopies] = useState({ bob: false, carol: false });
  const [paid, setPaid] = useState(false);
  const [rejected, setRejected] = useState(false);
  const [note, setNote] = useState('start');
  const kind = note === 'rejected' ? 'positive' : note === 'warning' ? 'warning' : null;

  const bobHasCoin = list ? paid : copies.bob;
  const holdings = {
    alice: ['Photo', ...(list && paid ? [] : ['Coin'])],
    bob: [...(photo ? ['Photo'] : []), ...(bobHasCoin ? ['Coin'] : [])],
    carol: !list && copies.carol ? ['Coin'] : []
  };
  // The one next action the scene invites; it alone is filled.
  const next = done ? null : !photo ? 'photo'
    : !bobHasCoin ? 'bob'
    : list ? (rejected ? null : 'carol')
    : copies.carol ? null : 'carol';
  const look = action => `btn ${next === action ? 'btn-emphasized' : 'btn-default'}`;

  function sendPhoto() {
    setPhoto(true);
    // A learner can try coins before the photo. Re-open the comparison so
    // both branches can still be observed in order without resetting the scene.
    if (coach?.target === 'basics.copy-photo' && (list || copies.bob)) {
      toggleList(false);
      setNote('again');
    } else setNote('photo');
    onEvent?.({ type: 'copy_tried', kind: 'photo' });
  }
  function sendToBob() {
    if (list) {
      setPaid(true);
      setNote('paid');
    } else {
      setCopies(current => ({ ...current, bob: true }));
      setNote('copied');
    }
  }
  function sendToCarol() {
    if (list) {
      setRejected(true);
      setNote('rejected');
      onEvent?.({ type: 'copy_tried', kind: 'rejected' });
    } else {
      setCopies(current => ({ ...current, carol: true }));
      setNote('warning');
      onEvent?.({ type: 'copy_tried', kind: 'double-spend' });
    }
  }
  function toggleList(on) {
    setList(on);
    setCopies({ bob: false, carol: false });
    setPaid(false);
    setRejected(false);
    setNote(on ? 'listOn' : 'listOff');
  }

  const verdict = note === 'rejected' ? <StagePill tone="ok">{t('Spent once')}</StagePill>
    : !list && copies.bob && copies.carol ? <StagePill tone="bad">{t('Spent twice')}</StagePill> : null;

  return <>
    <div className="stage">
      {head(verdict)}
      <div className="stage-body basics-copy">
        <ul className="basics-people" aria-label={t('People')}>
          <Person name="Alice" color="alice" items={holdings.alice} />
          <Person name="Bob" color="bob" items={holdings.bob} recipient />
          <Person name="Carol" color="chris" items={holdings.carol} recipient blocked={rejected} />
        </ul>
      </div>
      <p className={`stage-say${kind === 'positive' ? ' is-positive' : kind ? ' is-dependent' : ''}`} role="status">
        {kind === 'positive' && <strong>{t('The list stopped a double spend.')} </strong>}
        <span>{NOTES[note]()}</span>
      </p>
    </div>
    <div className="stage-cards">
      <section className="stage-card" aria-labelledby={`${id}-photo`}>
        <h3 id={`${id}-photo`}>{t('Send a photo')}</h3>
        <CoachMark target="basics.copy-photo" coach={coach} className="stage-last">
          <span className="hint-wrap" {...hint('basics.copy.photo')}>
            <button type="button" className={look('photo')} disabled={photo} onClick={sendPhoto}>{t('Send photo to Bob')}</button>
          </span>
        </CoachMark>
      </section>
      <section className="stage-card" aria-labelledby={`${id}-coin`}>
        <h3 id={`${id}-coin`}>{t('Pay with a coin')}</h3>
        <CoachMark target="basics.copy-coin" coach={coach} className="stage-last">
          <span className="stage-actions">
            <span className="hint-wrap" {...hint('basics.copy.coin-bob')}>
              <button type="button" className={look('bob')} disabled={bobHasCoin} onClick={sendToBob}>{t('Send coin to Bob')}</button>
            </span>
            <span className="hint-wrap" {...hint('basics.copy.coin-carol')}>
              <button type="button" className={look('carol')} disabled={!bobHasCoin || (list ? rejected : copies.carol)}
                onClick={sendToCarol}>{t('Send same coin to Carol')}</button>
            </span>
          </span>
        </CoachMark>
      </section>
      <section className="stage-card" aria-labelledby={list ? `${id}-list` : undefined}>
        <CoachMark target="basics.copy-list" coach={coach ?? pointAt('basics.copy-list', !done && !list && copies.carol)}>
          <label className="basics-switch" {...hint('basics.copy.list')}>
            <input type="checkbox" role="switch" checked={list} onChange={event => toggleList(event.target.checked)} />
            <span>{t('Shared list')}</span>
          </label>
        </CoachMark>
        {list && <div className="basics-ledger">
          <h4 id={`${id}-list`}>{t('Shared list: who paid whom')}</h4>
          {paid ? <ol><li>{payment()}</li></ol> : <p>{t('No payments yet.')}</p>}
        </div>}
        <p>{list && coach?.target === 'basics.copy-coin' ? t('Switch the list off first. Compare what happens without a record of the payment.') : t('The list is a shared record, called a ledger. Here everyone sees it instantly.')}</p>
      </section>
    </div>
  </>;
}
