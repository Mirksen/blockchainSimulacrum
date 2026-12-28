import { useRef, useState } from 'react';
import { useCreation } from './creationMotion';
import { locale, t } from '../../i18n.js';
import { DEFAULT_COIN_NAME } from '../../lib/coinName';
import { CreateNameForm } from './CreateNameForm';
import './cardKit.css';
import { hint, term } from '../../lib/hints';
import { focusVisible } from '../../lib/focusVisible';
import './WalletsCard.css';
import { Avatar, ReplayIcon } from './blockParts';
import { localDecimal } from './blockView';

// Wallets card (web/DESIGN.md, "Card grid").
// wallets: [{ name, balance, isMiner?, blocksWon?, hashrate? }]  hashrate in H/s, shown for miners
// onCreateWallet(name) returns { ok, error }; the error text is shown under the field.

const PlusIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2v8M2 6h8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
);

function balanceText(value) {
  if (!Number.isFinite(value)) return String(value ?? '');
  const balance = value.toFixed(8);
  return localDecimal(balance);
}

function minerRole(blocks = 0) {
  return blocks === 1 ? t('miner · 1 block')
    : t('miner · {blocks} blocks', { blocks });
}

export function WalletsCard({ trace, incoming, pulse, onReplay, wallets = [], coinName = DEFAULT_COIN_NAME, onOpenWallet, onCreateWallet }) {
  const trigger = useRef(null);
  const [creating, setCreating, close] = useCreation(trigger);
  const [draft, setDraft] = useState('');
  // The wallet under the pointer is traced first, then the one with the focus.
  const held = useRef({ pointer: null, focus: null });
  function hold(by, name) {
    held.current[by] = name;
    trace?.(held.current.pointer ?? held.current.focus);
  }
  return (
    <section className="card-kit wallets-card" aria-label={t('Wallets')}>
      <div className="card-kit-head">
        <h2 className="card-kit-title" {...term('wallets.title')}>{t('Wallets')}</h2>
        {onReplay && <button className="wallet-replay" type="button" aria-label={t('Replay last block')} title={t('Replay last block')} onClick={onReplay}><ReplayIcon /></button>}
        <span className="card-kit-aside wallets-card-aside">{wallets.length} {wallets.length === 1 ? t('wallet') : t('wallets')} · {coinName} {t('· virtual')}</span>
        <button ref={trigger} type="button" className={`wallets-card-new btn-tinted ${creating ? 'is-open' : 'is-quiet'}`} aria-label={t('Create wallet')} aria-expanded={creating} {...hint('wallets.create')} onClick={() => { setDraft(''); setCreating(open => !open); }}><PlusIcon />{t('Wallet')}</button>
      </div>
      <ul className="wallets-card-list" aria-label={t('Wallets')}>
        {wallets.length === 0 && <li className="card-kit-empty">{t('No wallets yet.')}<small>{t('Select + Wallet to add one.')}</small></li>}
        {wallets.map(wallet => (
          <li key={wallet.name}>
            {/* eslint-disable-next-line jsx-a11y-x/role-supports-aria-props -- ARIA 1.3 allows aria-description on every role; the plugin knows ARIA 1.2 */}
            <button type="button" className="wallets-card-row" data-wallet={wallet.name}
              data-incoming={incoming?.get(wallet.name)?.count} aria-description={incoming?.get(wallet.name)?.description}
              title={incoming?.get(wallet.name)?.description} data-won={wallet.won || undefined}
              onPointerEnter={e => { if (e.pointerType === 'mouse') hold('pointer', wallet.name); }}
              onPointerLeave={() => hold('pointer', null)}
              onFocus={e => { if (focusVisible(e.currentTarget)) hold('focus', wallet.name); }}
              onBlur={() => hold('focus', null)}
              data-flow={wallet.shift ? (wallet.shift > 0 ? 'in' : 'out') : undefined}
              onClick={() => onOpenWallet?.(wallet.name)} {...hint('wallets.row', wallet.name)}
              aria-label={t('Open {name}, balance {balance} {coinName}', { name: wallet.name, balance: balanceText(wallet.balance), coinName })}>
              <Avatar name={wallet.name} colorKey={wallet.colorKey} />
              <span className="wallets-card-nm">{wallet.name}</span>
              <span className="wallets-card-role">{wallet.isMiner ? minerRole(wallet.blocksWon ?? 0) : ''}</span>
              <span className="wallets-card-hp">{wallet.isMiner && wallet.hashrate != null ? `${Math.round(wallet.hashrate).toLocaleString(locale())} H/s` : ''}</span>
              <span className="wallets-card-bal">{balanceText(wallet.balance)}
                {wallet.shift ? <span key={pulse} className="flow-delta" aria-hidden="true"
                  data-delta={(wallet.shift > 0 ? '+' : '−') + localDecimal(String(Number((Math.abs(wallet.shift) / 1e8).toFixed(8))))} /> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {creating && <div className="wallets-card-create">
        <CreateNameForm noun="wallet" label={t('Wallet name')} draft={draft} onDraft={next => setDraft(next.draft)} example="Dana" people={wallets}
          hint={t('Starts with no coins. Use 2–16 letters or digits.')}
          onCreate={onCreateWallet} onClose={close} />
      </div>}
    </section>
  );
}
