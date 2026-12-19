import { useCallback, useEffect, useRef, useState } from 'react';
import { useTrackedScreen } from '../hooks/useTrackedScreen';
import { telemetry } from '../lib/telemetry';
import { inspectChain, remineBlock, sampleChain } from '../lib/chainLab';
import { SEARCH_LIMIT } from '../lib/hashLab';
import { LessonLink } from './LessonLink';
import { CoachMark } from './workbench/CoachMark';
import { BlockModel } from './workbench/BlockModel';
import { ForkExperiment } from './ForkExperiment';
import { NodeViews } from './NodeViews';
import { DoubleSpendExperiment } from './DoubleSpendExperiment';
import { SignatureExperiment } from './SignatureExperiment';
import { HeaderBytes } from './HeaderBytes';
import { MerkleProof } from './MerkleProof';
import { hint, term } from '../lib/hints/labs';
import { experimentOf } from '../lib/missions';
import './ChainLab.css';

const TITLES = { repair: 'Change the past. Follow the links.', fork: 'Competing branches', nodes: 'Two nodes',
  confirmations: 'Double spend and confirmations', merkle: 'Prove a payment', keys: 'Keys and signatures' };
const INTROS = {
  nodes: 'How do two computers agree on a chain? Deliver the same valid blocks in a different order and compare the two local histories.',
  repair: 'Can you change an old block without anyone noticing? Each block stores the previous block’s hash.',
  fork: 'Explore which valid history this local network model follows, and why.',
  confirmations: 'A buyer pays you, then secretly builds another chain that pays the same coin back to them. If their chain gets ahead after you ship, you lose the payment.',
  merkle: 'Use a block header and a few sibling hashes to check that a payment is in the block.',
  keys: 'A private key signs a payment; anyone can check the signature with the matching public key.'
};

// A stale link breaks this block, not its stored seal. A descendant can
// still have both an intact seal and a matching link.
function repairDisplay(check) {
  if (check.valid) return { tone: 'intact', caption: 'Sealed' };
  if (check.error) return { tone: 'broken', caption: 'Invalid nonce' };
  if (!check.hashMatches) return { tone: 'broken', caption: 'Hash mismatch', lifted: true };
  if (!check.linkMatches) return { tone: 'broken', caption: 'Broken link' };
  if (!check.workValid) return { tone: 'broken', caption: 'Target missed' };
  return { tone: 'dependent', caption: 'Built on a broken block' };
}

export function ChainLab({ onClose, embedded = false, onLessonEvent, coach = null, experiment, onExperimentChange, proofSource = null, onUseExample }) {
  const [localExperiment, setLocalExperiment] = useState(() => experimentOf(coach?.mission));
  const shownExperiment = experiment ?? localExperiment;
  useTrackedScreen('chain-lab', shownExperiment);
  // Evidence reaches the mission only from the experiment the active mission runs in (missions.js
  // names it); every other experiment is free play. Experiment changes (fork_reset) always pass.
  const lessonEvent = shownExperiment === experimentOf(coach?.mission) ? onLessonEvent : undefined;
  const observe = useCallback(event => {
    const { type, attempts, reversed, confirmations, share, valid, correct, stage } = event;
    if (type !== 'fork_reset' && type !== 'lesson_reset') void telemetry.track('experiment_action', {
      view: 'chain-lab', experiment: shownExperiment, action: type, attempt_count: attempts,
      reversed_count: reversed, confirmations, share, valid, correct, stage
    });
    (type === 'fork_reset' ? onLessonEvent : lessonEvent)?.(event);
  }, [shownExperiment, onLessonEvent, lessonEvent]);
  const [blocks, setBlocks] = useState(sampleChain);
  const [searching, setSearching] = useState(null);
  if (shownExperiment !== 'repair' && searching !== null) setSearching(null);
  const initialData = useRef(blocks[0].data);
  const [feedback, setFeedback] = useState('Change Block 1’s data, then re-mine the blocks in order.');
  const active = useRef(null);
  // History navigation can also switch the experiment during a repair.
  useEffect(() => () => { active.current?.abort(); active.current = null; }, [shownExperiment]);
  const checks = inspectChain(blocks);
  const consistent = checks.every(check => check.valid);
  const firstBroken = checks.findIndex(check => !check.valid);
  const displays = checks.map(repairDisplay);

  function cancel() {
    active.current?.abort();
    active.current = null;
    setSearching(null);
  }
  function edit(index, patch) {
    cancel();
    const next = blocks.map((block, position) => position === index ? { ...block, ...patch } : block);
    setBlocks(next);
    lessonEvent?.({ type: 'chain_checked', consistent: inspectChain(next).every(check => check.valid),
      changedFirstBlock: next[0].data !== initialData.current });
    setFeedback('Input changed. Re-mine the block to update its stored hash and link.');
  }
  function reset() {
    cancel();
    setBlocks(sampleChain());
    lessonEvent?.({ type: 'lesson_reset' });
    setFeedback('Example restored. Change the first block to start again.');
  }
  async function mine(index) {
    cancel();
    const controller = new AbortController();
    active.current = controller;
    setSearching(index);
    setFeedback(`Re-mining Block ${index + 1}… 0 candidates checked.`);
    const result = await remineBlock(blocks, index, { signal: controller.signal, onProgress: attempts => {
      if (active.current === controller) setFeedback(`Re-mining Block ${index + 1}… ${attempts.toLocaleString()} candidates checked.`);
    } });
    if (active.current !== controller) return;
    active.current = null;
    setSearching(null);
    if (result.status === 'found' && !controller.signal.aborted) {
      const next = blocks.map((block, position) => position === index ? result.block : block);
      setBlocks(next);
      void telemetry.track('experiment_action', { view: 'chain-lab', experiment: 'repair', action: 'chain_remined',
        attempt_count: result.attempts });
      lessonEvent?.({ type: 'chain_checked', consistent: inspectChain(next).every(check => check.valid),
        changedFirstBlock: next[0].data !== initialData.current });
      setFeedback(`Block ${index + 1} re-mined in ${result.attempts.toLocaleString()} ${result.attempts === 1 ? 'attempt' : 'attempts'}. Other blocks are unchanged; check the next link.`);
    } else {
      setFeedback(`${result.status === 'stopped' || controller.signal.aborted ? 'Stopped' : 'No match'} after ${result.attempts.toLocaleString()} attempts. No stored block was changed.`);
    }
  }

  function switchExperiment(next) {
    if (next === shownExperiment) return;
    cancel();
    onLessonEvent?.({ type: 'fork_reset' });
    setLocalExperiment(next);
    onExperimentChange?.(next);
  }

  return <section className="chain-lab" aria-labelledby="chain-lab-title">
    <header className="chain-lab-header">
      <div><h2 id="chain-lab-title">{TITLES[shownExperiment] ?? TITLES.repair}</h2>
        <p>{shownExperiment === 'merkle' && proofSource ? `Trace a transaction from your Panorama block #${proofSource.blockIndex} to its mined header.` : INTROS[shownExperiment] ?? INTROS.repair}</p></div>
      {!embedded && !(proofSource && shownExperiment === 'merkle') && <div className="chain-lab-links">
        <LessonLink key={shownExperiment} view="chain-lab" id={shownExperiment} />
        <button className="btn btn-transparent" {...hint('lab.back')} onClick={() => { cancel(); onClose(); }}>Back to Panorama</button>
      </div>}
    </header>
    <nav className="chain-lab-experiments" aria-label="Chain lab experiment">
      <button type="button" className="btn btn-default" aria-pressed={shownExperiment === 'repair'} {...hint('lab.chain.repair')}
        onClick={() => switchExperiment('repair')}>Repair a chain</button>
      <button type="button" className="btn btn-default" aria-pressed={shownExperiment === 'fork'} {...hint('lab.chain.fork')}
        onClick={() => switchExperiment('fork')}>Competing branches</button>
      <button type="button" className="btn btn-default" aria-pressed={shownExperiment === 'merkle'} {...hint('lab.chain.merkle')}
        onClick={() => switchExperiment('merkle')}>Prove a payment</button>
      <button type="button" className="btn btn-default" aria-pressed={shownExperiment === 'nodes'} {...hint('lab.chain.nodes')}
        onClick={() => switchExperiment('nodes')}>Two nodes</button>
      <button type="button" className="btn btn-default" aria-pressed={shownExperiment === 'confirmations'} {...hint('lab.chain.confirmations')}
        onClick={() => switchExperiment('confirmations')}>Double spend</button>
      <button type="button" className="btn btn-default" aria-pressed={shownExperiment === 'keys'} {...hint('lab.chain.keys')}
        onClick={() => switchExperiment('keys')}>Sign a payment</button>
    </nav>
    {shownExperiment === 'nodes' ? <NodeViews onLessonEvent={observe} coach={coach} />
      : shownExperiment === 'confirmations' ? <DoubleSpendExperiment onLessonEvent={observe} coach={coach} />
      : shownExperiment === 'keys' ? <SignatureExperiment onLessonEvent={lessonEvent} coach={coach} />
      : shownExperiment === 'fork' ? <ForkExperiment onLessonEvent={observe} coach={coach} />
      : shownExperiment === 'merkle' ? <MerkleProof key={proofSource ? `${proofSource.hash}:${proofSource.initialIndex}:${proofSource.txids.join(':')}` : 'example'}
        source={proofSource} onUseExample={onUseExample} onBack={onClose}
        onLessonEvent={proofSource ? undefined : lessonEvent} coach={proofSource ? null : coach} /> : <>
    <div className="chain-lab-summary">
      <p className={consistent ? 'chain-lab-positive' : 'chain-lab-negative'}><strong {...term('lab.chain.status', consistent)}>{consistent ? 'Toy chain consistent' : 'Toy chain inconsistent'}</strong></p>
      <p className="chain-lab-feedback" role="status">{feedback}</p>
      <button className="btn btn-default" {...hint('lab.chain.reset')} onClick={reset}>Reset chain lab</button>
    </div>
    <ol className="chain-lab-trace" aria-label="Stored seals and links">
      {blocks.map((block, index) => {
        const { tone, caption, lifted } = displays[index];
        return <li key={block.number} data-state={tone}>
          <div className="chain-lab-housing">
            {index > 0 && <span className="chain-lab-link" data-broken={!checks[index].linkMatches} aria-hidden="true" />}
            <div className="chain-lab-model" data-lifted={!!lifted}>
              <BlockModel hash={block.hash} />
              <span className="chain-lab-screen">#{block.number}<span aria-hidden="true"> {block.hash.slice(0, 6)}…</span></span>
            </div>
          </div>
          <span className="chain-lab-caption">{caption}</span>
        </li>;
      })}
    </ol>
    <ol className="chain-lab-blocks">
      {blocks.map((block, index) => {
        const check = checks[index];
        return <li key={block.number}>
          <article aria-labelledby={`chain-block-${index}-title`} className="chain-lab-block" data-state={displays[index].tone}>
            <header><h3 id={`chain-block-${index}-title`}>Block {block.number}</h3>
              <span {...term('lab.chain.valid', check.valid)}>{check.valid ? 'Valid through here' : 'Invalid through here'}</span></header>
            <label htmlFor={`chain-data-${index}`}>Block {block.number} data</label>
            <CoachMark target={index === 0 ? 'chain-lab.block-1' : undefined} coach={index === 0 ? coach : null}>
              <textarea id={`chain-data-${index}`} rows={2} maxLength={300} value={block.data} {...hint('lab.chain.data', block.number)}
                onChange={event => edit(index, { data: event.target.value })} />
            </CoachMark>
            <div className="chain-lab-nonce">
              <label htmlFor={`chain-nonce-${index}`} {...term('lab.chain.nonce')}>Block {block.number} nonce</label>
              <input id={`chain-nonce-${index}`} inputMode="numeric" value={block.nonce}
                aria-invalid={!!check.error} aria-describedby={check.error ? `chain-error-${index}` : undefined} {...hint('lab.chain.nonce')}
                onChange={event => edit(index, { nonce: event.target.value })} />
            </div>
            {check.error && <p id={`chain-error-${index}`} className="chain-lab-negative" role="alert">{check.error}</p>}
            <CoachMark target={index === firstBroken ? 'chain-lab.remine' : undefined} coach={index === firstBroken ? coach : null}>
              {/* One wrapper in both states, so the button stays the same node and keeps its focus. */}
              <span className="hint-wrap" {...(searching === index ? hint('lab.chain.stop') : hint('lab.chain.remine', block.number))}>
                {searching === index ? <button className="btn btn-negative" onClick={() => active.current?.abort()}>Stop search</button>
                  : <button className={`btn ${searching === null && index === (consistent ? 0 : firstBroken) ? 'btn-emphasized' : 'btn-default'}`}
                    disabled={!!check.error || searching !== null} onClick={() => mine(index)}>Re-mine Block {block.number}</button>}
              </span>
            </CoachMark>
            <dl className="chain-lab-hashes">
              <dt {...term('lab.chain.previous', index === 0)}>Previous stored hash{index === 0 ? ' (starting anchor)' : ''}</dt><dd><code>{block.previousHash}</code></dd>
              <dt {...term('lab.chain.stored')}>Stored hash</dt><dd><code>{block.hash}</code></dd>
            </dl>
            <ul className="chain-lab-checks" aria-label={`Block ${block.number} checks`}>
              <li className={check.hashMatches ? 'chain-lab-positive' : 'chain-lab-negative'} {...term('lab.chain.check-hash', check.hashMatches)}>{check.hashMatches ? 'Hash matches input' : 'Hash does not match input'}</li>
              <li className={check.workValid ? 'chain-lab-positive' : 'chain-lab-negative'} {...term('lab.chain.check-target', check.workValid)}>{check.workValid ? 'Stored hash meets target' : 'Stored hash misses target'}</li>
              <li className={check.linkMatches ? 'chain-lab-positive' : 'chain-lab-negative'} {...term('lab.chain.check-link', check.linkMatches)}>{check.linkMatches ? 'Previous link matches' : 'Previous link does not match'}</li>
              {index > 0 && <li className={check.ancestorsValid ? 'chain-lab-positive' : 'chain-lab-dependent'} {...term('lab.chain.check-ancestors', check.ancestorsValid)}>{check.ancestorsValid ? 'Earlier blocks valid' : 'Earlier block invalid'}</li>}
            </ul>
            <details className="chain-lab-input"><summary {...hint('lab.chain.inspect', block.number)}>Inspect Block {block.number} input</summary>
              <p>These 80 header bytes are hashed twice with SHA-256. The block’s data represents its transactions; its double SHA-256 becomes the Merkle root.</p>
              {check.trial ? <HeaderBytes header={check.trial.header} hash={check.trial.hash} /> : <code>Enter a valid nonce to inspect the input.</code>}
              <p>Re-mining uses the preceding stored hash and searches nonces from zero. A successful result replaces only this block.</p>
            </details>
          </article>
        </li>;
      })}
    </ol>
    <p className="chain-lab-help">Change Block 1’s data, then re-mine blocks 1, 2 and 3. Each hash must start with a hex zero. Editing data leaves stored hashes and links unchanged.</p>
    <p className="chain-lab-help">Search checks up to {SEARCH_LIMIT.toLocaleString()} candidates and can be stopped. Editing, resetting or closing cancels pending work.</p>
    <p className="chain-lab-note">This toy chain checks hashes, links and proof of work. Passing these checks does not validate signatures, balances or network agreement. Your simulator stays unchanged.</p>
    </>}
  </section>;
}
