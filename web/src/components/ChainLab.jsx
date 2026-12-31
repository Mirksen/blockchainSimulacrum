import { Activity, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTrackedScreen } from '../hooks/useTrackedScreen';
import { telemetry } from '../lib/telemetry';
import { locale, t } from '../i18n.js';
import { shortHash } from '../lib/shortHash';
import { MAX_NONCE } from '../lib/blockHeader';
import { inspectChain, remineBlock, sampleChain } from '../lib/chainLab';
import { SEARCH_LIMIT } from '../lib/hashLab';
import { CoachMark } from './workbench/CoachMark';
import { BlockInspector } from './workbench/BlockInspector';
import { HashText } from './workbench/blockParts';
import { ForkExperiment } from './ForkExperiment';
import { NodeViews } from './NodeViews';
import { DoubleSpendExperiment } from './DoubleSpendExperiment';
import { SignatureExperiment } from './SignatureExperiment';
import { HeaderBytes } from './HeaderBytes';
import { MerkleProof } from './MerkleProof';
import { ResetButton, StageBlock, StageHead, StagePill } from './Stage';
import { hint, term } from '../lib/hints/labs';
import { experimentOf, CHAIN_TABS as EXPERIMENTS } from '../lib/missions';
import { useChainWave } from './chainLabMotion';
import { useSlidingChoice } from './segMotion';
import './ChainLab.css';

// Keep the chosen tab in view when the full row just exceeds its container.
function showTab(button) {
  const row = button?.parentElement;
  if (row) row.scrollLeft = button.offsetLeft - (row.clientWidth - button.offsetWidth) / 2;
}

// A stale link breaks this block, not its stored seal. A descendant can
// still have both an intact seal and a matching link.
function repairDisplay(check, changed, cause) {
  if (check.valid) return { tone: 'intact', caption: changed ? t('Re-sealed') : t('Sealed') };
  if (check.error) return { tone: 'broken', caption: t('Invalid nonce') };
  if (!check.hashMatches) return { tone: 'broken', caption: t('Hash mismatch'), lifted: true };
  if (!check.linkMatches) return { tone: 'broken', caption: t('Outdated link') };
  if (!check.workValid) return { tone: 'broken', caption: t('Target missed') };
  return { tone: 'dependent', caption: cause ? t('Invalid due to #{block}', { block: cause }) : t('Previous block invalid') };
}

/**
 * The repair as the status line tells it. `block` is a block number.
 * @typedef {{ type: 'initial' | 'original' | 'edit' | 'reset', block?: undefined, attempts?: undefined }
 *   | { type: 'search' | 'found' | 'found-last', block: number, attempts: number }
 *   | { type: 'rewritten', block?: number, attempts?: number }
 *   | { type: 'stopped' | 'miss', block?: undefined, attempts: number }} RepairFeedback
 */

/** @param {RepairFeedback} feedback */
function feedbackText({ type, block, attempts }, blocks, original, checks, firstBroken) {
  const n = attempts?.toLocaleString(locale());
  const mined = () => attempts === 1 ? t('Block {block} re-mined in 1 attempt.', { block }) : t('Block {block} re-mined in {n} attempts.', { block, n });
  switch (type) {
    case 'original': return t('The original input is back, so every check passes again.');
    case 'rewritten': return (attempts ? mined() + ' ' : '')
      + t('Your copy fits together again. Other computers keep the valid original unless your version proves more work.');
    case 'edit': {
      const onlyText = blocks.every((item, index) => item.hash === original[index].hash && String(item.nonce) === String(original[index].nonce)
        && (index === firstBroken || item.data === original[index].data));
      if (onlyText) return t('Only the text in Block {number} changed. Its stored hash no longer matches. The links still point to the old values.', { number: firstBroken + 1 });
      return t('Input changed. Re-mine the block to update its stored hash and link.');
    }
    case 'reset': return t('Example restored. Change the first block to start again.');
    case 'search': return attempts === 1
      ? t('Re-mining Block {block}… 1 candidate checked.', { block })
      : t('Re-mining Block {block}… {n} candidates checked.', { block, n });
    case 'found': {
      // Block numbers start at one, so the successor has index "block".
      const next = block + 1;
      if (block === firstBroken && !checks[block].linkMatches && checks[block].hashMatches) {
        return mined() + ' ' + (block === 1
          ? t('Block {next} still stores the old hash. Re-mine Block {next} to pick up the new one.', { next })
          : t('The link in Block {block} now matches. Block {next} still points to the old version of Block {block}. Re-mine Block {next} too.', { block, next }));
      }
      return mined() + ' ' + t('Check Block {number} next. It is the first block that still fails a check.', { number: firstBroken + 1 });
    }
    // The last block has no next link, and the chain is still broken before it.
    case 'found-last': return mined() + ' ' + t('An earlier block is still broken.');
    case 'stopped': return attempts === 1
      ? t('Stopped after 1 attempt. No stored block was changed.')
      : t('Stopped after {n} attempts. No stored block was changed.', { n });
    case 'miss': return attempts === 1
      ? t('No match after 1 attempt. No stored block was changed.')
      : t('No match after {n} attempts. No stored block was changed.', { n });
    default: return t('Change Block 1’s data, then re-mine the blocks in order.');
  }
}

// Everything the block commits to, behind its housing. The nonce can be tried by hand here.
function RepairInspector({ block, check, lifted, origin, index, onEdit, onClose }) {
  const checks = [
    ['lab.chain.check-hash', check.hashMatches, t('Hash matches input'), t('Hash does not match input')],
    ['lab.chain.check-target', check.workValid, t('Stored hash meets target'), t('Stored hash misses target')],
    ['lab.chain.check-link', check.linkMatches, t('Previous link matches'), t('Previous link does not match')],
    ...(index ? [['lab.chain.check-ancestors', check.ancestorsValid, t('Earlier blocks valid'), t('Earlier block invalid')]] : []),
  ];
  return createPortal(<BlockInspector label={`Block ${block.number}`} origin={origin} onClose={onClose}
    model={<div className="pan-model"><StageBlock hash={block.hash} lifted={lifted}>#{block.number} <i>{shortHash(block.hash, 3)}</i></StageBlock></div>}>
    <section className="lab-block-facts">
      <h2>Block {block.number}</h2>
      <p>{block.data}</p>
      <ul className="chain-lab-checks" aria-label={t('Block {p0} checks', { p0: block.number })}>
        {checks.map(([key, ok, yes, no]) => <li key={key} className={ok ? '' : key.endsWith('ancestors') ? 'is-dependent' : 'is-negative'}><span {...term(key, ok)}>{ok ? yes : no}</span></li>)}
      </ul>
      <label htmlFor={`chain-nonce-${index}`} {...term('lab.chain.nonce')}>{t('Block {number} nonce', { number: block.number })}</label>
      <input id={`chain-nonce-${index}`} inputMode="numeric" value={block.nonce}
        aria-invalid={!!check.error} aria-describedby={check.error ? `chain-error-${index}` : undefined} {...hint('lab.chain.nonce')}
        // eslint-disable-next-line pow/checked-input -- the lab keeps the unfinished nonce and says what is wrong with it
        onChange={event => onEdit({ nonce: event.target.value })} />
      {check.error && <p id={`chain-error-${index}`} className="is-negative" role="alert">{t('Enter a whole number from 0 to {max}.', { max: MAX_NONCE })}</p>}
      <dl>
        <dt {...term('lab.chain.stored')}>{t('Stored hash')}</dt><dd><HashText hash={block.hash} /></dd>
        <dt {...term('lab.chain.previous', index === 0)}>{index === 0 ? t('Previous stored hash (starting anchor)') : t('Previous stored hash')}</dt><dd>{block.previousHash}</dd>
      </dl>
      <details><summary {...hint('lab.chain.inspect', block.number)}>{t('Inspect Block {number} input', { number: block.number })}</summary>
        <p>{t('These 80 header bytes are hashed twice with SHA-256. The block’s data represents its transactions; its double SHA-256 becomes the Merkle root.')}</p>
        {check.trial ? <HeaderBytes header={check.trial.header} hash={check.trial.hash} /> : <p>{t('Enter a valid nonce to inspect the input.')}</p>}
      </details>
    </section>
  </BlockInspector>, document.body);
}

const PANELS = { nodes: NodeViews, confirmations: DoubleSpendExperiment, keys: SignatureExperiment, fork: ForkExperiment };

export function ChainLab({ onClose, onLessonEvent, coach = null, freePlay = !onLessonEvent, experiment, onExperimentChange, proofSource = null, onUseExample }) {
  const [localExperiment, setLocalExperiment] = useState(() => experimentOf(coach?.mission));
  /** @type {import('../lib/missions').ChainExperiment} */
  const shownExperiment = experiment ?? localExperiment;
  // Mount on first visit. Hiding an Activity disconnects its effects, including
  // searches and replays. Guided experiments still unmount to withdraw evidence.
  const [visited, setVisited] = useState([shownExperiment]);
  if (freePlay && !visited.includes(shownExperiment)) setVisited([...visited, shownExperiment]);
  const panels = freePlay ? visited : [shownExperiment];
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
  const [original] = useState(blocks);
  const [feedback, setFeedback] = useState(/** @type {RepairFeedback} */ ({ type: 'initial' }));
  const [opened, setOpened] = useState(null); // { index, origin } of the block in the inspector.
  if (shownExperiment !== 'repair' && opened) setOpened(null);
  if (shownExperiment !== 'repair' && searching !== null) {
    setSearching(null);
    setFeedback({ type: 'stopped', attempts: feedback.attempts });
  }
  const active = useRef(null);
  // History navigation can also switch the experiment during a repair.
  useLayoutEffect(() => () => { active.current?.abort(); active.current = null; }, [shownExperiment]);
  const checks = inspectChain(blocks);
  const consistent = checks.every(check => check.valid);
  const firstBroken = checks.findIndex(check => !check.valid);
  const cause = checks[firstBroken]?.linkMatches ? firstBroken + 1 : null;
  const displays = checks.map((check, index) => repairDisplay(check, blocks[index].hash !== original[index].hash, cause));
  const { trace, cards } = useChainWave(displays);
  const tabs = useSlidingChoice(EXPERIMENTS.findIndex(({ id }) => id === shownExperiment));

  // A chain that passes every check again is either the original or a rewritten history.
  /** @returns {RepairFeedback} */
  function outcome(next, /** @type {RepairFeedback} */ otherwise) {
    if (!inspectChain(next).every(check => check.valid)) return otherwise;
    const same = next.every((block, index) => block.data === original[index].data && block.hash === original[index].hash);
    return same ? { type: 'original' } : { ...otherwise, type: 'rewritten' };
  }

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
      changedFirstBlock: next[0].data !== original[0].data });
    setFeedback(outcome(next, { type: 'edit' }));
  }
  function reset() {
    cancel();
    setBlocks(sampleChain());
    lessonEvent?.({ type: 'lesson_reset' });
    setFeedback({ type: 'reset' });
  }
  async function mine(index) {
    cancel();
    const controller = new AbortController();
    active.current = controller;
    setSearching(index);
    setFeedback({ type: 'search', block: index + 1, attempts: 0 });
    const result = await remineBlock(blocks, index, { signal: controller.signal, onProgress: attempts => {
      if (active.current === controller) setFeedback({ type: 'search', block: index + 1, attempts });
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
        changedFirstBlock: next[0].data !== original[0].data });
      setFeedback(outcome(next, { type: index === next.length - 1 ? 'found-last' : 'found', block: index + 1, attempts: result.attempts }));
    } else {
      setFeedback({ type: result.status === 'stopped' || controller.signal.aborted ? 'stopped' : 'miss', attempts: result.attempts });
    }
  }

  function switchExperiment(next) {
    if (next === shownExperiment) return;
    onLessonEvent?.({ type: 'fork_reset' });
    setLocalExperiment(next);
    onExperimentChange?.(next);
  }

  const link = { view: 'chain-lab', id: shownExperiment };
  return <section className="chain-lab stage-view" aria-labelledby={shownExperiment === 'repair' ? 'chain-lab-title' : undefined}>
    <label className="chain-lab-picker" {...hint(`lab.chain.${shownExperiment}`)}>
      <span aria-hidden="true">{EXPERIMENTS.find(item => item.id === shownExperiment)?.name}</span>
      <b aria-hidden="true">{t('All {count}', { count: EXPERIMENTS.length })} ▾</b>
      <select aria-label={t('Chain lab experiment')} value={shownExperiment} onChange={event => switchExperiment(event.target.value)}>
        {EXPERIMENTS.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
    <nav {...tabs} className="stage-seg" aria-label={t('Chain lab experiment')}>
      {EXPERIMENTS.map(({ id, name }) => <button key={id} type="button" aria-pressed={shownExperiment === id} {...hint(`lab.chain.${id}`)}
        ref={shownExperiment === id ? showTab : undefined} onClick={() => switchExperiment(id)}>{name}</button>)}
    </nav>
    {panels.map(id => {
      if (id === 'repair') return null;
      const Panel = PANELS[id];
      const panelLink = { view: 'chain-lab', id };
      return <Activity key={id} mode={id === shownExperiment ? 'visible' : 'hidden'}>
        {id === 'merkle' ? <MerkleProof key={proofSource ? `${proofSource.hash}:${proofSource.initialIndex}:${proofSource.txids.join(':')}` : 'example'}
          link={proofSource ? undefined : panelLink} source={proofSource} onUseExample={onUseExample} onBack={onClose}
          onLessonEvent={proofSource ? undefined : lessonEvent} coach={proofSource ? null : coach} />
          : <Panel link={panelLink} onLessonEvent={id === 'keys' ? lessonEvent : observe} coach={coach} />}
      </Activity>;
    })}
    {shownExperiment === 'repair' && <>
    <div className="stage">
      <StageHead id="chain-lab-title" title={t('Can you change the past unnoticed?')} link={link}
        lead={t('Each block stores the previous block’s hash. Press a block to look inside.')}
        pill={<StagePill tone={consistent ? 'ok' : 'bad'} {...term('lab.chain.status', consistent)}>{consistent ? t('Chain valid') : t('Chain invalid')}</StagePill>}>
        <ResetButton label={t('Reset chain lab')} {...hint('lab.chain.reset')} onClick={reset} />
      </StageHead>
      <div className="stage-body">
        <ol ref={trace} className="stage-trace" aria-label={t('Stored seals and links')}>
          {blocks.map((block, index) => {
            const { tone, caption, lifted } = displays[index];
            return <li key={block.number} data-state={tone}>
              {index > 0 && <span className="stage-link" data-broken={!checks[index].linkMatches} aria-hidden="true" />}
              <button type="button" className="stage-model" aria-haspopup="dialog" aria-label={t('Look inside Block {number}', { number: block.number })}
                {...hint('lab.chain.open', block.number)} onClick={event => setOpened({ index, origin: event.currentTarget })}>
                <StageBlock hash={block.hash} lifted={!!lifted}>#{block.number}<span className="chain-lab-digits"> <i>{shortHash(block.hash, 3)}</i></span></StageBlock>
              </button>
              <span className="stage-caption">{caption}</span>
            </li>;
          })}
        </ol>
      </div>
      <p className="stage-say" role="status">{feedbackText(feedback, blocks, original, checks, firstBroken)}</p>
    </div>
    <ol ref={cards} className="stage-cards is-linked chain-lab-blocks">
      {blocks.map((block, index) => <li key={block.number}>
        <article aria-labelledby={`chain-block-${index}-title`} className="stage-card" data-state={displays[index].tone}>
          <h3 id={`chain-block-${index}-title`}>Block {block.number}</h3>
          <label className="card-kit-sr" htmlFor={`chain-data-${index}`}>{t('Block {number} data', { number: block.number })}</label>
          <CoachMark target={index === 0 ? 'chain-lab.block-1' : undefined} coach={index === 0 ? coach : null}>
            <textarea id={`chain-data-${index}`} rows={2} maxLength={300} value={block.data} {...hint('lab.chain.data', block.number)}
              onChange={event => edit(index, { data: event.target.value })} />
          </CoachMark>
          <CoachMark target={index === firstBroken ? 'chain-lab.remine' : undefined} coach={index === firstBroken ? coach : null}>
            {/* One wrapper in both states, so the button stays the same node and keeps its focus. */}
            <span className="hint-wrap" {...(searching === index ? hint('lab.chain.stop') : hint('lab.chain.remine', block.number))}>
              <button type="button" className={`btn ${searching === index || (searching === null && index === firstBroken) ? 'btn-emphasized' : 'btn-default'}`}
                disabled={searching !== null && searching !== index} onClick={() => searching === index ? active.current?.abort() : mine(index)}>
                {searching === index ? t('Stop search') : t('Re-mine Block {number}', { number: block.number })}</button>
            </span>
          </CoachMark>
        </article>
      </li>)}
    </ol>
    <details className="stage-notes"><summary>{t('How this model works')}</summary>
      <p>{t('Each hash must start with 0. Re-mining searches nonces from zero, up to {limit} of them, and replaces only this block. The next link then no longer matches.', { limit: SEARCH_LIMIT.toLocaleString(locale()) })}</p>
      <p>{t('This toy chain checks hashes, links and proof of work. Passing these checks does not validate signatures, balances or network agreement. Your simulator stays unchanged.')}</p>
    </details>
    {opened && <RepairInspector {...opened} block={blocks[opened.index]} check={checks[opened.index]} lifted={!!displays[opened.index].lifted}
      onEdit={patch => edit(opened.index, patch)} onClose={() => setOpened(null)} />}
    </>}
  </section>;
}
