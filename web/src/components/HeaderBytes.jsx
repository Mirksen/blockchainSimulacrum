import { headerFields } from '../../../shared/bitcoin-block.mjs';
import { CopyButton } from './workbench/blockParts';
import { t } from '../i18n.js';
import './HeaderBytes.css';

function valueOf({ name, value }) {
  if (name === 'time') return `${value} (${new Date(value * 1000).toISOString().slice(0, 19).replace('T', ' ')} UTC)`;
  if (name === 'bits') return `0x${value.toString(16).padStart(8, '0')}`;
  return String(value);
}

// eslint-disable-next-line pow/plural-by-count -- no field of a header is shorter than 4 bytes
const bytesText = n => t('{n} bytes', { n });

// The 80 bytes of a block header as stored and what each field means. Multi-byte values
// are little-endian and hashes are reversed against their usual spelling, so anyone can
// paste the bytes into a Bitcoin tool and get `hash`.
export function HeaderBytes({ header, hash, fieldTerm = undefined, headingTerm = undefined }) {
  const fields = headerFields(header);
  const sizes = fields.map(field => field.bytes.length / 2);
  const labels = {
    version: t('Version'), previousHash: t('Previous hash'),
    merkleRoot: t('Merkle root'), time: t('Time'),
    bits: t('Bits'), nonce: t('Nonce')
  };
  return (
    <div className="header-bytes">
      {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- like every term, the heading shows its explanation on focus */}
      {headingTerm && <h3 className="header-bytes-heading" tabIndex={0} {...headingTerm}>
        <span>{t('80-byte header')}</span>
        <span className="header-bytes-sum">{sizes.join(' + ')} = {bytesText(header.length / 2)}</span>
      </h3>}
      <dl className="header-bytes-fields">
        {fields.map((field, index) => (
          <div key={field.name} className="header-bytes-field" {...fieldTerm?.(field.name)}>
            <dt>{labels[field.name]} <span>{bytesText(sizes[index])}</span></dt>
            <dd>
              <code className="header-bytes-raw">{field.bytes}</code>
              <span className="header-bytes-value">{valueOf(field)}</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="header-bytes-note">
        {t('Hash these 80 bytes twice with SHA-256, then reverse the result’s bytes to get the displayed block hash')}{hash ? <>: <code>{hash}</code></> : '.'}
      </p>
      <CopyButton text={header} label={t('Copy 80 bytes')} copiedLabel={t('Copied')} />
    </div>
  );
}
