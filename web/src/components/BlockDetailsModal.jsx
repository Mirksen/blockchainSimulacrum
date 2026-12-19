import { Modal } from './Modal';
import { useState } from 'react';
import { TransactionDetailsModal } from './TransactionDetailsModal';
import { HeaderBytes } from './HeaderBytes';
import SealDisc from './SealDisc';
import { transactionRoot } from '../lib/blockchain';
import { headerHex } from '../../../shared/bitcoin-block.mjs';
import { colorOf } from './workbench/minerColors';
import { hint, term } from '../lib/hints/details';
import { t, locale } from '../i18n.js';

const amountText = value => locale() === 'de' ? String(value).replace('.', ',') : String(value);

const CloseIcon = () => (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 3.5l7 7M10.5 3.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
);
const WarningIcon = () => (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1.8l5.6 9.9H1.4z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" /><path d="M7 5.6v2.8M7 10.1v.1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
);
const ArrowIcon = () => (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h8M7 3l3 3-3 3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
const ChevronIcon = () => (
    <svg className="details-modal-row-chevron" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5L8 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

// `block` is a block view of the workbench session (plain data): its header fields, its
// transactions and `computedHash`, the hash its content gives now.
export function BlockDetailsModal({
    block,
    blockIndex,
    blocks,
    onClose,
    participants,
    describeTx,
    coinName = 'powfyicoin'
}) {
    const [selectedTx, setSelectedTx] = useState(null);

    if (!block) return null;

    const views = (block.transactions ?? []).map(describeTx);
    const minerName = views.find(view => view.coinbase)?.to;
    const miner = participants.find(p => p.name === minerName);
    const minerColor = miner ? colorOf(miner.colorKey ?? miner.name) : null;

    const recomputedRoot = transactionRoot(block.transactions || []);
    const rootChanged = block.txRoot !== undefined && block.txRoot !== recomputedRoot;

    const contentChanged = block.hash !== block.computedHash;
    const isInvalid = contentChanged ||
        (blockIndex > 0 && block.previousHash !== blocks[blockIndex - 1]?.hash);

    // Handle transaction click
    const handleTxClick = (view) => {
        setSelectedTx(view);
    };

    return (
        <Modal onClose={onClose} label={t('Block details')}>
            <div className="details-modal block-details-modal" onClick={e => e.stopPropagation()}>
                <div className="details-modal-head">
                    <h2 className="details-modal-title">
                        <span>{blockIndex === 0 ? t('Genesis block') : t('Block #{n}', { n: blockIndex })}</span>
                        {miner && minerColor && (
                            <span className="details-modal-pill" style={{ '--dot': minerColor }}>
                                <i aria-hidden="true" />{t('Mined by {name}', { name: miner.name })}
                            </span>
                        )}
                    </h2>
                    <button type="button" className="details-modal-close" aria-label={t('Close details')} {...hint('details.close')} onClick={onClose}>
                        <CloseIcon />
                    </button>
                </div>

                <div className="details-modal-body">
                    <div className="details-modal-proof">
                        <SealDisc hash={block.hash} />
                        <div className="details-modal-status">
                            <strong {...term('details.block-hash')}>{t('Block hash')}</strong>
                            {isInvalid ? (
                                <span className="details-modal-pill is-err" {...term('details.validity', true)}><i aria-hidden="true" />{t('Hash or link mismatch')}</span>
                            ) : (
                                <span className="details-modal-pill is-ok" {...term('details.validity', false)}><i aria-hidden="true" />{t('Hash and link match')}</span>
                            )}
                        </div>
                        <div className="details-modal-hash">
                            <span className="details-modal-zeros">{block.hash.match(/^0*/)[0]}</span>{block.hash.replace(/^0*/, '')}
                        </div>
                    </div>

                    <div className="details-modal-section">
                        <div className="details-modal-label" {...term('details.previous-hash', blockIndex === 0)}>{t('Previous hash')}</div>
                        <div className="details-modal-hash is-small">
                            {block.previousHash}
                        </div>
                    </div>

                    <div className="details-modal-section">
                        <div className="details-modal-label" {...term('details.merkle-root')}>{t('Merkle root')}</div>
                        <div className="details-modal-hash is-small">
                            {block.txRoot}
                        </div>
                        {rootChanged && (
                            <>
                                <div className="details-modal-note">
                                    <strong>{t('Changed after mining:')}</strong> {t('recomputed root')}
                                </div>
                                <div className="details-modal-hash is-small">
                                    {recomputedRoot}
                                </div>
                            </>
                        )}
                    </div>

                    <div className="details-modal-stats">
                        <div className="details-modal-stat">
                            <div className="details-modal-stat-value">{block.nonce?.toLocaleString(locale())}</div>
                            <div className="details-modal-stat-label" {...term('details.nonce')}>{t('Nonce')}</div>
                        </div>
                        <div className="details-modal-stat">
                            <div className="details-modal-stat-value">{block.transactions?.length || 0}</div>
                            <div className="details-modal-stat-label" {...term('details.tx-count')}>{t('Transactions')}</div>
                        </div>
                        <div className="details-modal-stat">
                            <div className="details-modal-stat-value">
                                {amountText(views.reduce((sum, view) => sum + view.amount, 0).toFixed(2))}
                            </div>
                            <div className="details-modal-stat-label" {...term('details.volume')}>{t('Volume')}</div>
                        </div>
                        <div className="details-modal-stat">
                            <div className="details-modal-stat-value">
                                {blockIndex === 0 ? '-' : new Date(block.time * 1000).toLocaleTimeString(locale())}
                            </div>
                            <div className="details-modal-stat-label" {...term('details.mined-at')}>{t('Mined at')}</div>
                        </div>
                    </div>

                    <div className="details-modal-section">
                        <div className="details-modal-label" {...term('details.header')}>{t('80-byte header')}</div>
                        <HeaderBytes header={headerHex({ version: block.version, previousHash: block.previousHash, merkleRoot: block.txRoot, time: block.time, bits: block.bits, nonce: block.nonce })} hash={block.hash} />
                    </div>

                    {isInvalid && (
                        <div className="details-modal-tamper">
                            <div className="details-modal-tamper-title" {...term('details.tamper')}><WarningIcon />{t('Tamper analysis')}</div>

                            {contentChanged && (
                                <div className="details-modal-tamper-item">
                                    <strong>{t('Content modified')}</strong> {t('(hash mismatch)')}
                                    <div className="details-modal-tamper-detail">
                                        {t('Stored: {hash}...', { hash: block.hash?.substring(0, 20) ?? '' })}
                                    </div>
                                    <div className="details-modal-tamper-detail">
                                        {t('Computed: {hash}...', { hash: block.computedHash?.substring(0, 20) ?? '' })}
                                    </div>
                                </div>
                            )}

                            {blockIndex > 0 && block.previousHash !== blocks[blockIndex - 1]?.hash && (
                                <div className="details-modal-tamper-item">
                                    <strong>{t('Broken link')}</strong> {t('(previous hash mismatch)')}
                                    <div className="details-modal-tamper-detail">
                                        {t('Stored link: {hash}...', { hash: block.previousHash?.substring(0, 20) ?? '' })}
                                    </div>
                                    <div className="details-modal-tamper-detail">
                                        {t('Previous block: {hash}...', { hash: blocks[blockIndex - 1]?.hash?.substring(0, 20) ?? '' })}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {block.transactions?.length > 0 && (
                        <div className="details-modal-section">
                            <div className="details-modal-label" {...term('details.transactions')}>
                                {t('Transactions ({n}) · select one for details', { n: block.transactions.length })}
                            </div>
                            <div className="details-modal-list">
                                {views.map((view, txIndex) => {
                                    const to = view.to === 'Unknown' && !view.outputs?.[0]?.owner ? t('Unknown') : view.to;
                                    const from = view.from === 'Unknown' && !view.inputs?.[0]?.owner ? t('Unknown') : view.from;
                                    return <div
                                        key={txIndex}
                                        className="details-modal-row"
                                        onClick={() => handleTxClick(view)} role="button" tabIndex={0} aria-label={t('Transfer to {to}: {amount}', { to, amount: amountText(view.amount) })} {...hint('details.tx-row', view.coinbase)} onKeyDown={event => { if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); event.currentTarget.click(); } }}
                                    >
                                        <div className="details-modal-row-main">
                                            <div className="details-modal-row-title">
                                                <span className={view.coinbase ? 'details-modal-quiet' : undefined}>
                                                    {view.coinbase ? t('Mining reward') : from}
                                                </span>
                                                <ArrowIcon />
                                                <span>{to}</span>
                                            </div>
                                            {view.memo && (
                                                <div className="details-modal-row-meta">
                                                    {t('Ref: {memo}', { memo: view.memo })}
                                                </div>
                                            )}
                                        </div>
                                        <div className="details-modal-row-amount">
                                            {amountText(view.amount.toFixed(8))} {coinName}
                                        </div>
                                        <ChevronIcon />
                                    </div>;
                                })}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Transaction Details Modal (nested) */}
            {selectedTx && (
                <TransactionDetailsModal
                    height={blocks.length - 1}
                    transaction={selectedTx}
                    blockIndex={blockIndex}
                    coinName={coinName}
                    onClose={() => setSelectedTx(null)}
                />
            )}
        </Modal>
    );
}
