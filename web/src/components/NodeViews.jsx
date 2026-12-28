import { useEffect, useId, useRef, useState } from 'react';
import { StageJump } from './StageJump';
import { LabReplay } from './LabReplay';
import { showArrivals, useLabReplay } from './useLabReplay';
import { ForkPicture } from './ForkPicture';
import { ResetButton, StageHead, StagePill } from './Stage';
import { t } from '../i18n.js';
import { blockTrial } from '../lib/chainLab';
import { BLOCK_WORK, createForkExperiment, inspectFork } from '../lib/forkLab';
import { createHints } from '../lib/hints';
import { CoachMark } from './workbench/CoachMark';
import './NodeViews.css';

const { hint, term } = createHints({
  deliver: ready => ({ title: t('Deliver blocks'), text: ready
    ? t('Give each node the blocks named on the button. Each node chooses a history from the blocks it has received.')
    : t('Pick a prediction first. Then this gives each node the blocks named on the button, and each node chooses a history from the blocks it has received.') }),
  predict: (block, node) => ({ title: t('Predict Block {p0}', { p0: block }),
    text: t('Guess that Node {p0} selects Block {p1} after this delivery. Nothing changes yet: delivering the blocks shows whether your guess holds.', { p0: node, p1: block }) }),
  reset: { get title() { return t('Start over'); }, get text() { return t('Restore both nodes to the same first two blocks so you can see the delivery order again.'); } },
  tip: { get title() { return t('Selected tip'); }, get text() { return t('The last block in the history this node is using.'); } },
  work: { get title() { return t('Work units'); }, get text() { return t('Work measures the expected effort. A hash starting with 0 takes 16 tries on average, so every valid block here adds 16 units. All blocks of a history count, including the shared ones.'); } },
});

const { branches } = createForkExperiment();
const shared = branches.original.slice(0, 2);
const blockA = { ...branches.original[2], label: '3A' };
const blockB = { ...branches.alternative[2], label: '3B' };
const extension = { number: 4, data: 'One more record on branch A.', previousHash: blockA.hash, nonce: 3 };
const block4A = { ...extension, hash: blockTrial(extension).hash, label: '4A' };

const STEPS = [
  {
    action: () => t('Deliver competing blocks'),
    observation: () => t('Both nodes start at block 2. Blocks 3A and 3B are valid and both build on block 2.'),
  },
  {
    action: () => t('Deliver block 4A to Node 1'),
    observation: () => t('Each node has both blocks, but the order was reversed. The histories have equal work, so each node keeps the tip it saw first.'),
    deliveries: { 1: [['original', blockA], ['alternative', blockB]], 2: [['alternative', blockB], ['original', blockA]] },
  },
  {
    action: () => t('Deliver block 4A to Node 2'),
    observation: () => t('Block 4A extends branch A. Node 1 sees the extra work and advances to 4A. Node 2 is still at 3B.'),
    deliveries: { 1: [['original', block4A]] },
  },
  {
    action: () => t('Replay example'),
    observation: () => t('Node 2 receives block 4A and switches to branch A, which now has more total work. This switch is called a reorganization (reorg). Block 3B is valid but no longer counts. Payments found only there must get into a new block.'),
    deliveries: { 2: [['original', block4A]] },
  },
];

// One prediction before each delivery: QUESTIONS[step] is asked before STEPS[step + 1] happens.
// The right answer is not stored here; it is the tip nodeView selects after that delivery.
const QUESTIONS = [
  { stage: 'tie', node: 2, options: ['3A', '3B'], get lead() { return t('Node 2 gets block 3B first, then 3A. Which'); },
    get reason() { return t('Both histories have equal work, so Node 2 keeps 3B, the block it received first.'); } },
  { stage: 'extend', node: 1, options: ['3A', '4A'], get lead() { return t('Block 4A reaches only Node 1. Which'); },
    get reason() { return t('Block 4A gives branch A more work than branch B, so Node 1 advances to 4A.'); } },
  { stage: 'switch', node: 2, options: ['3B', '4A'], get lead() { return t('Block 4A now reaches Node 2. Which'); },
    get reason() { return t('Branch A now has more work than branch B, so Node 2 switches from 3B to 4A.'); } },
];

function nodeView(number, step) {
  const histories = { original: shared, alternative: shared };
  const arrivals = [];
  let check = inspectFork({ branches: histories });
  for (const event of STEPS.slice(1, step + 1)) {
    for (const [branch, block] of event.deliveries[number] ?? []) {
      histories[branch] = [...histories[branch], block];
      check = inspectFork({ branches: histories, selected: check.selected });
      arrivals.push(block.label);
    }
  }
  const tip = histories[check.selected].at(-1);
  return { tip, histories, arrivals, check };
}

function NodeCard({ number, step, id }) {
  const { tip, histories, arrivals, check } = nodeView(number, step);
  return <article className="node-views-node" aria-labelledby={id}>
    <h3 id={id}>{t('Node {n}', { n: number })}</h3>
    <p><span {...term('tip')}>{t('Selected tip')}</span> <strong>{t('Block {n}', { n: tip.label ?? tip.number })}</strong></p>
    <ForkPicture branches={histories} shared={shared} check={check} columns={4}
      arrivals={new Map(STEPS[step].deliveries?.[number]?.map(([, block], order) => [block.hash, order]))}
      names={['A', 'B'].map(label => t('Branch {label}', { label }))} label={t('What Node {n} knows', { n: number })} />
    <p>{t('Delivery order')} <strong>{arrivals.length ? arrivals.join(t(', then ')) : t('Waiting for blocks')}</strong></p>
  </article>;
}

function revealText({ question, prediction, actual, correct }) {
  const outcome = correct ? t('Your prediction held.') : t('Not this time: Node {p0} selected Block {p1}.', { p0: question.node, p1: actual });
  return t('You predicted Block {p0}. {p1} {p2}', { p0: prediction, p1: outcome, p2: question.reason });
}

export function NodeViews({ link, onLessonEvent, coach = null }) {
  const id = useId();
  const [step, setStep] = useState(0);
  const [prediction, setPrediction] = useState(null);
  const [reveal, setReveal] = useState(null);
  const questionRef = useRef(null);
  const focusQuestion = useRef(false);
  const { action, observation } = STEPS[step];
  const complete = step === STEPS.length - 1;
  const question = complete ? null : QUESTIONS[step];
  const ready = complete || prediction !== null;

  // A delivery or reset disables the deliver button until the next prediction, so keyboard
  // focus moves to that question instead of being lost.
  useEffect(() => {
    if (!focusQuestion.current) return;
    focusQuestion.current = false;
    questionRef.current?.querySelector('input')?.focus();
  }, [step]);

  function restart() {
    focusQuestion.current = true;
    setStep(0);
    setPrediction(null);
    setReveal(null);
    onLessonEvent?.({ type: 'lesson_reset' });
  }

  function deliver(event) {
    const next = step + 1;
    const actual = nodeView(question.node, next).tip.label;
    const correct = prediction === actual;
    focusQuestion.current = next < STEPS.length - 1 && event.currentTarget === document.activeElement;
    setStep(next);
    setPrediction(null);
    setReveal({ question, prediction, actual, correct });
    onLessonEvent?.({ type: 'nodes_revealed', stage: question.stage, prediction, correct });
  }

  const { picture, replay } = useLabReplay(step, showArrivals);
  const agree = nodeView(1, step).tip.hash === nodeView(2, step).tip.hash;
  return <section className="node-views stage-view" aria-labelledby={`${id}-title`}>
    <div className="stage">
      <StageHead id={`${id}-title`} title={t('How do two nodes agree?')} link={link}
        lead={t('Each node keeps its own copy of the chain. Every valid block adds {work}.', {
          work: <span {...term('work')}>{t('{n} work units', { n: BLOCK_WORK })}</span>
        })}
        pill={<StagePill tone={agree ? 'ok' : 'warn'}>{agree ? t('Same tip') : t('Different tips')}</StagePill>}>
        {step > 0 && !complete && <ResetButton label={t('Reset node views')} {...hint('reset')} onClick={restart} />}
      </StageHead>
      {question && !coach && <StageJump target={questionRef}>{t('Go to prediction')}</StageJump>}
      <div ref={picture} tabIndex={-1} className="stage-body node-views-nodes">
        <NodeCard number={1} step={step} id={`${id}-node-1`} />
        <NodeCard number={2} step={step} id={`${id}-node-2`} />
      </div>
      <div className="stage-say" role="status">
        <p className="node-views-observation">{observation()}</p>
        {reveal && <p className="node-views-reveal">{revealText(reveal)}</p>}
      </div>
    </div>
    <div className="stage-card node-views-ask">
      {reveal && <LabReplay onShow={replay}>{step === 1
        ? t('First seen at Node 1: 3A. First seen at Node 2: 3B.')
        : t('Node {node} now uses {tip}.', { node: reveal.question.node, tip: reveal.actual })}</LabReplay>}
      {question && <CoachMark target="chain-lab.nodes-predict" coach={coach}>
        <fieldset key={question.stage} ref={questionRef} className="stage-field node-views-predict">
          <legend>{question.lead} <span {...term('tip')}>{t('tip')}</span> {t('will Node {n} select?', { n: question.node })}</legend>
          <div className="stage-seg">
            {question.options.map(option => <label key={option} {...hint('predict', option, question.node)}>
              <input type="radio" name={`${id}-predict-${question.stage}`} value={option}
                checked={prediction === option} onChange={() => setPrediction(option)} />{t('Block')} {option}
            </label>)}
          </div>
        </fieldset>
      </CoachMark>}
      <span className="hint-wrap" {...hint(complete ? 'reset' : 'deliver', ready)}>
        <button type="button" className="btn btn-emphasized" disabled={!ready}
          onClick={complete ? restart : deliver}>{action()}</button>
      </span>
    </div>
  </section>;
}
