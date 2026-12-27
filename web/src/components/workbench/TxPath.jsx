import { t } from '../../i18n.js';
import { colorFor } from './minerDetailsModel';

// describeTransaction reports a lost sender or receiver as the English word.
const named = name => (name === 'Unknown' ? t('Unknown') : name);

// Use the same participant key as WalletsCard, including after a rename.
export function TxPath({ tx = undefined, people = [], future = false }) {
  const reward = future || tx.coinbase;
  function person(name, role) {
    const who = people.find((p) => p.name === name);
    return (
      <span className={'tx-person tx-' + role}>
        {who && (
          <span
            aria-hidden="true"
            className="card-kit-av is-xs"
            data-initial={name.charAt(0).toUpperCase()}
            style={{ '--av-color': colorFor(who) }}
          />
        )}
        <span className="tx-name">{named(name)}</span>
      </span>
    );
  }
  return (
    <span
      className="tx-path"
      role="img"
      aria-label={`${reward ? 'Coinbase' : named(tx.from)} → ${future ? t('winner') : named(tx.to)}`}
    >
      {reward ? (
        <span className="tx-person tx-from tx-reward">
          <svg className="tx-cube" aria-hidden="true" viewBox="0 0 20 20" fill="none">
            <path fill="var(--nova-gold)" d="M10 1 19 5.7 10 10.3 1 5.7Z" />
            <path fill="var(--bitcoin)" d="M1 7 9.35 11.35V20L1 15.4Z" />
            <path fill="var(--nova-deep)" d="M19 7 10.65 11.35V20L19 15.4Z" />
          </svg>
          <span className="tx-name">Coinbase</span>
        </span>
      ) : (
        person(tx.from, 'from')
      )}
      <span className="tx-direction"> → </span>
      {future ? <span className="tx-person tx-to">{t('winner')}</span> : person(tx.to, 'to')}
    </span>
  );
}
