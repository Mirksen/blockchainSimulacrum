import { headerHex } from '../../../../shared/bitcoin-block.mjs';
import { t } from '../../i18n.js';
import { transactionRoot } from '../../lib/blockchain';
import { term } from '../../lib/hints/details';
import { HeaderBytes } from '../HeaderBytes';

const fields = {
  version: 'details.version', previousHash: 'details.previous-hash', merkleRoot: 'details.merkle-root',
  time: 'details.time', bits: 'details.bits', nonce: 'details.nonce'
};

export default function BlockHeader({ block, isGenesis, headingRef }) {
  // The bytes describe the stored proof, even when an edit changes the current root.
  const header = headerHex({ ...block, merkleRoot: block.txRoot });
  const currentRoot = block.hash === block.computedHash ? block.txRoot : transactionRoot(block.transactions);
  return <section className="selected-block-header">
    {currentRoot !== block.txRoot && <p className="selected-block-root">
      <strong>{t('Changed after mining:')}</strong> {t('recomputed root')} <code>{currentRoot}</code>
    </p>}
    <HeaderBytes header={header} hash={block.hash}
      headingTerm={{ ...term('details.header'), ref: headingRef }}
      fieldTerm={name => ({ ...term(fields[name], isGenesis), tabIndex: 0 })} />
  </section>;
}
