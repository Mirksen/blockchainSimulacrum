import { headerHex } from '../../../../shared/bitcoin-block.mjs';
import { locale, t } from '../../i18n.js';
import { transactionRoot } from '../../lib/blockchain';
import { term } from '../../lib/hints/details';
import { HeaderBytes } from '../HeaderBytes';
import { formatAmount } from './blockView';

const fields = {
  version: 'details.version', previousHash: 'details.previous-hash', merkleRoot: 'details.merkle-root',
  time: 'details.time', bits: 'details.bits', nonce: 'details.nonce'
};

export default function BlockHeader({ block, transactions, isGenesis }) {
  // The bytes describe the stored proof, even when an edit changes the current root.
  const header = headerHex({ ...block, merkleRoot: block.txRoot });
  const currentRoot = block.hash === block.computedHash ? block.txRoot : transactionRoot(block.transactions);
  const volume = transactions.reduce((sum, tx) => sum + tx.amount, 0);
  return <section className="selected-block-header">
    <div className="selected-block-facts">
      <h3 tabIndex={0} {...term('details.header')}>{t('80-byte header')}</h3>
      <span tabIndex={0} {...term('details.volume')}>{t('Volume')} <b>{formatAmount(volume)}</b></span>
      <span tabIndex={0} {...term('details.mined-at')}>{t('Mined at')} <b>{new Date(block.time * 1000).toLocaleTimeString(locale())}</b></span>
    </div>
    {currentRoot !== block.txRoot && <p className="selected-block-root">
      <strong>{t('Changed after mining:')}</strong> {t('recomputed root')} <code>{currentRoot}</code>
    </p>}
    <HeaderBytes header={header} hash={block.hash}
      fieldTerm={name => ({ ...term(fields[name], isGenesis), tabIndex: 0 })} />
  </section>;
}
