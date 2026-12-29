import { Modal } from './Modal';
import { useLayoutEffect, useRef, useState } from 'react';
import { canMove, fromBox } from './workbench/motion';
import { TransactionDetailsModal } from './TransactionDetailsModal';
import { Participant } from '../lib/blockchain';
import { WALLET_DERIVATION_PATH } from '../lib/wallet';
import { Avatar, CopyButton } from './workbench/blockParts';
import { hint, term } from '../lib/hints/details';
import { t } from '../i18n.js';
import { CloseButton } from './CloseButton';
import { formatAmount, localDecimal, personName } from './workbench/blockView';
import { DEFAULT_COIN_NAME } from '../lib/coinName';
import { sumOf } from '../lib/money';
import { percentText } from '../lib/percentText';
import { shortHash } from '../lib/shortHash';
import './DetailsModal.css';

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

const amountText = value => localDecimal(String(value));
const signed = (sign, value) => `${Number(value) > 0 ? sign : ''}${formatAmount(value)}`;

// Only the wallet's initial travels. Links without a visible row use a short fade.
function enterWallet(panel, name) {
    if (!canMove(panel)) return;
    const source = document.querySelector(`.wallets-card-row[data-wallet="${CSS.escape(name)}"] .card-kit-av`);
    const avatar = panel.querySelector('.details-modal-av');
    const start = fromBox(source, avatar);
    const fade = (node, duration, delay = 0) => node.animate([{ opacity: 0 }, { opacity: 1 }],
        { duration, delay, easing: 'ease-out', fill: 'backwards' });
    fade(panel.closest('dialog'), start ? 138 : 155);
    if (!start) return;
    const duration = 340;
    // The title normally clips at the panel's rounded corners.
    panel.animate([{ overflow: 'visible' }, { overflow: 'visible' }], duration);
    panel.animate([{ transform: 'translateY(9px)' }, { transform: 'none' }], { duration: 202, easing: 'ease-out' });
    avatar.animate([{ transform: `translateY(-9px) ${start}`, zIndex: 1 }, { transform: 'none', zIndex: 1 }],
        { duration, easing: 'cubic-bezier(.32,.08,.19,1)' });
    fade(avatar.nextElementSibling, 145, 98);
    fade(panel.querySelector('.details-modal-body'), 151, 106);
    fade(panel.querySelector('.details-modal-stats'), 114, 183);
    fade(panel.querySelector('.details-modal-balance'), 115, 206);
    const hide = source.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 100, delay: 164, fill: 'backwards' });
    return () => hide.cancel();
}

/**
 * @import { Coins } from '../lib/money'
 * @import { ChainView } from '../lib/workbenchSession'
 * @param {{ participant: ChainView['participants'][number], balance: ChainView['balances'][number] | undefined,
 *   blocks: ChainView['blocks'], validHeight: number, onExplain: (() => void) | null, describeTx: ChainView['describeTx'],
 *   onClose: () => void, toggleMiner: (name: string) => unknown, share: number | null, onOpenMiner: (name: string) => void,
 *   isMining: boolean, coinName: string }} props
 */
export function ParticipantDetailsModal({
    participant,
    balance,
    blocks,
    validHeight = blocks.length - 1,
    onExplain,
    describeTx,
    onClose,
    toggleMiner,
    share = null,
    onOpenMiner,
    isMining,
    coinName = DEFAULT_COIN_NAME
}) {
    const [selectedTransaction, setSelectedTransaction] = useState(null);
    const [recoveryResult, setRecoveryResult] = useState(null);
    const panel = useRef(null);
    const name = participant?.name;
    useLayoutEffect(() => enterWallet(panel.current, name), [name]);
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
        /** @type {{ blockIndex: number, txIndex: number, view: ReturnType<typeof describeTx>, isIncoming: boolean, isMiningReward: boolean, amount: Coins, timestamp: number }[]} */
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
                    amount: isIncoming ? sumOf(received.map(output => output.value)) : view.amount,
                    timestamp: block.time * 1000
                });
            });
        });
        return history.reverse(); // Most recent first
    };

    const txHistory = getTransactionHistory();
    const coins = balance?.coins ?? [];

    // Calculate stats
    const totalReceived = sumOf(txHistory.filter(t => t.isIncoming).map(t => t.amount));
    const totalSent = sumOf(txHistory.filter(t => !t.isIncoming).map(t => t.amount));
    const miningRewards = sumOf(txHistory.filter(t => t.isMiningReward).map(t => t.amount));

    return (
        <Modal onClose={onClose} label={t('Participant details')} leave="leaveWallet">
            <div ref={panel} className="details-modal participant-details-modal">
                <div className="details-modal-head">
                    <h2 className="details-modal-title">
                        <Avatar name={participant.name} colorKey={participant.colorKey} className="details-modal-av" />
                        <span>{participant.name}</span>
                        {participant.isMiner && (
                            <span className="details-modal-pill">
                                {participant.blocksWon === 1 ? t('Miner · 1 block won') : t('Miner · {n} blocks won', { n: participant.blocksWon || 0 })}
                            </span>
                        )}
                    </h2>
                    <CloseButton className="details-modal-close" aria-label={t('Close details')} {...hint('details.close')} onClick={onClose} />
                </div>

                <div className="details-modal-body">
                    <div className="details-modal-balance">
                        <div className="balance-amount">
                            {amountText(balance?.balance?.toFixed(8) || '0.00000000')}
                        </div>
                        <div className="details-modal-balance-label" {...term('details.balance')}>{coinName}</div>
                    </div>

                    <div className="details-modal-stats">
                        <div className="details-modal-stat">
                            <div className="details-modal-stat-value">
                                {signed('+', totalReceived)}
                            </div>
                            <div className="details-modal-stat-label" {...term('details.received')}>{t('Total received')}</div>
                        </div>
                        <div className="details-modal-stat">
                            <div className="details-modal-stat-value">
                                {signed('-', totalSent)}
                            </div>
                            <div className="details-modal-stat-label" {...term('details.sent')}>{t('Total sent')}</div>
                        </div>
                        {participant.isMiner && (
                            <div className="details-modal-stat">
                                <div className="details-modal-stat-value">
                                    {formatAmount(miningRewards)}
                                </div>
                                <div className="details-modal-stat-label" {...term('details.rewards')}>{t('Mining rewards')}</div>
                            </div>
                        )}
                        <div className="details-modal-stat">
                            <div className="details-modal-stat-value">{txHistory.length}</div>
                            <div className="details-modal-stat-label" {...term('details.tx-total')}>{t('Transactions')}</div>
                        </div>
                    </div>

                    <div className="details-modal-section">
                        <div className="details-modal-label" {...term('details.history')}>
                            {t('Transaction history (')}{txHistory.length})
                        </div>
                        <div className="details-modal-list">
                            {txHistory.length === 0 && <div className="details-modal-empty">{t('No transactions yet')}</div>}
                            {txHistory.map(item => {
                                const title = item.isMiningReward ? t('Mining reward (block #{p0})', { p0: item.blockIndex })
                                    : item.isIncoming ? t('From: {p0}', { p0: personName(item.view.from) }) : t('To: {p0}', { p0: personName(item.view.to) });
                                const amount = formatAmount(item.amount);
                                return <button type="button" key={`${item.blockIndex}:${item.txIndex}`}
                                    className="details-modal-row" onClick={() => setSelectedTransaction(item)}
                                    aria-label={item.isMiningReward ? `${title}: ${amount}`
                                        : item.view.memo ? t('{p0}, block {p1}: {p2}, reference: {p3}', { p0: title, p1: item.blockIndex, p2: amount, p3: item.view.memo })
                                        : t('{p0}, block {p1}: {p2}', { p0: title, p1: item.blockIndex, p2: amount })}
                                    {...hint('details.history-row', item.isMiningReward ? 'reward' : item.isIncoming ? 'incoming' : 'outgoing')}>
                                    <span className="details-modal-row-icon">
                                        {item.isMiningReward ? <RewardIcon /> : item.isIncoming ? <IncomingIcon /> : <OutgoingIcon />}
                                    </span>
                                    <span className="details-modal-row-main">
                                        <span className="details-modal-row-title">{title}</span>
                                        {item.view.memo && !item.isMiningReward && (
                                            <span className="details-modal-row-meta">{t('Ref:')} {item.view.memo}</span>
                                        )}
                                    </span>
                                    <span className="details-modal-row-amount">
                                        {signed(item.isIncoming ? '+' : '-', item.amount)}
                                    </span>
                                    <ChevronIcon />
                                </button>;
                            })}
                        </div>
                    </div>

                    {participant.isMiner && (
                        <div className="details-modal-miner">
                            <div className="details-modal-miner-head">
                                <span className="details-modal-miner-title">{t('Miner settings')}</span>
                                <span className="hint-wrap" {...hint('details.miner-enabled', participant.minerEnabled)}>
                                    <button
                                        type="button"
                                        className={`details-modal-btn${participant.minerEnabled ? ' is-on' : ''}`}
                                        onClick={() => toggleMiner?.(participant.name)}
                                        disabled={isMining}
                                    >
                                        {participant.minerEnabled ? t('Enabled') : t('Disabled')}
                                    </button>
                                </span>
                            </div>
                            <div className="details-modal-hashpower" {...hint('details.hashpower')}>
                                <span className="details-modal-hashpower-label">{t('Hashpower')}</span>
                                <span className="details-modal-hashpower-value">{share === null ? t('not racing') : percentText(amountText(share))}</span>
                                {onOpenMiner && (
                                    <button type="button" className="details-modal-btn" onClick={() => onOpenMiner(participant.name)}>
                                        {t('Miner details')}
                                    </button>
                                )}
                            </div>
                            <p className="details-modal-note">
                                {t('This miner’s share of active hash power sets its chance of finding the next block. Open Miner details to adjust it and watch its attempts.')}
                            </p>
                        </div>
                    )}

                    <div className="details-modal-section">
                        <div className="details-modal-label" {...term('details.coins')}>
                            {coins.length === 1
                                ? t('Coins (1 unspent output)')
                                : t('Coins ({n} unspent outputs)', { n: coins.length })}
                        </div>
                        <p className="details-modal-note">{t('The balance is calculated by adding these unspent outputs.')}</p>
                        {coins.length > 0 ? (
                            <>
                            <div className="wallet-parts" aria-hidden="true">
                                {coins.map(coin => <i key={`${coin.txid}:${coin.vout}`} style={{ flexGrow: coin.value }}
                                    title={t('Block #{p0} · {p1}', { p0: coin.blockIndex, p1: amountText((coin.value / 1e8).toFixed(8)) })} />)}
                            </div>
                            <ul className="details-modal-coins" aria-label={t('Unspent outputs')}>
                                {coins.map(coin => (
                                    <li key={`${coin.txid}:${coin.vout}`} className="details-modal-coin">
                                        <span className="details-modal-coin-ref" title={`${coin.txid}:${coin.vout}`}>{shortHash(coin.txid, 8)}:{coin.vout}</span>
                                        <span className="details-modal-coin-block">{t('block #{n}', { n: coin.blockIndex })}</span>
                                        <span className="details-modal-row-amount">{amountText((coin.value / 1e8).toFixed(8))}</span>
                                    </li>
                                ))}
                            </ul>
                            </>
                        ) : <div className="details-modal-empty">{t('No unspent outputs')}</div>}
                    </div>

                    <div className="details-modal-section">
                        <div className="details-modal-label" {...term('details.address')}>{t('Demo address')} <CopyButton look="card" text={participant.address} label={t('Copy address')} /></div>
                        <div className="details-modal-hash">{participant.address}</div>
                    </div>

                    <div className="details-modal-section">
                        <div className="details-modal-label" {...term('details.public-key')}>{t('Demo public key')} <CopyButton look="card" text={participant.publicKey} label={t('Copy public key')} /></div>
                        <div className="details-modal-hash">{participant.publicKey}</div>
                    </div>

                    <div className="details-modal-section">
                        <div className="details-modal-label" {...term('details.recovery-phrase')}>{t('Demo recovery phrase (BIP39)')}</div>
                        <p className="details-modal-note">{t('The wallet turns these 12 words in order into a starting value (seed). From that seed it derives the private key used to sign your payments. Anyone with the words can recreate this demo key. Restarting the chain still deletes all simulated coins. Never use this simulation for real money.')}</p>
                        <div className="details-modal-seed">
                            {participant.seedPhrase?.split(' ').map((word, idx) => (
                                <div key={idx} className="details-modal-seed-word">
                                    <span className="details-modal-seed-number">{idx + 1}</span>
                                    <span className="details-modal-seed-text" lang="en" translate="no">{word}</span>
                                </div>
                            )) || <span>{t('No seed phrase available')}</span>}
                        </div>
                        <details className="details-modal-more">
                            <summary>{t('Key path and recovery check')}</summary>
                            <p className="details-modal-note">{t('For experts: key path {path}, no extra passphrase.', { path: <code>{WALLET_DERIVATION_PATH}</code> })}</p>
                            <span className="hint-wrap" {...hint('details.verify-recovery')}>
                                <button type="button" className="details-modal-btn" onClick={verifyRecovery} disabled={isMining}>
                                    {t('Verify recovery')}
                                </button>
                            </span>
                            {recoveryResult?.publicKey === participant.publicKey && (
                                <p role="status" className={`details-modal-result${recoveryResult.verified ? ' is-ok' : ''}`}>
                                    {recoveryResult.verified
                                        ? t('Verified: this phrase recovers the same demo public key.')
                                        : t('Recovery could not be verified.')}
                                </p>
                            )}
                        </details>
                    </div>
                </div>
            </div>
            {selectedTransaction && (
                <TransactionDetailsModal height={validHeight} expanded onExplain={onExplain}
                    transaction={selectedTransaction.view}
                    blockIndex={selectedTransaction.blockIndex}
                    chainValid={selectedTransaction.blockIndex == null || selectedTransaction.blockIndex <= validHeight}
                    onClose={() => setSelectedTransaction(null)}
                    coinName={coinName}
                />
            )}
        </Modal>
    );
}
