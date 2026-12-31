import { useEffect, useImperativeHandle, useRef } from 'react';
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

export default function Welcome({ snapshot, identity, boardRows, canMine, introDue = false, direct = false, onClose, theme, onTheme, skip, onSkip, prepareExit }) {
  const { blocks, participants, difficulty, settings, blockTemplate } = snapshot;
  const index = blocks.length - 1;
  const art = useRef(null);
  const heading = useRef(null);
  // Reading starts at the question, not at the way out.
  useEffect(() => { heading.current.focus({ preventScroll: true }); }, []);
  // Keep the effect in the lazy Welcome chunk, including when the parent
  // dialog handles Escape, a click outside or the close button.
  useImperativeHandle(prepareExit, () => () => prepareLanding(art.current, theme === 'light', index), [theme, index]);
  const block = blocks[index];
  const storedHash = block.hash;
  const script = minerScript(block);
  const minerName = index ? participants.find(person => person.scriptPubKey === script)?.name ?? t('Unknown miner') : 'Genesis';
  const payments = blockTemplate.included.length;
  const sample = shortHash(storedHash, 12);
  const target = <b>{'0'.repeat(difficulty)}</b>;
  const zeros = sample.match(/^0*/)[0];
  return <>
    <div className="welcome-tools">
      <LanguageSwitch compact />
      <ThemeButton theme={theme} onTheme={onTheme} />
    </div>
    <div className="welcome-copy">
      <div className="welcome-kicker">Proof of work &emsp;/&emsp; {t('Interactive lab')}</div>
      <h2 ref={heading} tabIndex={-1}>{t('Who will mine')}<br /> <em>{t('the next block?')}</em></h2>
      <p className="welcome-story">{canMine ? <>
        {index > 0 && <>{t('{minerName} mined block #{index}.', { minerName, index })}{' '}</>}
        {payments > 0 && <>{payments === 1 ? t('1 payment is ready.') : t('{payments} payments are ready.', { payments })}{' '}</>}
        {direct ? t('You play with virtual coins. Choose “Go straight to free play” to explore without the introduction.')
          : index === 0 ? t('Miners in your browser look for a fingerprint (hash) starting with {zeros}. They race for virtual coins.', { zeros: target })
          : t('Your miners look for a hash starting with at least {zeros}. The winner earns virtual coins.', { zeros: target })}{' '}
        {!settings.autoMine ? t('Mine one block at a time.')
          : direct ? t('When you mine, your browser keeps working until you pause.')
          : index === 0 ? t('The race runs until you pause.') : t('Mining continues until you pause.')}
      </> : t('The chain must be valid before you mine the next block. The seal shows the stored hash.')}</p>
      <MinerName identity={identity} rows={boardRows} welcome />
      <div className="welcome-actions">
        {canMine && <button className="welcome-mine" disabled={!identity.valid} onClick={() => onClose('mine')}>
          <span aria-hidden="true">▶</span> {t('Mine block #{p0}', { p0: index + 1 })}
        </button>}
        <button type="button" className="welcome-explore" onClick={() => onClose()}>
          {direct ? t('Go straight to free play') : introDue ? t('See the introduction') : t('Explore first')}
        </button>
      </div>
      <button type="button" className="welcome-course" onClick={() => onClose(direct ? 'intro' : 'course')}>
        {direct ? t('Show me the introduction instead') : <>{t('New to Bitcoin? Take the course')}<span className="welcome-course-time">{t(', about five minutes')}</span></>} <span aria-hidden="true">→</span>
      </button>
      <div className="welcome-options">
        <label><input type="checkbox" checked={skip} onChange={event => onSkip(event.target.checked)} /> {t('Don’t show again')}</label>
      </div>
    </div>
    <figure ref={art} className="welcome-art">
      <PanelBlock index={index} hash={storedHash} miner={minerName} count={block.transactions.length} />
      <code aria-hidden="true"><mark>{zeros}</mark>{sample.slice(zeros.length)}</code>
      <figcaption>{t('Fig.')} {index} &emsp; {index ? t('The winning hash') : t('Genesis block')}</figcaption>
    </figure>
    <UsageConsent theme={theme} />
  </>;
}
