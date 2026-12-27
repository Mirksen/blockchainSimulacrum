import { useLayoutEffect, useRef } from 'react';
import { enterReceipt } from './workbench/receiptMotion';
import ValueFlow from './ValueFlow';
import { PaymentStatus } from './PaymentStatus';
import { Modal } from './Modal';
import { hint, term } from '../lib/hints/details';
import { t, locale } from '../i18n.js';
import { CloseButton } from './CloseButton';
import { DEFAULT_COIN_NAME } from '../lib/coinName';
import { sumOf } from '../lib/money';
import { shortHash } from '../lib/shortHash';
import './DetailsModal.css';

const OUTPUT_KINDS = {
    payment: () => t('Payment'),
    change: () => t('Change'),
    memo: () => t('Memo'),
    reward: () => t('Reward'),
    commitment: () => t('Leaderboard')
};
const coins = value => locale() === 'de' ? value.toFixed(8).replace('.', ',') : value.toFixed(8);

function InputRow({ input }) {
    return (
        <li className="details-modal-coin is-flow">
            <div className="details-modal-flow-main">
                <b>{input.owner ?? t('Unknown')}</b>
                {input.value !== null
                    ? <span className="details-modal-row-amount">{coins(input.value)}</span>
                    : <span className="details-modal-flow-missing">{t('output no longer exists')}</span>}
            </div>
            <div className="details-modal-flow-meta" title={`${input.txid}:${input.vout}`}>
                {shortHash(input.txid, 8)}:{input.vout}{input.blockIndex !== null
                    ? <> · {t('block #{n}', { n: input.blockIndex })}</>
                    : input.value !== null ? <> · {t('pending')}</> : null}
            </div>
        </li>
    );
}

function OutputRow({ output }) {
    const state = output.kind === 'commitment'
        ? t('commits this block to its miner name and round · cannot be spent')
        : output.kind === 'memo'
            ? t('{memo} · cannot be spent', { memo: output.memo ?? t('binary data') })
            : output.spent
                ? (output.spentIn === null ? t('spent in the mempool') : t('spent in block #{n}', { n: output.spentIn }))
                : t('unspent');
    return (
        <li className="details-modal-coin is-flow">
            <div className="details-modal-flow-main">
                <span className="details-modal-pill" {...term('details.output-kind', output.kind)}>{Object.hasOwn(OUTPUT_KINDS, output.kind) && OUTPUT_KINDS[output.kind]()}</span>
                <b>{output.kind === 'memo' || output.kind === 'commitment' ? '' : (output.owner ?? t('Unknown'))}</b>
                <span className="details-modal-row-amount">{coins(output.value)}</span>
            </div>
            <div className="details-modal-flow-meta">{[shortHash(output.address), state].filter(Boolean).join(' · ')}</div>
        </li>
    );
}

function ScriptRow({ label, kind, asm }) {
    return (
        <div className="details-modal-script">
            <div className="details-modal-label" {...term('details.script', kind)}>{label}</div>
            <div className="details-modal-hash is-small"><code>{asm || t('(empty)')}</code></div>
        </div>
    );
}

/**
 * Every view opens the same window, and nothing it shows is optional: a forgotten value would leave out its part
 * without a word. `blockIndex` is null while the payment waits, `height` that of the valid chain, `expanded` opens
 * the scripts and bytes.
 * @import { FollowedPayment } from '../lib/paymentJourney'
 * @typedef {{ transaction: import('../lib/tx/describe').TxView, blockIndex: number | null, height: number, chainValid: boolean,
 *   coinName: string, expanded: boolean, onExplain: (() => void) | null, onClose: () => void }} Details
 * What a followed payment adds.
 * @typedef {{ followed: FollowedPayment, origin: { node: Element, box: object | null } | undefined, onShowBlock: (index: number, txid: string) => void,
 *   onPredict: (txid: string, index: number, included: boolean) => unknown }} Followed
 * @param {Details & (Followed | { [name in keyof Followed]?: undefined })} props
 */
export function TransactionDetailsModal({ expanded, height, transaction, blockIndex, chainValid = true, onExplain, onClose, coinName = DEFAULT_COIN_NAME,
    followed = undefined, onShowBlock = undefined, onPredict = undefined, origin = undefined }) {
    const value = useRef(null);
    useLayoutEffect(() => enterReceipt(value.current, origin), [origin]);
    if (!transaction) return null;
    const { coinbase, inputs, outputs, fee, signed } = transaction;
    const from = transaction.from === 'Unknown' && !inputs[0]?.owner ? t('Unknown') : transaction.from;
    const to = transaction.to === 'Unknown' && !outputs[0]?.owner ? t('Unknown') : transaction.to;
    const signature = coinbase
        ? { text: t('No signature required for a coinbase'), short: t('None'), tone: '' }
        : signed
            ? { text: t('The owner’s signature fits every input'), short: t('Valid'), tone: 'is-ok' }
            : { text: t('A signature does not fit, or a spent coin no longer exists'), short: t('Invalid'), tone: 'is-err' };
    const confirmations = height - blockIndex + 1;
    const inputTotal = sumOf(inputs.map(input => input.value ?? 0));
    const outputTotal = sumOf(outputs.map(output => output.value));

    return (
        <Modal onClose={onClose} label={t('Transaction details')}>
            <div className="details-modal transaction-details-modal">
                <div className="details-modal-head">
                    <h2 className="details-modal-title">
                        {coinbase ? t('Mining reward') : t('Transaction details')}
                        <span className={`details-modal-pill${blockIndex != null && !chainValid ? ' is-err' : ''}`} {...term('details.confirmations')}>
                            {blockIndex == null ? t('Unconfirmed') : !chainValid ? t('Not valid') : height == null ? `Block #${blockIndex}`
                                : confirmations === 1 ? t('1 confirmation') : t('{p0} confirmations', { p0: confirmations })}
                        </span>
                    </h2>
                    <CloseButton className="details-modal-close" aria-label={t('Close details')} {...hint('details.close')} onClick={onClose} />
                </div>

                <div className="details-modal-body">
                    {blockIndex != null && onExplain && <button type="button" className="card-kit-link" onClick={onExplain}>
                        {t('Confirmations stop before #{n}. Why?', { n: height + 1 })}
                    </button>}
                    <div className="details-modal-amount">
                        <div ref={value} className="details-modal-amount-value">{coins(transaction.amount)}</div>
                        <div className="details-modal-amount-label">
                            {coinbase
                                ? t('{coinName} to {to}', { coinName, to })
                                : t('{coinName} from {from} to {to}', { coinName, from, to })}
                        </div>
                    </div>

                    {followed && <PaymentStatus payment={followed} onShowBlock={onShowBlock} onPredict={onPredict} />}
                    {!coinbase && <ValueFlow transaction={transaction} />}
                    <div className="details-modal-flow">
                        <div className="details-modal-flow-side">
                            <div className="details-modal-label" {...term('details.inputs')}>{t('Inputs ({n})', { n: coinbase ? 0 : inputs.length })}</div>
                            {coinbase
                                ? <div className="details-modal-empty is-small">{t('Coinbase: new coins and fees, no earlier output spent')}</div>
                                : <ul className="details-modal-coins" aria-label={t('Inputs')}>{inputs.map((input, index) => <InputRow key={index} input={input} />)}</ul>}
                        </div>
                        <div className="details-modal-flow-side">
                            <div className="details-modal-label" {...term('details.outputs')}>{t('Outputs ({n})', { n: outputs.length })}</div>
                            <ul className="details-modal-coins" aria-label={t('Outputs')}>{outputs.map(output => <OutputRow key={output.index} output={output} />)}</ul>
                        </div>
                    </div>

                    {!coinbase && fee !== null && (
                        <div className="details-modal-fee" role="group" aria-label={t('Fee')}>
                            <span {...term('details.fee')}>{t('Fee = inputs − outputs')}</span>
                            <span className="details-modal-row-amount">{coins(inputTotal)} − {coins(outputTotal)} = {coins(fee)}</span>
                        </div>
                    )}

                    <div className="details-modal-section">
                        <div className="details-modal-label" {...term('details.txid')}>{t('Transaction ID (TXID)')}</div>
                        <div className="details-modal-hash">{transaction.txid}</div>
                        <p className="details-modal-note">{t('Double SHA-256 of the raw bytes below, displayed byte-reversed.')}</p>
                    </div>

                    <div className="details-modal-section">
                        <div className="details-modal-label" {...term('details.signature')}>{t('Signature')}</div>
                        <div className={`details-modal-sig ${signature.tone}`}>{signature.text}</div>
                    </div>

                    <div className="details-modal-stats">
                        <div className="details-modal-stat">
                            <div className="details-modal-stat-value">{blockIndex == null ? t('Mempool') : `#${blockIndex}`}</div>
                            <div className="details-modal-stat-label" {...term('details.tx-block')}>{t('Block')}</div>
                        </div>
                        <div className="details-modal-stat">
                            <div className="details-modal-stat-value">{transaction.size}</div>
                            <div className="details-modal-stat-label" {...term('details.size')}>{t('Bytes')}</div>
                        </div>
                        <div className="details-modal-stat">
                            <div className="details-modal-stat-value">{coinbase || fee === null ? t('N/A') : coins(fee)}</div>
                            <div className="details-modal-stat-label" {...term('details.fee')}>{t('Fee')}</div>
                        </div>
                        <div className="details-modal-stat">
                            <div className={`details-modal-stat-value is-ui ${signature.tone}`}>{signature.short}</div>
                            <div className="details-modal-stat-label" {...term('details.signature')}>{t('Signature')}</div>
                        </div>
                    </div>

                    <details open={expanded} className="details-modal-more">
                        <summary {...hint('details.scripts')}>{t('Scripts')}</summary>
                        {coinbase && <ScriptRow label={t('Coinbase scriptSig')} kind="coinbase" asm={transaction.coinbaseScriptAsm} />}
                        {inputs.map((input, index) => (
                            <div key={index}>
                                <ScriptRow label={t('Input {p0} scriptSig', { p0: index })} kind="sig" asm={input.scriptAsm} />
                                {input.lockAsm && <ScriptRow label={t('Input {p0} locked by', { p0: index })} kind="lock" asm={input.lockAsm} />}
                            </div>
                        ))}
                        {outputs.map(output => <ScriptRow key={output.index} label={t('Output {p0} scriptPubKey', { p0: output.index })} kind="pubkey" asm={output.scriptAsm} />)}
                    </details>

                    <details open={expanded} className="details-modal-more">
                        <summary {...hint('details.raw')}>{t('Raw bytes (')}{transaction.size} {t('bytes)')}</summary>
                        <div className="details-modal-hash is-small"><code>{transaction.hex}</code></div>
                    </details>

                    <div className="details-modal-info">
                        <div className="details-modal-info-title">{t('How transactions work')}</div>
                        <ul>
                            <li>{t('An {input} spends one whole earlier output; the wallet picks which coins', { input: <strong>{t('input')}</strong> })}</li>
                            <li>{t('Any amount left after the payment and fee returns as {change}, a new output to the sender', { change: <strong>{t('change')}</strong> })}</li>
                            <li>{t('The {fee} is the input total minus the output total; the miner collects it', { fee: <strong>{t('fee')}</strong> })}</li>
                            <li>{t('The {signature} covers the outputs, so changing an amount breaks it', { signature: <strong>{t('signature')}</strong> })}</li>
                            <li>{t('The {txid} is a hash of these bytes. Changing them creates a new ID and breaks references to the old one', { txid: <strong>TXID</strong> })}</li>
                        </ul>
                    </div>
                </div>
            </div>
        </Modal>
    );
}
