import { flushSync } from 'react-dom';
import { t } from '../../i18n.js';
import { ThemeButton } from '../ThemeButton';
import { LanguageSwitch } from '../LanguageSwitch';
import { UsageConsent } from '../UsageConsent';
import { minerScript } from './blockView';
import { MinerName } from './MinerName';
import { PanelBlock } from './PanelBlock';
import { shortHash } from '../../lib/shortHash';
import { prepareLanding } from './genesisLanding';
import './Welcome.css';

export default function Welcome({ snapshot, identity, boardRows, onMine, onClose, theme, onTheme, skip, onSkip }) {
  const { blocks, participants, difficulty, settings, blockTemplate } = snapshot;
  const index = blocks.length - 1;
  const block = blocks[index];
  const storedHash = block.hash;
  const script = minerScript(block);
  const minerName = index ? participants.find(person => person.scriptPubKey === script)?.name ?? t('Unknown miner') : 'Genesis';
  const payments = blockTemplate.included.length;
  const sample = shortHash(storedHash, 12);
  const zeros = sample.match(/^0*/)[0];
  return <>
    <div className="welcome-tools">
      <LanguageSwitch compact />
      <ThemeButton theme={theme} onTheme={onTheme} />
    </div>
    <div className="welcome-copy">
      <div className="welcome-kicker">Proof of work &emsp;/&emsp; {t('Interactive lab')}</div>
      <h2>{t('Who will mine')}<br /> <em>{t('the next block?')}</em></h2>
      <p className="welcome-story">{onMine ? <>
        {index > 0 && <>{t('{minerName} mined block #{index}.', { minerName, index })}{' '}</>}
        {payments > 0 && <>{payments === 1 ? t('1 payment is ready.') : t('{payments} payments are ready.', { payments })}{' '}</>}
        {t('Miners look for a hash starting with at least {zeros}. The winner earns virtual coins.', { zeros: <b>{'0'.repeat(difficulty)}</b> })}{' '}
        {settings.autoMine ? t('Mining continues until you pause.') : t('Mine one block at a time.')}
      </> : t('The chain must be valid before you mine the next block. The seal shows the stored hash.')}</p>
      <MinerName identity={identity} rows={boardRows} welcome />
      <div className="welcome-actions">
        {onMine && <button className="welcome-mine" disabled={!identity.valid} onClick={() => { onClose('mine'); onMine(); }}>
          <span aria-hidden="true">▶</span> {t('Mine block #{p0}', { p0: index + 1 })}
        </button>}
        <button type="button" className="welcome-explore" onClick={event => {
          const launch = index === 0 && prepareLanding(event.currentTarget, theme === 'light');
          if (!launch) return onClose();
          // The usage notice may move from Welcome to above the chain.
          // Commit that layout before measuring the actual landing site.
          flushSync(() => onClose());
          launch();
        }}>{t('Explore first')}</button>
      </div>
      <div className="welcome-options">
        <label><input type="checkbox" checked={skip} onChange={event => onSkip(event.target.checked)} /> {t('Don’t show again')}</label>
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
