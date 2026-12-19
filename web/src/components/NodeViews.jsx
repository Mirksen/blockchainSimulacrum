import { useEffect, useId, useRef, useState } from 'react';
import { blockTrial } from '../lib/chainLab';
import { BLOCK_WORK, createForkExperiment, inspectFork } from '../lib/forkLab';
import { createHints } from '../lib/hints';
import { CoachMark } from './workbench/CoachMark';
import { LabBlock } from './LabBlock';
import './NodeViews.css';

const { hint, term } = createHints({
  deliver: ready => ({ title: 'Deliver blocks', text: ready
    ? 'Give each node the blocks named on the button. Each node chooses a history from the blocks it has received.'
    : 'Pick a prediction first. Then this gives each node the blocks named on the button, and each node chooses a history from the blocks it has received.' }),
  predict: (block, node) => ({ title: `Predict Block ${block}`,
    text: `Guess that Node ${node} selects Block ${block} after this delivery. Nothing changes yet: delivering the blocks shows whether your guess holds.` }),
  reset: { title: 'Start over', text: 'Restore both nodes to the same first two blocks so you can see the delivery order again.' },
  tip: { title: 'Selected tip', text: 'The last block in the history this node is using.' },
  work: { title: 'Work units', text: 'Work is added up from all the blocks in a history, including the shared blocks. At this fixed target every valid block adds the same work.' },
});

const { branches } = createForkExperiment();
const shared = branches.original.slice(0, 2);
const blockA = { ...branches.original[2], label: '3A' };
const blockB = { ...branches.alternative[2], label: '3B' };
const extension = { number: 4, data: 'One more record on branch A.', previousHash: blockA.hash, nonce: 3 };
const block4A = { ...extension, hash: blockTrial(extension).hash, label: '4A' };

const STEPS = [
  {
    action: 'Deliver competing blocks',
    observation: 'Both nodes start at block 2. Blocks 3A and 3B are valid and both build on block 2.',
  },
  {
    action: 'Deliver block 4A to Node 1',
    observation: 'Each node has both blocks, but the order was reversed. The histories have equal work, so each node keeps the tip it saw first.',
    deliveries: { 1: [['original', blockA], ['alternative', blockB]], 2: [['alternative', blockB], ['original', blockA]] },
  },
  {
    action: 'Deliver block 4A to Node 2',
    observation: 'Block 4A extends branch A. Node 1 sees the extra work and advances to 4A. Node 2 is still at 3B.',
    deliveries: { 1: [['original', block4A]] },
  },
  {
    action: 'Replay example',
    observation: 'Node 2 receives block 4A and switches to branch A, which now has more total work. Both nodes select the same tip.',
    deliveries: { 2: [['original', block4A]] },
  },
];

// One prediction before each delivery: QUESTIONS[step] is asked before STEPS[step + 1] happens.
// The right answer is not stored here; it is the tip nodeView selects after that delivery.
const QUESTIONS = [
  { stage: 'tie', node: 2, options: ['3A', '3B'], lead: 'When both blocks have arrived, which',
    reason: 'Both histories have equal work, so Node 2 keeps 3B, the block it received first.' },
  { stage: 'extend', node: 1, options: ['3A', '4A'], lead: 'Block 4A reaches only Node 1. Which',
    reason: 'Block 4A gives branch A more work than branch B, so Node 1 advances to 4A.' },
  { stage: 'switch', node: 2, options: ['3B', '4A'], lead: 'Block 4A now reaches Node 2. Which',
    reason: 'Branch A now has more work than branch B, so Node 2 switches from 3B to 4A.' },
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
  return { tip, histories, arrivals, work: check.branches };
}

function NodeCard({ number, step, id }) {
  const { tip, histories, arrivals, work } = nodeView(number, step);
  return <article className="node-views-card" aria-labelledby={id}>
    <div className="node-views-tip">
      <div key={tip.hash} className={tip.label ? 'lab-arrival' : ''}>
        <LabBlock context={`Node ${number} · Selected tip`} block={tip} />
      </div>
      <div>
        <h3 id={id}>Node {number}</h3>
        <p><span {...term('tip')}>Selected tip</span> <strong>Block {tip.label ?? tip.number}</strong></p>
        <p>Delivery order <strong>{arrivals.length ? arrivals.join(', then ') : 'Waiting for blocks'}</strong></p>
      </div>
    </div>
    <dl className="node-views-work">
      {[['original', 'A'], ['alternative', 'B']].map(([branch, label]) => <div key={branch}>
        <dt>Branch {label}</dt>
        <dd>{histories[branch].length > shared.length ? `${work[branch].work} work units` : 'Awaiting block'}</dd>
      </div>)}
    </dl>
  </article>;
}

function revealText({ question, prediction, actual, correct }) {
  const outcome = correct ? 'Your prediction held.' : `Not this time: Node ${question.node} selected Block ${actual}.`;
  return `You predicted Block ${prediction}. ${outcome} ${question.reason}`;
}

export function NodeViews({ onLessonEvent, coach = null }) {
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

  return <div className="node-views">
    <p>In this example, two nodes keep separate copies of the chain in this browser. Each valid block adds <span {...term('work')}>{BLOCK_WORK} work units</span>.</p>
    {question && <CoachMark target="chain-lab.nodes-predict" coach={coach}>
      <fieldset key={question.stage} ref={questionRef} className="node-views-predict">
        <legend>{question.lead} <span {...term('tip')}>tip</span> will Node {question.node} select?</legend>
        {question.options.map(option => <label key={option} {...hint('predict', option, question.node)}>
          <input type="radio" name={`${id}-predict-${question.stage}`} value={option}
            checked={prediction === option} onChange={() => setPrediction(option)} />Block {option}
        </label>)}
      </fieldset>
    </CoachMark>}
    <div className="node-views-actions">
      <span className="hint-wrap" {...hint(complete ? 'reset' : 'deliver', ready)}>
        <button type="button" className="btn btn-emphasized" disabled={!ready}
          onClick={complete ? restart : deliver}>{action}</button>
      </span>
      {step > 0 && !complete && <button type="button" className="btn btn-transparent" {...hint('reset')}
        onClick={restart}>Reset node views</button>}
    </div>
    <div className="node-views-status" role="status">
      <p className="node-views-observation">{observation}</p>
      {reveal && <p className="node-views-reveal">{revealText(reveal)}</p>}
    </div>
    <div className="node-views-cards">
      <NodeCard number={1} step={step} id={`${id}-node-1`} />
      <NodeCard number={2} step={step} id={`${id}-node-2`} />
    </div>
  </div>;
}
