import { t } from '../../i18n.js';
import { term } from '../../lib/hints/basics';

// All 64 characters of a hash, 32 or 16 to a row (Basics.css). `marked[i]` underlines and
// tints the character at position i (e.g. a character that differs from another hash); the
// scene states the count in text, so the marks never carry meaning alone. `lead` sets off
// the first character. Without a hash the 64 places stay visible.
export function HashGrid({ hash, label = t('Fingerprint (SHA-256 hash)'), marked = null, lead = false }) {
  return (
    <figure className="basics-hash">
      <figcaption><span {...term('basics.hash')}>{label}</span></figcaption>
      <div className="basics-hash-grid" role="img" aria-label={hash ? `${label}: ${hash}` : t('Type something to see its fingerprint.')}>
        {[...(hash ?? '·'.repeat(64))].map((character, index) => (
          <span key={index} aria-hidden="true" className={marked?.[index] ? 'is-changed'
            : lead && hash && index === 0 ? (character === '0' ? 'is-lead is-zero' : 'is-lead') : undefined}>{character}</span>
        ))}
      </div>
    </figure>
  );
}
