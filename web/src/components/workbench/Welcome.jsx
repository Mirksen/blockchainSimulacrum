import { t } from '../../i18n.js';
import { LanguageSwitch } from '../LanguageSwitch';
import { UsageConsent } from '../UsageConsent';
import { minerScript } from './blockView';
import { MinerName } from './MinerName';
import { PanelBlock } from './PanelBlock';
import { shortHash } from '../../lib/shortHash';
import './Welcome.css';

export default function Welcome({ snapshot, identity, boardRows, onMine, onClose, onLearn, theme, onTheme, skip, onSkip }) {
  const { blocks, participants, difficulty, settings, blockTemplate } = snapshot;
  const index = blocks.length - 1;
  const block = blocks[index];
  const storedHash = block.hash;
  const script = minerScript(block);
  const minerName = index ? participants.find(person => person.scriptPubKey === script)?.name ?? t('Unknown miner') : 'Genesis';
  const payments = blockTemplate.included.length;
  const sample = shortHash(storedHash, 12);
  const zeros = sample.match(/^0*/)[0];
  const nextTheme = theme === 'light' ? 'dark' : 'light';
  return <>
    <div className="welcome-tools">
      <LanguageSwitch />
      <button className="welcome-theme" onClick={() => onTheme(nextTheme)}>{nextTheme === 'light' ? t('Switch to light') : t('Switch to dark')}</button>
    </div>
    <div className="welcome-copy">
      <div className="welcome-kicker">Proof of work &emsp;/&emsp; {t('Interactive lab')}</div>
      <h2>{t('Who will mine')}<br /> <em>{t('the next block?')}</em></h2>
      <p className="welcome-story">{onMine ? <>
        {index ? t('{minerName} mined block #{index}.', { minerName, index }) : t('This chain starts at Genesis.')}{' '}
        {payments > 0 && <>{payments === 1 ? t('1 payment is ready.') : t('{payments} payments are ready.', { payments })}{' '}</>}
        {t('Miners race to find a hash starting with {zeros}. Follow each spark to a wallet.', { zeros: <b>{'0'.repeat(difficulty)}</b> })}{' '}
        {settings.autoMine ? t('Mining continues until you pause.') : t('Mine one block at a time.')}
      </> : t('Repair the chain before mining the next block. The seal shows the stored hash.')}</p>
      <MinerName identity={identity} rows={boardRows} welcome />
      <div className="welcome-actions">
        {onMine && <button className="welcome-mine" disabled={!identity.valid} onClick={() => { onClose(); onMine(); }}>
          <span aria-hidden="true">▶</span> {t('Mine block #{p0}', { p0: index + 1 })}
        </button>}
        <button onClick={onClose}>{t('Explore first →')}</button>
      </div>
      <div className="welcome-options">
        <label><input type="checkbox" checked={skip} onChange={event => onSkip(event.target.checked)} /> {t('Don’t show again')}</label>
        <button onClick={() => { onClose(); onLearn(); }}>{t('Choose a starting point →')}</button>
      </div>
    </div>
    <figure className="welcome-art">
      <PanelBlock index={index} hash={storedHash} miner={minerName} count={block.transactions.length} />
      <code aria-hidden="true"><mark>{zeros}</mark>{sample.slice(zeros.length)}</code>
      <figcaption>{t('Fig.')} {index} &emsp; {index ? t('The winning hash') : t('Genesis block')}</figcaption>
    </figure>
    <UsageConsent theme={theme} />
  </>;
}
