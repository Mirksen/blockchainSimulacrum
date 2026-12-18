import { Modal } from './Modal';
import { useState } from 'react';
import { TransactionDetailsModal } from './TransactionDetailsModal';
import { Participant } from '../lib/blockchain';
import { WALLET_DERIVATION_PATH } from '../lib/wallet';
import { Avatar, CopyButton } from './workbench/blockParts';
import { hint, term } from '../lib/hints';

// Wallet and miner colors that have a token in styles/tokens.css.

const CloseIcon = () => (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 3.5l7 7M10.5 3.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
);
// Mined block: a small cube.
const RewardIcon = () => (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1.8l4.8 2.6v5.2L7 12.2 2.2 9.6V4.4z M2.2 4.4L7 7l4.8-2.6M7 7v5.2" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" /></svg>
);
const IncomingIcon = () => (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M10 4L4 10M4 5.5V10h4.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
const OutgoingIcon = () => (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M4 10l6-6M5.5 4H10v4.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
const ChevronIcon = () => (
    <svg className="details-modal-row-chevron" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5L8 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

const shortTxid = txid => `${txid.slice(0, 8)}…${txid.slice(-4)}`;

export function ParticipantDetailsModal({
    participant,
    balance,
    blocks,
    describeTx,
    onClose,
    toggleMiner,
    share = null,
    onOpenMiner,
    isMining,
    coinName = 'powfyicoin'
}) {
    const [selectedTransaction, setSelectedTransaction] = useState(null);
    const [recoveryResult, setRecoveryResult] = useState(null);
    if (!participant) return null;

    const verifyRecovery = () => {
        let verified = false;
        try {
            const recovered = Participant.fromSeedPhrase(participant.name, participant.seedPhrase);
            verified = recovered.publicKey === participant.publicKey;
        } catch {
            // Keep failure details and key material local; show only a fixed message.
        }
        setRecoveryResult({ publicKey: participant.publicKey, verified });
    };

    // Get all transactions involving this participant
    const getTransactionHistory = () => {
        const history = [];
        blocks.forEach((block, blockIndex) => {
            block.transactions?.forEach((tx, txIndex) => {
                const view = describeTx(tx);
                const isSender = view.inputs.some(input => input.owner === participant.name);
                const received = view.outputs.filter(output => output.owner === participant.name && output.kind !== 'change');
                if (!isSender && received.length === 0) return;
                const isIncoming = !isSender;
                history.push({
                    blockIndex,
                    txIndex,
                    view,
                    isIncoming,
                    isMiningReward: view.coinbase,
                    amount: isIncoming ? received.reduce((sum, output) => sum + output.value, 0) : view.amount,
                    timestamp: block.time * 1000
                });
            });
        });
        return history.reverse(); // Most recent first
    };

    const txHistory = getTransactionHistory();
    const coins = balance?.coins ?? [];

    // Calculate stats
    const totalReceived = txHistory.filter(t => t.isIncoming).reduce((sum, t) => sum + t.amount, 0);
    const totalSent = txHistory.filter(t => !t.isIncoming).reduce((sum, t) => sum + t.amount, 0);
    const miningRewards = txHistory.filter(t => t.isMiningReward).reduce((sum, t) => sum + t.amount, 0);

    return (
        <Modal onClose={onClose} label="Participant details">
            <div className="details-modal participant-details-modal" onClick={e => e.stopPropagation()}>
                <div className="details-modal-head">
                    <h2 className="details-modal-title">
                        <Avatar name={participant.name} colorKey={participant.colorKey} className="details-modal-av" />
                        <span>{participant.name}</span>
                        {participant.isMiner && (
                            <span className="details-modal-pill">
                                Miner · {participant.blocksWon || 0} blocks won
                            </span>
                        )}
                    </h2>
                    <button type="button" className="details-modal-close" aria-label="Close details" {...hint('details.close')} onClick={onClose}>
                        <CloseIcon />
                    </button>
                </div>

                <div className="details-modal-body">
                    <div className="details-modal-balance">
                        <div className="balance-amount">
                            {balance?.balance?.toFixed(8) || '0.00000000'}
                        </div>
                        <div className="details-modal-balance-label" {...term('details.balance')}>{coinName}</div>
                    </div>

                    <div className="details-modal-section">
                        <div className="details-modal-label" {...term('details.address')}>Wallet address <CopyButton look="card" text={participant.address} label="Copy address" /></div>
                        <div className="details-modal-hash">{participant.address}</div>
                    </div>

                    <div className="details-modal-section">
                        <div className="details-modal-label" {...term('details.public-key')}>Demo public key <CopyButton look="card" text={participant.publicKey} label="Copy public key" /></div>
                        <div className="details-modal-hash">
                            {participant.publicKey}
                        </div>
                    </div>

                    <div className="details-modal-stats">
                        <div className="details-modal-stat">
                            <div className="details-modal-stat-value">
                                +{totalReceived.toFixed(4)}
                            </div>
                            <div className="details-modal-stat-label" {...term('details.received')}>Total received</div>
                        </div>
                        <div className="details-modal-stat">
                            <div className="details-modal-stat-value">
                                -{totalSent.toFixed(4)}
                            </div>
                            <div className="details-modal-stat-label" {...term('details.sent')}>Total sent</div>
                        </div>
                        {participant.isMiner && (
                            <div className="details-modal-stat">
                                <div className="details-modal-stat-value">
                                    {miningRewards.toFixed(4)}
                                </div>
                                <div className="details-modal-stat-label" {...term('details.rewards')}>Mining rewards</div>
                            </div>
                        )}
                        <div className="details-modal-stat">
                            <div className="details-modal-stat-value">{txHistory.length}</div>
                            <div className="details-modal-stat-label" {...term('details.tx-total')}>Transactions</div>
                        </div>
                    </div>

                    {participant.isMiner && (
                        <div className="details-modal-miner">
                            <div className="details-modal-miner-head">
                                <span className="details-modal-miner-title">Miner settings</span>
                                <span className="hint-wrap" {...hint('details.miner-enabled', participant.minerEnabled)}>
                                    <button
                                        type="button"
                                        className={`details-modal-btn${participant.minerEnabled ? ' is-on' : ''}`}
                                        onClick={() => toggleMiner?.(participant.name)}
                                        disabled={isMining}
                                    >
                                        {participant.minerEnabled ? 'Enabled' : 'Disabled'}
                                    </button>
                                </span>
                            </div>
                            <div className="details-modal-hashpower" {...hint('details.hashpower')}>
                                <span className="details-modal-hashpower-label">Hashpower</span>
                                <span className="details-modal-hashpower-value">{share === null ? 'not racing' : `${share} %`}</span>
                                {onOpenMiner && (
                                    <button type="button" className="details-modal-btn" onClick={() => onOpenMiner(participant.name)}>
                                        Miner details
                                    </button>
                                )}
                            </div>
                            <p className="details-modal-note">
                                This miner’s share of active hash power sets its chance of finding the next block. Open Miner details to adjust it and watch its attempts.
                            </p>
                        </div>
                    )}

                    <div className="details-modal-section">
                        <div className="details-modal-label" {...term('details.coins')}>Coins ({coins.length} unspent {coins.length === 1 ? 'output' : 'outputs'})</div>
                        <p className="details-modal-note">The balance is calculated by adding these unspent outputs.</p>
                        {coins.length > 0 ? (
                            <>
                            <div className="wallet-parts" aria-hidden="true">
                                {coins.map(coin => <i key={`${coin.txid}:${coin.vout}`} style={{ flexGrow: coin.value }}
                                    title={`Block #${coin.blockIndex} · ${(coin.value / 1e8).toFixed(8)}`} />)}
                            </div>
                            <ul className="details-modal-coins" aria-label="Unspent outputs">
                                {coins.map(coin => (
                                    <li key={`${coin.txid}:${coin.vout}`} className="details-modal-coin">
                                        <span className="details-modal-coin-ref" title={`${coin.txid}:${coin.vout}`}>{shortTxid(coin.txid)}:{coin.vout}</span>
                                        <span className="details-modal-coin-block">block #{coin.blockIndex}</span>
                                        <span className="details-modal-row-amount">{(coin.value / 1e8).toFixed(8)}</span>
                                    </li>
                                ))}
                            </ul>
                            </>
                        ) : <div className="details-modal-empty">No unspent outputs</div>}
                    </div>

                    <div className="details-modal-section">
                        <div className="details-modal-label" {...term('details.recovery-phrase')}>Demo recovery phrase (BIP39)</div>
                        <p className="details-modal-note">These words recover this demo key. Resetting still clears the simulated ledger. Never use this simulation for real funds.</p>
                        <div className="details-modal-seed">
                            {participant.seedPhrase?.split(' ').map((word, idx) => (
                                <div key={idx} className="details-modal-seed-word">
                                    <span className="details-modal-seed-number">{idx + 1}</span>
                                    <span className="details-modal-seed-text">{word}</span>
                                </div>
                            )) || <span>No seed phrase available</span>}
                        </div>
                        <p className="details-modal-note">Derivation: <code>{WALLET_DERIVATION_PATH}</code>, empty passphrase.</p>
                        <span className="hint-wrap" {...hint('details.verify-recovery')}>
                            <button type="button" className="details-modal-btn" onClick={verifyRecovery} disabled={isMining}>
                                Verify recovery
                            </button>
                        </span>
                        {recoveryResult?.publicKey === participant.publicKey && (
                            <p role="status" className={`details-modal-result${recoveryResult.verified ? ' is-ok' : ''}`}>
                                {recoveryResult.verified
                                    ? 'Verified: this phrase recovers the same demo public key.'
                                    : 'Recovery could not be verified.'}
                            </p>
                        )}
                    </div>

                    <div className="details-modal-section">
                        <div className="details-modal-label" {...term('details.history')}>
                            Transaction history ({txHistory.length})
                        </div>
                        <div className="details-modal-list">
                            {txHistory.length === 0 ? (
                                <div className="details-modal-empty">
                                    No transactions yet
                                </div>
                            ) : (
                                txHistory.map((item, idx) => (
                                    <div
                                        key={idx}
                                        className="details-modal-row"
                                        onClick={() => setSelectedTransaction(item)} role="button" tabIndex={0} aria-label={`Transaction in block ${item.blockIndex}: ${item.amount}`} onKeyDown={event => { if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); event.currentTarget.click(); } }}
                                        {...hint('details.history-row', item.isMiningReward ? 'reward' : item.isIncoming ? 'incoming' : 'outgoing')}
                                    >
                                        <div className="details-modal-row-icon">
                                            {item.isMiningReward ? <RewardIcon /> : item.isIncoming ? <IncomingIcon /> : <OutgoingIcon />}
                                        </div>
                                        <div className="details-modal-row-main">
                                            <div className="details-modal-row-title">
                                                {item.isMiningReward ? (
                                                    <span>Mining reward (block #{item.blockIndex})</span>
                                                ) : item.isIncoming ? (
                                                    <span>From: {item.view.from}</span>
                                                ) : (
                                                    <span>To: {item.view.to}</span>
                                                )}
                                            </div>
                                            {item.view.memo && !item.isMiningReward && (
                                                <div className="details-modal-row-meta">Ref: {item.view.memo}</div>
                                            )}
                                        </div>
                                        <div className="details-modal-row-amount">
                                            {item.isIncoming ? '+' : '-'}{item.amount.toFixed(4)}
                                        </div>
                                        <ChevronIcon />
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            </div>
            {selectedTransaction && (
                <TransactionDetailsModal height={blocks.length - 1} expanded
                    transaction={selectedTransaction.view}
                    blockIndex={selectedTransaction.blockIndex}
                    onClose={() => setSelectedTransaction(null)}
                    coinName={coinName}
                />
            )}
        </Modal>
    );
}
