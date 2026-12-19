import { UsageConsent } from '../UsageConsent';
import { minerScript } from './blockView';
import { MinerName } from './MinerName';
import { PanelBlock } from './PanelBlock';
import './Welcome.css';

export default function Welcome({ snapshot, identity, boardRows, onMine, onClose, onLearn, theme, onTheme, skip, onSkip }) {
  const { blocks, participants, difficulty, settings, blockTemplate } = snapshot;
  const index = blocks.length - 1;
  const block = blocks[index];
  const storedHash = block.hash;
  const script = minerScript(block);
  const minerName = index ? participants.find(person => person.scriptPubKey === script)?.name ?? 'Unknown miner' : 'Genesis';
  const payments = blockTemplate.included.length;
  const sample = storedHash.slice(0, 12);
  const zeros = sample.match(/^0*/)[0];
  const nextTheme = theme === 'light' ? 'dark' : 'light';
  return <>
    <button className="welcome-theme" onClick={() => onTheme(nextTheme)}>Switch to {nextTheme}</button>
    <div className="welcome-copy">
      <div className="welcome-kicker">Proof of work &emsp;/&emsp; Interactive lab</div>
      <h2>Who will mine<br /> <em>the next block?</em></h2>
      <p className="welcome-story">{onMine ? <>
        {index ? `${minerName} mined block #${index}.` : 'This chain starts at Genesis.'}{' '}
        {payments > 0 && `${payments} ${payments === 1 ? 'payment is' : 'payments are'} ready. `}
        Miners race to find a hash starting with <b>{'0'.repeat(difficulty)}</b>. Follow each spark to a wallet.{' '}
        {settings.autoMine ? 'Mining continues until you pause.' : 'Mine one block at a time.'}
      </> : 'Repair the chain before mining the next block. The seal shows the stored hash.'}</p>
      <MinerName identity={identity} rows={boardRows} welcome />
      <div className="welcome-actions">
        {onMine && <button className="welcome-mine" disabled={!identity.valid} onClick={() => { onClose(); onMine(); }}>
          <span aria-hidden="true">▶</span> Mine block #{index + 1}
        </button>}
        <button onClick={onClose}>Explore first →</button>
      </div>
      <div className="welcome-options">
        <label><input type="checkbox" checked={skip} onChange={event => onSkip(event.target.checked)} /> Don’t show again</label>
        <button onClick={() => { onClose(); onLearn(); }}>Choose a starting point →</button>
      </div>
    </div>
    <figure className="welcome-art">
      <PanelBlock index={index} hash={storedHash} miner={minerName} count={block.transactions.length} />
      <code aria-hidden="true"><mark>{zeros}</mark>{sample.slice(zeros.length)}…</code>
      <figcaption>Fig. {index} &emsp; {index ? 'The winning hash' : 'Genesis block'}</figcaption>
    </figure>
    <UsageConsent theme={theme} />
  </>;
}
